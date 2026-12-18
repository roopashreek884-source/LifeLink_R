import { Router } from 'express';
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  bloodGroups,
  campRegistrations,
  donationCamps,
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

const campSchema = z.object({
  title: z.string().trim().min(3, 'Camp title is required.').max(160),
  description: z.string().trim().min(10, 'Description is required.').max(1500),
  organizer: z.string().trim().min(2, 'Organizer is required.').max(140),
  venue: z.string().trim().min(2, 'Venue is required.').max(140),
  city: z.string().trim().min(2, 'City is required.').max(100),
  address: z.string().trim().min(4, 'Address is required.').max(300),
  campDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD format.'),
  startTime: z.string().trim().min(2).max(20),
  endTime: z.string().trim().min(2).max(20),
  capacity: z.coerce.number().int().min(1).max(5000),
  status: z.enum(['upcoming', 'ongoing', 'completed', 'archived']).optional().default('upcoming'),
});

router.get('/', requireAuth, async (req: AuthRequest, res) => {
  try {
    const appUser = req.appUser!;
    const includeArchived = appUser.role === 'admin' && req.query.includeArchived === 'true';

    const [donorProfile] = await db
      .select({ id: donorProfiles.id })
      .from(donorProfiles)
      .where(eq(donorProfiles.userId, appUser.id))
      .limit(1);

    const rows = await db
      .select({
        id: donationCamps.id,
        title: donationCamps.title,
        description: donationCamps.description,
        organizer: donationCamps.organizer,
        venue: donationCamps.venue,
        city: donationCamps.city,
        address: donationCamps.address,
        campDate: donationCamps.campDate,
        startTime: donationCamps.startTime,
        endTime: donationCamps.endTime,
        capacity: donationCamps.capacity,
        status: donationCamps.status,
        isSampleData: donationCamps.isSampleData,
        registeredCount: sql<number>`count(${campRegistrations.id}) filter (where ${campRegistrations.status} in ('registered', 'attended'))::int`,
      })
      .from(donationCamps)
      .leftJoin(campRegistrations, eq(campRegistrations.campId, donationCamps.id))
      .where(
        includeArchived
          ? undefined
          : inArray(donationCamps.status, ['upcoming', 'ongoing', 'completed']),
      )
      .groupBy(donationCamps.id)
      .orderBy(asc(donationCamps.campDate));

    let myRegsMap = new Map<number, { id: number; status: string }>();
    if (donorProfile) {
      const myRegs = await db
        .select({
          id: campRegistrations.id,
          campId: campRegistrations.campId,
          status: campRegistrations.status,
        })
        .from(campRegistrations)
        .where(eq(campRegistrations.donorProfileId, donorProfile.id));

      myRegsMap = new Map(myRegs.map((r) => [r.campId, { id: r.id, status: r.status }]));
    }

    res.json({
      camps: rows.map((c) => ({
        ...c,
        myRegistration: myRegsMap.get(c.id) ?? null,
      })),
    });
  } catch (error) {
    handleRouteError(res, 'GET /api/camps', error);
  }
});

router.post('/', requireAuth, requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const parsed = campSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid camp details.' });
      return;
    }

    const [created] = await db
      .insert(donationCamps)
      .values({
        ...parsed.data,
        createdByUserId: req.appUser!.id,
      })
      .returning();

    await logAudit({
      actorUserId: req.appUser!.id,
      action: 'CAMP_CREATED',
      entityType: 'donation_camp',
      entityId: created.id,
      details: { title: created.title, city: created.city, capacity: created.capacity },
    });

    res.status(201).json({ camp: created, message: 'Donation camp created.' });
  } catch (error) {
    handleRouteError(res, 'POST /api/camps', error);
  }
});

router.put('/:id', requireAuth, requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid camp ID.' });
      return;
    }
    const parsed = campSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid camp details.' });
      return;
    }

    const [updated] = await db
      .update(donationCamps)
      .set({ ...parsed.data, updatedAt: new Date() })
      .where(eq(donationCamps.id, id))
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'Donation camp not found.' });
      return;
    }

    await logAudit({
      actorUserId: req.appUser!.id,
      action: 'CAMP_UPDATED',
      entityType: 'donation_camp',
      entityId: id,
      details: { status: updated.status, capacity: updated.capacity },
    });

    res.json({ camp: updated, message: 'Donation camp updated.' });
  } catch (error) {
    handleRouteError(res, 'PUT /api/camps/:id', error);
  }
});

router.delete('/:id', requireAuth, requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid camp ID.' });
      return;
    }

    const [archived] = await db
      .update(donationCamps)
      .set({ status: 'archived', updatedAt: new Date() })
      .where(eq(donationCamps.id, id))
      .returning();

    if (!archived) {
      res.status(404).json({ error: 'Donation camp not found.' });
      return;
    }

    await logAudit({
      actorUserId: req.appUser!.id,
      action: 'CAMP_ARCHIVED',
      entityType: 'donation_camp',
      entityId: id,
    });

    res.json({ camp: archived, message: 'Donation camp archived.' });
  } catch (error) {
    handleRouteError(res, 'DELETE /api/camps/:id', error);
  }
});

router.get('/:id/registrations', requireAuth, requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const campId = parsePositiveInt(req.params.id);
    if (!campId) {
      res.status(400).json({ error: 'Invalid camp ID.' });
      return;
    }

    const rows = await db
      .select({
        id: campRegistrations.id,
        status: campRegistrations.status,
        registeredAt: campRegistrations.registeredAt,
        donorProfileId: donorProfiles.id,
        donorName: users.fullName,
        donorEmail: users.email,
        donorPhone: users.phone,
        bloodGroup: bloodGroups.code,
        city: donorProfiles.city,
        isVerified: donorProfiles.isVerified,
      })
      .from(campRegistrations)
      .innerJoin(donorProfiles, eq(campRegistrations.donorProfileId, donorProfiles.id))
      .innerJoin(users, eq(donorProfiles.userId, users.id))
      .innerJoin(bloodGroups, eq(donorProfiles.bloodGroupId, bloodGroups.id))
      .where(eq(campRegistrations.campId, campId))
      .orderBy(desc(campRegistrations.registeredAt));

    res.json({ registrations: rows });
  } catch (error) {
    handleRouteError(res, 'GET /api/camps/:id/registrations', error);
  }
});

router.post('/:id/register', requireAuth, requireRole('donor'), async (req: AuthRequest, res) => {
  try {
    const campId = parsePositiveInt(req.params.id);
    if (!campId) {
      res.status(400).json({ error: 'Invalid camp ID.' });
      return;
    }

    const [donor] = await db
      .select({ id: donorProfiles.id })
      .from(donorProfiles)
      .where(eq(donorProfiles.userId, req.appUser!.id))
      .limit(1);

    if (!donor) {
      res.status(400).json({ error: 'Please complete your donor profile before registering for a camp.' });
      return;
    }

    const result = await db.transaction(async (tx) => {
      const [camp] = await tx
        .select()
        .from(donationCamps)
        .where(eq(donationCamps.id, campId))
        .limit(1);

      if (!camp) {
        return { error: 'Donation camp not found.', status: 404 as const };
      }
      if (!['upcoming', 'ongoing'].includes(camp.status)) {
        return { error: 'This camp is no longer open for registration.', status: 400 as const };
      }

      const [existing] = await tx
        .select()
        .from(campRegistrations)
        .where(
          and(
            eq(campRegistrations.campId, campId),
            eq(campRegistrations.donorProfileId, donor.id),
          ),
        )
        .limit(1);

      if (existing && existing.status !== 'cancelled') {
        return { error: 'You are already registered for this camp.', status: 409 as const };
      }

      const [countRow] = await tx
        .select({
          activeCount: sql<number>`count(*) filter (where ${campRegistrations.status} in ('registered', 'attended'))::int`,
        })
        .from(campRegistrations)
        .where(eq(campRegistrations.campId, campId));

      if ((countRow?.activeCount ?? 0) >= camp.capacity) {
        return { error: 'This donation camp has reached full capacity.', status: 409 as const };
      }

      if (existing) {
        const [reReg] = await tx
          .update(campRegistrations)
          .set({ status: 'registered', updatedAt: new Date() })
          .where(eq(campRegistrations.id, existing.id))
          .returning();
        return { registration: reReg, camp };
      }

      const [created] = await tx
        .insert(campRegistrations)
        .values({
          campId,
          donorProfileId: donor.id,
          status: 'registered',
        })
        .returning();

      return { registration: created, camp };
    });

    if ('error' in result && result.error) {
      res.status(result.status ?? 400).json({ error: result.error });
      return;
    }
    if (!('camp' in result) || !result.camp) {
      res.status(500).json({ error: 'Unable to complete registration.' });
      return;
    }

    await createNotification({
      userId: req.appUser!.id,
      category: 'camp',
      title: 'Camp registration confirmed',
      message: `You are registered for "${result.camp.title}" on ${result.camp.campDate} at ${result.camp.venue}.`,
      linkPath: '/donor/camps',
    });

    res.status(201).json({
      registration: result.registration,
      message: 'Registered for donation camp.',
    });
  } catch (error) {
    handleRouteError(res, 'POST /api/camps/:id/register', error);
  }
});

const updateRegSchema = z.object({
  status: z.enum(['registered', 'attended', 'cancelled']),
});

router.patch('/registrations/:regId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const regId = parsePositiveInt(req.params.regId);
    if (!regId) {
      res.status(400).json({ error: 'Invalid registration ID.' });
      return;
    }

    const parsed = updateRegSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid registration status.' });
      return;
    }

    const [reg] = await db
      .select({
        id: campRegistrations.id,
        donorUserId: donorProfiles.userId,
        campTitle: donationCamps.title,
      })
      .from(campRegistrations)
      .innerJoin(donorProfiles, eq(campRegistrations.donorProfileId, donorProfiles.id))
      .innerJoin(donationCamps, eq(campRegistrations.campId, donationCamps.id))
      .where(eq(campRegistrations.id, regId))
      .limit(1);

    if (!reg) {
      res.status(404).json({ error: 'Registration not found.' });
      return;
    }

    const appUser = req.appUser!;
    if (appUser.role !== 'admin') {
      if (reg.donorUserId !== appUser.id || parsed.data.status !== 'cancelled') {
        res.status(403).json({ error: 'You may only cancel your own camp registration.' });
        return;
      }
    }

    const [updated] = await db
      .update(campRegistrations)
      .set({ status: parsed.data.status, updatedAt: new Date() })
      .where(eq(campRegistrations.id, regId))
      .returning();

    if (appUser.role === 'admin' && reg.donorUserId !== appUser.id) {
      await createNotification({
        userId: reg.donorUserId,
        category: 'camp',
        title: 'Camp registration updated',
        message: `Your status for "${reg.campTitle}" is now ${parsed.data.status}.`,
        linkPath: '/donor/camps',
      });
    }

    res.json({ registration: updated });
  } catch (error) {
    handleRouteError(res, 'PATCH /api/camps/registrations/:regId', error);
  }
});

export default router;
