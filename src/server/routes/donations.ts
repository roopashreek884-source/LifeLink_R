import { Router } from 'express';
import { desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  bloodGroups,
  donationCamps,
  donations,
  donorProfiles,
  users,
} from '../../db/schema.ts';
import { requireAuth, requireRole, type AuthRequest } from '../../middleware/auth.ts';
import {
  createNotification,
  handleRouteError,
  logAudit,
  parsePositiveInt,
} from '../helpers.ts';

const router = Router();

const createDonationSchema = z.object({
  donorProfileId: z.coerce.number().int().positive(),
  requestId: z.coerce.number().int().positive().nullable().optional(),
  campId: z.coerce.number().int().positive().nullable().optional(),
  unitsDonated: z.coerce.number().int().min(1).max(4).default(1),
  donationDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD format.'),
  location: z.string().trim().min(2, 'Location is required.').max(180),
  notes: z.string().trim().max(1000).optional().default(''),
});

const verifyDonationSchema = z.object({
  verificationStatus: z.enum(['verified', 'rejected']),
  notes: z.string().trim().max(1000).optional(),
});

router.get('/', requireAuth, async (req: AuthRequest, res) => {
  try {
    const appUser = req.appUser!;
    if (appUser.role === 'admin') {
      const rows = await db
        .select({
          id: donations.id,
          donorProfileId: donations.donorProfileId,
          donorName: users.fullName,
          donorEmail: users.email,
          bloodGroup: bloodGroups.code,
          requestId: donations.requestId,
          campId: donations.campId,
          campTitle: donationCamps.title,
          unitsDonated: donations.unitsDonated,
          donationDate: donations.donationDate,
          location: donations.location,
          verificationStatus: donations.verificationStatus,
          verifiedAt: donations.verifiedAt,
          notes: donations.notes,
          isSampleData: donations.isSampleData,
          createdAt: donations.createdAt,
        })
        .from(donations)
        .innerJoin(donorProfiles, eq(donations.donorProfileId, donorProfiles.id))
        .innerJoin(users, eq(donorProfiles.userId, users.id))
        .innerJoin(bloodGroups, eq(donations.bloodGroupId, bloodGroups.id))
        .leftJoin(donationCamps, eq(donations.campId, donationCamps.id))
        .orderBy(desc(donations.donationDate), desc(donations.createdAt));

      res.json({ donations: rows });
      return;
    }

    if (appUser.role === 'donor') {
      const [profile] = await db
        .select({ id: donorProfiles.id })
        .from(donorProfiles)
        .where(eq(donorProfiles.userId, appUser.id))
        .limit(1);

      if (!profile) {
        res.json({ donations: [] });
        return;
      }

      const rows = await db
        .select({
          id: donations.id,
          bloodGroup: bloodGroups.code,
          unitsDonated: donations.unitsDonated,
          donationDate: donations.donationDate,
          location: donations.location,
          verificationStatus: donations.verificationStatus,
          verifiedAt: donations.verifiedAt,
          notes: donations.notes,
          isSampleData: donations.isSampleData,
        })
        .from(donations)
        .innerJoin(bloodGroups, eq(donations.bloodGroupId, bloodGroups.id))
        .where(eq(donations.donorProfileId, profile.id))
        .orderBy(desc(donations.donationDate));

      res.json({ donations: rows });
      return;
    }

    res.status(403).json({ error: 'Only donors and administrators can view donation records.' });
  } catch (error) {
    handleRouteError(res, 'GET /api/donations', error);
  }
});

// Admin records a completed donation entry (duplicate blocked by unique index on donor + date + location)
router.post('/', requireAuth, requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const parsed = createDonationSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid donation record.' });
      return;
    }

    const [donor] = await db
      .select({
        id: donorProfiles.id,
        userId: donorProfiles.userId,
        bloodGroupId: donorProfiles.bloodGroupId,
      })
      .from(donorProfiles)
      .where(eq(donorProfiles.id, parsed.data.donorProfileId))
      .limit(1);

    if (!donor) {
      res.status(404).json({ error: 'Selected donor profile not found.' });
      return;
    }

    const [created] = await db
      .insert(donations)
      .values({
        donorProfileId: donor.id,
        requestId: parsed.data.requestId ?? null,
        campId: parsed.data.campId ?? null,
        bloodGroupId: donor.bloodGroupId,
        unitsDonated: parsed.data.unitsDonated,
        donationDate: parsed.data.donationDate,
        location: parsed.data.location,
        verificationStatus: 'pending',
        notes: parsed.data.notes,
      })
      .returning();

    await logAudit({
      actorUserId: req.appUser!.id,
      action: 'DONATION_RECORDED',
      entityType: 'donation',
      entityId: created.id,
      details: {
        donorProfileId: donor.id,
        units: created.unitsDonated,
        date: created.donationDate,
      },
    });

    res.status(201).json({
      donation: created,
      message:
        'Donation record logged as pending verification. Note: Unverified records are not added to blood inventory.',
    });
  } catch (error) {
    handleRouteError(res, 'POST /api/donations', error);
  }
});

router.patch('/:id/verify', requireAuth, requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid donation ID.' });
      return;
    }

    const parsed = verifyDonationSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid verification decision.' });
      return;
    }

    const [existing] = await db
      .select({
        id: donations.id,
        donorProfileId: donations.donorProfileId,
        donationDate: donations.donationDate,
        donorUserId: donorProfiles.userId,
        notes: donations.notes,
      })
      .from(donations)
      .innerJoin(donorProfiles, eq(donations.donorProfileId, donorProfiles.id))
      .where(eq(donations.id, id))
      .limit(1);

    if (!existing) {
      res.status(404).json({ error: 'Donation record not found.' });
      return;
    }

    const updated = await db.transaction(async (tx) => {
      const [row] = await tx
        .update(donations)
        .set({
          verificationStatus: parsed.data.verificationStatus,
          verifiedByUserId: req.appUser!.id,
          verifiedAt: new Date(),
          notes: parsed.data.notes ?? existing.notes,
          updatedAt: new Date(),
        })
        .where(eq(donations.id, id))
        .returning();

      if (parsed.data.verificationStatus === 'verified') {
        await tx
          .update(donorProfiles)
          .set({ lastDonationDate: existing.donationDate, updatedAt: new Date() })
          .where(eq(donorProfiles.id, existing.donorProfileId));
      }

      return row;
    });

    await createNotification({
      userId: existing.donorUserId,
      category: 'verification',
      title:
        parsed.data.verificationStatus === 'verified'
          ? 'Donation record verified'
          : 'Donation record rejected',
      message:
        parsed.data.verificationStatus === 'verified'
          ? `Your donation on ${existing.donationDate} has been verified by an administrator. Medical eligibility for future donations is confirmed by clinical staff.`
          : `Your donation record from ${existing.donationDate} could not be verified. Contact the team for details.`,
      linkPath: '/donor/donations',
    });

    await logAudit({
      actorUserId: req.appUser!.id,
      action: `DONATION_${parsed.data.verificationStatus.toUpperCase()}`,
      entityType: 'donation',
      entityId: id,
    });

    res.json({ donation: updated });
  } catch (error) {
    handleRouteError(res, 'PATCH /api/donations/:id/verify', error);
  }
});

export default router;
