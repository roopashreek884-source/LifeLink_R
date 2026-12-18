import { Router } from 'express';
import { and, asc, desc, eq, gt, ilike, inArray, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  announcements,
  bloodGroups,
  bloodInventory,
  bloodRequests,
  campRegistrations,
  contactMessages,
  donationCamps,
  donations,
  donorProfiles,
  roles,
  users,
} from '../../db/schema.ts';
import {
  COMPATIBLE_DONORS_FOR_RECIPIENT,
  getCompatibleDonorGroups,
  isBloodGroupCode,
} from '../../shared/bloodCompatibility.ts';
import { handleRouteError, toFirstNameMasked } from '../helpers.ts';

const router = Router();

router.get('/blood-groups', async (_req, res) => {
  try {
    const groups = await db.select().from(bloodGroups).orderBy(asc(bloodGroups.id));
    res.json({
      bloodGroups: groups,
      compatibilityMatrix: COMPATIBLE_DONORS_FOR_RECIPIENT,
    });
  } catch (error) {
    handleRouteError(res, 'GET /api/public/blood-groups', error);
  }
});

router.get('/stats', async (_req, res) => {
  try {
    const [donorCountRow] = await db
      .select({
        total: sql<number>`count(*)::int`,
        verified: sql<number>`count(*) filter (where ${donorProfiles.isVerified} = true)::int`,
        sampleCount: sql<number>`count(*) filter (where ${donorProfiles.isSampleData} = true)::int`,
      })
      .from(donorProfiles);

    const [seekerCountRow] = await db
      .select({
        total: sql<number>`count(*)::int`,
      })
      .from(users)
      .innerJoin(roles, eq(users.roleId, roles.id))
      .where(eq(roles.name, 'seeker'));

    const [requestRow] = await db
      .select({
        active: sql<number>`count(*) filter (where ${bloodRequests.status} in ('pending', 'searching', 'donor_responded'))::int`,
        fulfilled: sql<number>`count(*) filter (where ${bloodRequests.status} = 'fulfilled')::int`,
      })
      .from(bloodRequests);

    const [donationRow] = await db
      .select({
        verified: sql<number>`count(*) filter (where ${donations.verificationStatus} = 'verified')::int`,
        units: sql<number>`coalesce(sum(${donations.unitsDonated}) filter (where ${donations.verificationStatus} = 'verified'), 0)::int`,
      })
      .from(donations);

    const [campRow] = await db
      .select({
        upcoming: sql<number>`count(*) filter (where ${donationCamps.status} in ('upcoming', 'ongoing'))::int`,
      })
      .from(donationCamps);

    const today = new Date().toISOString().slice(0, 10);
    const [invRow] = await db
      .select({
        availableUnits: sql<number>`coalesce(sum(${bloodInventory.unitsAvailable}) filter (where ${bloodInventory.status} = 'available' and ${bloodInventory.expiryDate} >= ${today}), 0)::int`,
      })
      .from(bloodInventory);

    res.json({
      stats: {
        registeredDonors: donorCountRow?.total ?? 0,
        verifiedDonors: donorCountRow?.verified ?? 0,
        registeredSeekers: seekerCountRow?.total ?? 0,
        activeRequests: requestRow?.active ?? 0,
        fulfilledRequests: requestRow?.fulfilled ?? 0,
        verifiedDonations: donationRow?.verified ?? 0,
        verifiedUnitsDonated: donationRow?.units ?? 0,
        upcomingCamps: campRow?.upcoming ?? 0,
        availableInventoryUnits: invRow?.availableUnits ?? 0,
        includesSampleData: (donorCountRow?.sampleCount ?? 0) > 0,
        sampleDonorCount: donorCountRow?.sampleCount ?? 0,
      },
    });
  } catch (error) {
    handleRouteError(res, 'GET /api/public/stats', error);
  }
});

router.get('/camps', async (_req, res) => {
  try {
    const camps = await db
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
      .where(inArray(donationCamps.status, ['upcoming', 'ongoing']))
      .groupBy(donationCamps.id)
      .orderBy(asc(donationCamps.campDate))
      .limit(12);

    res.json({ camps });
  } catch (error) {
    handleRouteError(res, 'GET /api/public/camps', error);
  }
});

router.get('/announcements', async (_req, res) => {
  try {
    const items = await db
      .select({
        id: announcements.id,
        title: announcements.title,
        body: announcements.body,
        audience: announcements.audience,
        publishedAt: announcements.publishedAt,
        isSampleData: announcements.isSampleData,
      })
      .from(announcements)
      .where(and(eq(announcements.status, 'published'), eq(announcements.audience, 'all')))
      .orderBy(desc(announcements.publishedAt))
      .limit(6);

    res.json({ announcements: items });
  } catch (error) {
    handleRouteError(res, 'GET /api/public/announcements', error);
  }
});

// Privacy-protected public donor directory: ONLY verified, available, consenting donors. No contact details exposed.
router.get('/donors', async (req, res) => {
  try {
    const rawGroup = typeof req.query.bloodGroup === 'string' ? req.query.bloodGroup.trim().toUpperCase() : '';
    const city = typeof req.query.city === 'string' ? req.query.city.trim() : '';
    const includeCompatible = req.query.compatible === 'true';

    const conditions = [
      eq(donorProfiles.isVerified, true),
      eq(donorProfiles.visibilityConsent, true),
      eq(donorProfiles.availabilityStatus, 'available'),
      eq(users.accountStatus, 'active'),
    ];

    if (rawGroup && isBloodGroupCode(rawGroup)) {
      if (includeCompatible) {
        const compatibleCodes = [...getCompatibleDonorGroups(rawGroup)];
        conditions.push(inArray(bloodGroups.code, compatibleCodes));
      } else {
        conditions.push(eq(bloodGroups.code, rawGroup));
      }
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
        bloodGroup: bloodGroups.code,
        city: donorProfiles.city,
        state: donorProfiles.state,
        availabilityStatus: donorProfiles.availabilityStatus,
        isVerified: donorProfiles.isVerified,
        lastDonationDate: donorProfiles.lastDonationDate,
        isSampleData: donorProfiles.isSampleData,
      })
      .from(donorProfiles)
      .innerJoin(users, eq(donorProfiles.userId, users.id))
      .innerJoin(bloodGroups, eq(donorProfiles.bloodGroupId, bloodGroups.id))
      .where(and(...conditions))
      .orderBy(desc(donorProfiles.verifiedAt), asc(donorProfiles.city))
      .limit(50);

    res.json({
      donors: rows.map((row) => ({
        id: row.id,
        displayName: toFirstNameMasked(row.fullName),
        bloodGroup: row.bloodGroup,
        city: row.city,
        state: row.state,
        availabilityStatus: row.availabilityStatus,
        isVerified: row.isVerified,
        lastDonationDate: row.lastDonationDate,
        isSampleData: row.isSampleData,
      })),
    });
  } catch (error) {
    handleRouteError(res, 'GET /api/public/donors', error);
  }
});

// Inventory aggregate availability summary (non-sensitive public counts)
router.get('/inventory-summary', async (_req, res) => {
  try {
    const today = new Date().toISOString().slice(0, 10);
    const rows = await db
      .select({
        bloodGroup: bloodGroups.code,
        unitsAvailable: sql<number>`coalesce(sum(${bloodInventory.unitsAvailable}) filter (where ${bloodInventory.status} = 'available' and ${bloodInventory.expiryDate} >= ${today}), 0)::int`,
      })
      .from(bloodGroups)
      .leftJoin(
        bloodInventory,
        and(eq(bloodInventory.bloodGroupId, bloodGroups.id), gt(bloodInventory.unitsAvailable, 0)),
      )
      .groupBy(bloodGroups.id, bloodGroups.code)
      .orderBy(asc(bloodGroups.id));

    res.json({ summary: rows });
  } catch (error) {
    handleRouteError(res, 'GET /api/public/inventory-summary', error);
  }
});

const contactSchema = z.object({
  name: z.string().trim().min(2, 'Please enter your name.').max(120),
  email: z.string().trim().email('Please enter a valid email address.').max(160),
  subject: z.string().trim().min(3, 'Please enter a subject.').max(160),
  message: z.string().trim().min(10, 'Message must be at least 10 characters.').max(2000),
});

router.post('/contact', async (req, res) => {
  try {
    const parsed = contactSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid inquiry data.' });
      return;
    }

    const [created] = await db
      .insert(contactMessages)
      .values({
        name: parsed.data.name,
        email: parsed.data.email,
        subject: parsed.data.subject,
        message: parsed.data.message,
      })
      .returning({ id: contactMessages.id, createdAt: contactMessages.createdAt });

    res.status(201).json({
      message: 'Thank you. Your inquiry has been received by the LifeLink team.',
      inquiry: created,
    });
  } catch (error) {
    handleRouteError(res, 'POST /api/public/contact', error);
  }
});

export default router;
