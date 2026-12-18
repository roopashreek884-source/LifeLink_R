import { Router } from 'express';
import { asc, desc, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  bloodGroups,
  bloodInventory,
  inventoryTransactions,
  users,
} from '../../db/schema.ts';
import { requireAuth, requireRole, type AuthRequest } from '../../middleware/auth.ts';
import { handleRouteError, logAudit, parsePositiveInt } from '../helpers.ts';

const router = Router();

const createInventorySchema = z
  .object({
    bloodGroupCode: z.enum(['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-']),
    componentType: z
      .enum(['whole_blood', 'packed_rbc', 'platelets', 'plasma'])
      .default('whole_blood'),
    unitsAvailable: z.coerce.number().int().min(1).max(1000),
    collectionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    expiryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    storageLocation: z.string().trim().min(2).max(140),
    status: z.enum(['available', 'reserved']).default('available'),
    reason: z.string().trim().min(3).max(300).default('Initial verified stock intake'),
  })
  .refine((d) => d.expiryDate >= d.collectionDate, {
    message: 'Expiry date must be on or after the collection date.',
    path: ['expiryDate'],
  });

const adjustInventorySchema = z.object({
  transactionType: z.enum(['in', 'out', 'adjustment', 'expired']),
  units: z.coerce.number().int().min(1).max(1000),
  reason: z.string().trim().min(3, 'A reason is required for the audit trail.').max(300),
  status: z.enum(['available', 'reserved', 'expired', 'depleted']).optional(),
});

const LOW_STOCK_THRESHOLD = 10;

router.get('/', requireAuth, async (req: AuthRequest, res) => {
  try {
    const today = new Date().toISOString().slice(0, 10);
    const soonDate = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);

    const summary = await db
      .select({
        bloodGroup: bloodGroups.code,
        availableUnits: sql<number>`coalesce(sum(${bloodInventory.unitsAvailable}) filter (where ${bloodInventory.status} = 'available' and ${bloodInventory.expiryDate} >= ${today}), 0)::int`,
        expiringSoonUnits: sql<number>`coalesce(sum(${bloodInventory.unitsAvailable}) filter (where ${bloodInventory.status} = 'available' and ${bloodInventory.expiryDate} >= ${today} and ${bloodInventory.expiryDate} <= ${soonDate}), 0)::int`,
      })
      .from(bloodGroups)
      .leftJoin(bloodInventory, eq(bloodInventory.bloodGroupId, bloodGroups.id))
      .groupBy(bloodGroups.id, bloodGroups.code)
      .orderBy(asc(bloodGroups.id));

    const summaryWithFlag = summary.map((s) => ({
      ...s,
      isLowStock: s.availableUnits < LOW_STOCK_THRESHOLD,
    }));

    if (req.appUser!.role !== 'admin') {
      res.json({ summary: summaryWithFlag, lowStockThreshold: LOW_STOCK_THRESHOLD });
      return;
    }

    const batches = await db
      .select({
        id: bloodInventory.id,
        bloodGroup: bloodGroups.code,
        componentType: bloodInventory.componentType,
        unitsAvailable: bloodInventory.unitsAvailable,
        collectionDate: bloodInventory.collectionDate,
        expiryDate: bloodInventory.expiryDate,
        storageLocation: bloodInventory.storageLocation,
        status: bloodInventory.status,
        isSampleData: bloodInventory.isSampleData,
        updatedAt: bloodInventory.updatedAt,
      })
      .from(bloodInventory)
      .innerJoin(bloodGroups, eq(bloodInventory.bloodGroupId, bloodGroups.id))
      .orderBy(asc(bloodInventory.expiryDate), desc(bloodInventory.updatedAt));

    res.json({
      summary: summaryWithFlag,
      lowStockThreshold: LOW_STOCK_THRESHOLD,
      batches,
    });
  } catch (error) {
    handleRouteError(res, 'GET /api/inventory', error);
  }
});

router.post('/', requireAuth, requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const parsed = createInventorySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid inventory batch.' });
      return;
    }

    const [bg] = await db
      .select({ id: bloodGroups.id })
      .from(bloodGroups)
      .where(eq(bloodGroups.code, parsed.data.bloodGroupCode))
      .limit(1);

    if (!bg) {
      res.status(400).json({ error: 'Invalid blood group.' });
      return;
    }

    const created = await db.transaction(async (tx) => {
      const [batch] = await tx
        .insert(bloodInventory)
        .values({
          bloodGroupId: bg.id,
          componentType: parsed.data.componentType,
          unitsAvailable: parsed.data.unitsAvailable,
          collectionDate: parsed.data.collectionDate,
          expiryDate: parsed.data.expiryDate,
          storageLocation: parsed.data.storageLocation,
          status: parsed.data.status,
          updatedByUserId: req.appUser!.id,
        })
        .returning();

      await tx.insert(inventoryTransactions).values({
        inventoryId: batch.id,
        transactionType: 'in',
        unitsDelta: parsed.data.unitsAvailable,
        balanceAfter: parsed.data.unitsAvailable,
        reason: parsed.data.reason,
        performedByUserId: req.appUser!.id,
      });

      return batch;
    });

    await logAudit({
      actorUserId: req.appUser!.id,
      action: 'INVENTORY_BATCH_ADDED',
      entityType: 'blood_inventory',
      entityId: created.id,
      details: {
        bloodGroup: parsed.data.bloodGroupCode,
        units: parsed.data.unitsAvailable,
        component: parsed.data.componentType,
      },
    });

    res.status(201).json({ batch: created, message: 'Inventory batch added.' });
  } catch (error) {
    handleRouteError(res, 'POST /api/inventory', error);
  }
});

// Transactional stock adjustment preventing negative balances
router.post('/:id/adjust', requireAuth, requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid inventory ID.' });
      return;
    }

    const parsed = adjustInventorySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid stock adjustment.' });
      return;
    }

    const result = await db.transaction(async (tx) => {
      const [batch] = await tx
        .select()
        .from(bloodInventory)
        .where(eq(bloodInventory.id, id))
        .limit(1);

      if (!batch) {
        return { error: 'Inventory batch not found.', status: 404 as const };
      }

      let delta = 0;
      let nextUnits = batch.unitsAvailable;

      if (parsed.data.transactionType === 'in') {
        delta = parsed.data.units;
        nextUnits = batch.unitsAvailable + parsed.data.units;
      } else if (parsed.data.transactionType === 'out' || parsed.data.transactionType === 'expired') {
        if (parsed.data.units > batch.unitsAvailable) {
          return {
            error: `Cannot deduct ${parsed.data.units} unit(s). Only ${batch.unitsAvailable} unit(s) available.`,
            status: 400 as const,
          };
        }
        delta = -parsed.data.units;
        nextUnits = batch.unitsAvailable - parsed.data.units;
      } else {
        // Explicit reconciliation target
        delta = parsed.data.units - batch.unitsAvailable;
        nextUnits = parsed.data.units;
      }

      if (nextUnits < 0) {
        return { error: 'Inventory balance cannot become negative.', status: 400 as const };
      }

      const nextStatus =
        parsed.data.status ??
        (parsed.data.transactionType === 'expired' && nextUnits === 0
          ? 'expired'
          : nextUnits === 0
            ? 'depleted'
            : batch.status);

      const [updated] = await tx
        .update(bloodInventory)
        .set({
          unitsAvailable: nextUnits,
          status: nextStatus,
          updatedByUserId: req.appUser!.id,
          updatedAt: new Date(),
        })
        .where(eq(bloodInventory.id, id))
        .returning();

      await tx.insert(inventoryTransactions).values({
        inventoryId: id,
        transactionType: parsed.data.transactionType,
        unitsDelta: delta,
        balanceAfter: nextUnits,
        reason: parsed.data.reason,
        performedByUserId: req.appUser!.id,
      });

      return { batch: updated, delta, nextUnits };
    });

    if ('error' in result && result.error) {
      res.status(result.status ?? 400).json({ error: result.error });
      return;
    }

    await logAudit({
      actorUserId: req.appUser!.id,
      action: 'INVENTORY_ADJUSTED',
      entityType: 'blood_inventory',
      entityId: id,
      details: {
        type: parsed.data.transactionType,
        delta: result.delta,
        balanceAfter: result.nextUnits,
        reason: parsed.data.reason,
      },
    });

    res.json({ batch: result.batch, message: 'Stock balance updated.' });
  } catch (error) {
    handleRouteError(res, 'POST /api/inventory/:id/adjust', error);
  }
});

router.get('/:id/transactions', requireAuth, requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid inventory ID.' });
      return;
    }

    const rows = await db
      .select({
        id: inventoryTransactions.id,
        transactionType: inventoryTransactions.transactionType,
        unitsDelta: inventoryTransactions.unitsDelta,
        balanceAfter: inventoryTransactions.balanceAfter,
        reason: inventoryTransactions.reason,
        performedByName: users.fullName,
        createdAt: inventoryTransactions.createdAt,
      })
      .from(inventoryTransactions)
      .innerJoin(users, eq(inventoryTransactions.performedByUserId, users.id))
      .where(eq(inventoryTransactions.inventoryId, id))
      .orderBy(desc(inventoryTransactions.createdAt));

    res.json({ transactions: rows });
  } catch (error) {
    handleRouteError(res, 'GET /api/inventory/:id/transactions', error);
  }
});

export default router;
