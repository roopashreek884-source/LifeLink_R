import { Router } from 'express';
import { and, asc, desc, eq, ilike, inArray, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  bloodGroups,
  bloodRequests,
  donations,
  donorProfiles,
  donorResponses,
  users,
} from '../../db/schema.ts';
import { requireAuth, requireRole, type AuthRequest } from '../../middleware/auth.ts';
import {
  getCompatibleDonorGroups,
  getCompatibleRecipientGroups,
  isBloodGroupCode,
  type BloodGroupCode,
} from '../../shared/bloodCompatibility.ts';
import {
  createNotification,
  handleRouteError,
  logAudit,
  toFirstNameMasked,
} from '../helpers.ts';

const router = Router();

const donorProfileSchema = z.object({
  bloodGroupCode: z.enum(['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-']),
  dateOfBirth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal('')),
  gender: z.string().trim().max(40).optional().default(''),
  city: z.string().trim().min(2, 'City is required.').max(100),
  state: z.string().trim().max(100).optional().default(''),
  address: z.string().trim().max(300).optional().default(''),
  availabilityStatus: z.enum(['available', 'unavailable', 'deferred']).default('available'),
  visibilityConsent: z.boolean().default(false),
  lastDonationDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal('')),
  medicalNotes: z.string().trim().max(1000).optional().default(''),
  phone: z.string().trim().max(30).optional(),
  fullName: z.string().trim().min(2).max(120).optional(),
});

router.get('/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    const [profile] = await db
      .select({
        id: donorProfiles.id,
        userId: donorProfiles.userId,
        bloodGroupId: donorProfiles.bloodGroupId,
        bloodGroup: bloodGroups.code,
        dateOfBirth: donorProfiles.dateOfBirth,
        gender: donorProfiles.gender,
        city: donorProfiles.city,
        state: donorProfiles.state,
        address: donorProfiles.address,
        availabilityStatus: donorProfiles.availabilityStatus,
        isVerified: donorProfiles.isVerified,
        verifiedAt: donorProfiles.verifiedAt,
        visibilityConsent: donorProfiles.visibilityConsent,
        lastDonationDate: donorProfiles.lastDonationDate,
        medicalNotes: donorProfiles.medicalNotes,
        updatedAt: donorProfiles.updatedAt,
      })
      .from(donorProfiles)
      .innerJoin(bloodGroups, eq(donorProfiles.bloodGroupId, bloodGroups.id))
      .where(eq(donorProfiles.userId, req.appUser!.id))
      .limit(1);

    res.json({ profile: profile ?? null });
  } catch (error) {
    handleRouteError(res, 'GET /api/donors/me', error);
  }
});

router.put('/me', requireAuth, requireRole('donor', 'admin'), async (req: AuthRequest, res) => {
  try {
    const parsed = donorProfileSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid donor profile data.' });
      return;
    }

    const [bg] = await db
      .select({ id: bloodGroups.id })
      .from(bloodGroups)
      .where(eq(bloodGroups.code, parsed.data.bloodGroupCode))
      .limit(1);

    if (!bg) {
      res.status(400).json({ error: 'Selected blood group is invalid.' });
      return;
    }

    const appUser = req.appUser!;
    if (parsed.data.fullName || parsed.data.phone !== undefined) {
      await db
        .update(users)
        .set({
          ...(parsed.data.fullName ? { fullName: parsed.data.fullName } : {}),
          ...(parsed.data.phone !== undefined ? { phone: parsed.data.phone } : {}),
          updatedAt: new Date(),
        })
        .where(eq(users.id, appUser.id));
    }

    const [existing] = await db
      .select({ id: donorProfiles.id, bloodGroupId: donorProfiles.bloodGroupId })
      .from(donorProfiles)
      .where(eq(donorProfiles.userId, appUser.id))
      .limit(1);

    const payload = {
      bloodGroupId: bg.id,
      dateOfBirth: parsed.data.dateOfBirth || null,
      gender: parsed.data.gender,
      city: parsed.data.city,
      state: parsed.data.state,
      address: parsed.data.address,
      availabilityStatus: parsed.data.availabilityStatus,
      visibilityConsent: parsed.data.visibilityConsent,
      lastDonationDate: parsed.data.lastDonationDate || null,
      medicalNotes: parsed.data.medicalNotes,
      updatedAt: new Date(),
    };

    let savedId: number;
    if (existing) {
      // Changing blood group requires re-verification by admin for clinical safety
      const needsReverify = existing.bloodGroupId !== bg.id;
      const [updated] = await db
        .update(donorProfiles)
        .set({
          ...payload,
          ...(needsReverify ? { isVerified: false, verifiedAt: null, verifiedByUserId: null } : {}),
        })
        .where(eq(donorProfiles.id, existing.id))
        .returning({ id: donorProfiles.id });
      savedId = updated.id;
    } else {
      const [created] = await db
        .insert(donorProfiles)
        .values({
          userId: appUser.id,
          ...payload,
        })
        .returning({ id: donorProfiles.id });
      savedId = created.id;

      await createNotification({
        userId: appUser.id,
        category: 'registration',
        title: 'Donor profile submitted',
        message: 'Your donor profile has been saved and is awaiting administrator verification.',
        linkPath: '/donor/profile',
      });
    }

    await logAudit({
      actorUserId: appUser.id,
      action: existing ? 'DONOR_PROFILE_UPDATED' : 'DONOR_PROFILE_CREATED',
      entityType: 'donor_profile',
      entityId: savedId,
      details: {
        bloodGroup: parsed.data.bloodGroupCode,
        city: parsed.data.city,
        visibilityConsent: parsed.data.visibilityConsent,
      },
    });

    res.json({
      id: savedId,
      message: 'Donor profile saved successfully.',
    });
  } catch (error) {
    handleRouteError(res, 'PUT /api/donors/me', error);
  }
});

// Authenticated donor search (protects sensitive PII unless caller is admin)
router.get('/search', requireAuth, async (req: AuthRequest, res) => {
  try {
    const isAdmin = req.appUser!.role === 'admin';
    const rawGroup =
      typeof req.query.bloodGroup === 'string' ? req.query.bloodGroup.trim().toUpperCase() : '';
    const city = typeof req.query.city === 'string' ? req.query.city.trim() : '';
    const availability = typeof req.query.availability === 'string' ? req.query.availability.trim() : '';
    const includeCompatible = req.query.compatible === 'true';
    const verifiedParam = req.query.verified;

    const conditions = [eq(users.accountStatus, 'active')];

    if (!isAdmin) {
      // Seekers/Donors only see verified, consenting donors
      conditions.push(eq(donorProfiles.isVerified, true));
      conditions.push(eq(donorProfiles.visibilityConsent, true));
    } else if (verifiedParam === 'true') {
      conditions.push(eq(donorProfiles.isVerified, true));
    } else if (verifiedParam === 'false') {
      conditions.push(eq(donorProfiles.isVerified, false));
    }

    if (rawGroup && isBloodGroupCode(rawGroup)) {
      if (includeCompatible) {
        conditions.push(inArray(bloodGroups.code, [...getCompatibleDonorGroups(rawGroup)]));
      } else {
        conditions.push(eq(bloodGroups.code, rawGroup));
      }
    }

    if (availability && ['available', 'unavailable', 'deferred'].includes(availability)) {
      conditions.push(eq(donorProfiles.availabilityStatus, availability));
    } else if (!isAdmin) {
      conditions.push(eq(donorProfiles.availabilityStatus, 'available'));
    }

    if (city) {
      conditions.push(
        or(ilike(donorProfiles.city, `%${city}%`), ilike(donorProfiles.state, `%${city}%`))!,
      );
    }

    const rows = await db
      .select({
        id: donorProfiles.id,
        fullName: users.fullName,
        email: users.email,
        phone: users.phone,
        bloodGroup: bloodGroups.code,
        city: donorProfiles.city,
        state: donorProfiles.state,
        availabilityStatus: donorProfiles.availabilityStatus,
        isVerified: donorProfiles.isVerified,
        visibilityConsent: donorProfiles.visibilityConsent,
        lastDonationDate: donorProfiles.lastDonationDate,
        isSampleData: donorProfiles.isSampleData,
        verifiedDonations: sql<number>`count(${donations.id}) filter (where ${donations.verificationStatus} = 'verified')::int`,
      })
      .from(donorProfiles)
      .innerJoin(users, eq(donorProfiles.userId, users.id))
      .innerJoin(bloodGroups, eq(donorProfiles.bloodGroupId, bloodGroups.id))
      .leftJoin(donations, eq(donations.donorProfileId, donorProfiles.id))
      .where(and(...conditions))
      .groupBy(donorProfiles.id, users.id, bloodGroups.id)
      .orderBy(desc(donorProfiles.isVerified), asc(donorProfiles.city))
      .limit(100);

    res.json({
      donors: rows.map((row) => ({
        id: row.id,
        displayName: isAdmin ? row.fullName : toFirstNameMasked(row.fullName),
        ...(isAdmin ? { email: row.email, phone: row.phone, visibilityConsent: row.visibilityConsent } : {}),
        bloodGroup: row.bloodGroup,
        city: row.city,
        state: row.state,
        availabilityStatus: row.availabilityStatus,
        isVerified: row.isVerified,
        lastDonationDate: row.lastDonationDate,
        verifiedDonations: row.verifiedDonations,
        isSampleData: row.isSampleData,
      })),
    });
  } catch (error) {
    handleRouteError(res, 'GET /api/donors/search', error);
  }
});

// Requests matching the authenticated donor's RBC compatibility rules
router.get('/matching-requests', requireAuth, requireRole('donor'), async (req: AuthRequest, res) => {
  try {
    const [profile] = await db
      .select({
        id: donorProfiles.id,
        bloodGroup: bloodGroups.code,
        city: donorProfiles.city,
      })
      .from(donorProfiles)
      .innerJoin(bloodGroups, eq(donorProfiles.bloodGroupId, bloodGroups.id))
      .where(eq(donorProfiles.userId, req.appUser!.id))
      .limit(1);

    if (!profile) {
      res.json({ needsProfile: true, donorBloodGroup: null, requests: [] });
      return;
    }

    const compatibleRecipients = [...getCompatibleRecipientGroups(profile.bloodGroup as BloodGroupCode)];

    const rows = await db
      .select({
        id: bloodRequests.id,
        bloodGroup: bloodGroups.code,
        unitsRequired: bloodRequests.unitsRequired,
        hospitalName: bloodRequests.hospitalName,
        hospitalCity: bloodRequests.hospitalCity,
        patientReference: bloodRequests.patientReference,
        urgency: bloodRequests.urgency,
        neededByDate: bloodRequests.neededByDate,
        notes: bloodRequests.notes,
        status: bloodRequests.status,
        isSampleData: bloodRequests.isSampleData,
        createdAt: bloodRequests.createdAt,
        myResponseId: donorResponses.id,
        myResponseStatus: donorResponses.status,
        myResponseMessage: donorResponses.message,
      })
      .from(bloodRequests)
      .innerJoin(bloodGroups, eq(bloodRequests.bloodGroupId, bloodGroups.id))
      .leftJoin(
        donorResponses,
        and(
          eq(donorResponses.requestId, bloodRequests.id),
          eq(donorResponses.donorProfileId, profile.id),
        ),
      )
      .where(
        and(
          inArray(bloodGroups.code, compatibleRecipients),
          inArray(bloodRequests.status, ['pending', 'searching', 'donor_responded']),
        ),
      )
      .orderBy(
        sql`case ${bloodRequests.urgency} when 'critical' then 1 when 'urgent' then 2 else 3 end`,
        asc(bloodRequests.neededByDate),
      )
      .limit(50);

    res.json({
      needsProfile: false,
      donorBloodGroup: profile.bloodGroup,
      compatibleRecipients,
      requests: rows,
    });
  } catch (error) {
    handleRouteError(res, 'GET /api/donors/matching-requests', error);
  }
});

router.get('/my-donations', requireAuth, requireRole('donor'), async (req: AuthRequest, res) => {
  try {
    const [profile] = await db
      .select({ id: donorProfiles.id })
      .from(donorProfiles)
      .where(eq(donorProfiles.userId, req.appUser!.id))
      .limit(1);

    if (!profile) {
      res.json({ donations: [], stats: { totalUnits: 0, verifiedCount: 0 } });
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
        notes: donations.notes,
        isSampleData: donations.isSampleData,
        createdAt: donations.createdAt,
      })
      .from(donations)
      .innerJoin(bloodGroups, eq(donations.bloodGroupId, bloodGroups.id))
      .where(eq(donations.donorProfileId, profile.id))
      .orderBy(desc(donations.donationDate));

    const verifiedRows = rows.filter((r) => r.verificationStatus === 'verified');
    res.json({
      donations: rows,
      stats: {
        totalUnits: verifiedRows.reduce((sum, r) => sum + r.unitsDonated, 0),
        verifiedCount: verifiedRows.length,
        totalRecords: rows.length,
      },
    });
  } catch (error) {
    handleRouteError(res, 'GET /api/donors/my-donations', error);
  }
});

export default router;
