import { Router } from 'express';
import { asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  announcements,
  auditLogs,
  bloodGroups,
  bloodInventory,
  bloodRequestStatusHistory,
  bloodRequests,
  campRegistrations,
  contactMessages,
  donationCamps,
  donations,
  donorProfiles,
  donorResponses,
  inventoryTransactions,
  notifications,
  roles,
  seekerProfiles,
  users,
} from '../../db/schema.ts';
import { requireAuth, requireRole, type AuthRequest } from '../../middleware/auth.ts';
import {
  createNotification,
  getRoleIdByName,
  handleRouteError,
  logAudit,
  parsePositiveInt,
  sanitizeCsvCell,
} from '../helpers.ts';

const router = Router();

router.use(requireAuth, requireRole('admin'));

router.get('/analytics', async (_req, res) => {
  try {
    const today = new Date().toISOString().slice(0, 10);
    const soonDate = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);

    const [donorStats] = await db
      .select({
        total: sql<number>`count(*)::int`,
        verified: sql<number>`count(*) filter (where ${donorProfiles.isVerified} = true)::int`,
        available: sql<number>`count(*) filter (where ${donorProfiles.availabilityStatus} = 'available')::int`,
        sampleCount: sql<number>`count(*) filter (where ${donorProfiles.isSampleData} = true)::int`,
      })
      .from(donorProfiles);

    const [seekerStats] = await db
      .select({
        total: sql<number>`count(*)::int`,
        sampleCount: sql<number>`count(*) filter (where ${users.isSampleData} = true)::int`,
      })
      .from(users)
      .innerJoin(roles, eq(users.roleId, roles.id))
      .where(eq(roles.name, 'seeker'));

    const [requestStats] = await db
      .select({
        total: sql<number>`count(*)::int`,
        active: sql<number>`count(*) filter (where ${bloodRequests.status} in ('pending', 'searching', 'donor_responded'))::int`,
        fulfilled: sql<number>`count(*) filter (where ${bloodRequests.status} = 'fulfilled')::int`,
        cancelled: sql<number>`count(*) filter (where ${bloodRequests.status} = 'cancelled')::int`,
      })
      .from(bloodRequests);

    const [donationStats] = await db
      .select({
        total: sql<number>`count(*)::int`,
        verified: sql<number>`count(*) filter (where ${donations.verificationStatus} = 'verified')::int`,
        pending: sql<number>`count(*) filter (where ${donations.verificationStatus} = 'pending')::int`,
        verifiedUnits: sql<number>`coalesce(sum(${donations.unitsDonated}) filter (where ${donations.verificationStatus} = 'verified'), 0)::int`,
      })
      .from(donations);

    const [campStats] = await db
      .select({
        upcoming: sql<number>`count(*) filter (where ${donationCamps.status} in ('upcoming', 'ongoing'))::int`,
        total: sql<number>`count(*)::int`,
      })
      .from(donationCamps);

    const bloodGroupDistribution = await db
      .select({
        bloodGroup: bloodGroups.code,
        donors: sql<number>`count(distinct ${donorProfiles.id})::int`,
        verifiedDonors: sql<number>`count(distinct ${donorProfiles.id}) filter (where ${donorProfiles.isVerified} = true)::int`,
        availableUnits: sql<number>`coalesce(sum(${bloodInventory.unitsAvailable}) filter (where ${bloodInventory.status} = 'available' and ${bloodInventory.expiryDate} >= ${today}), 0)::int`,
        expiringSoonUnits: sql<number>`coalesce(sum(${bloodInventory.unitsAvailable}) filter (where ${bloodInventory.status} = 'available' and ${bloodInventory.expiryDate} >= ${today} and ${bloodInventory.expiryDate} <= ${soonDate}), 0)::int`,
      })
      .from(bloodGroups)
      .leftJoin(donorProfiles, eq(donorProfiles.bloodGroupId, bloodGroups.id))
      .leftJoin(bloodInventory, eq(bloodInventory.bloodGroupId, bloodGroups.id))
      .groupBy(bloodGroups.id, bloodGroups.code)
      .orderBy(asc(bloodGroups.id));

    const requestStatusDistribution = await db
      .select({
        status: bloodRequests.status,
        count: sql<number>`count(*)::int`,
      })
      .from(bloodRequests)
      .groupBy(bloodRequests.status);

    const monthlyDonations = await db
      .select({
        month: sql<string>`to_char(${donations.donationDate}, 'YYYY-MM')`,
        donations: sql<number>`count(*)::int`,
        units: sql<number>`coalesce(sum(${donations.unitsDonated}), 0)::int`,
      })
      .from(donations)
      .where(eq(donations.verificationStatus, 'verified'))
      .groupBy(sql`to_char(${donations.donationDate}, 'YYYY-MM')`)
      .orderBy(sql`to_char(${donations.donationDate}, 'YYYY-MM')`)
      .limit(12);

    const totalUnitsAvailable = bloodGroupDistribution.reduce(
      (sum, row) => sum + row.availableUnits,
      0,
    );
    const lowStockGroups = bloodGroupDistribution
      .filter((row) => row.availableUnits < 10)
      .map((row) => row.bloodGroup);
    const expiringSoonTotal = bloodGroupDistribution.reduce(
      (sum, row) => sum + row.expiringSoonUnits,
      0,
    );

    const [sampleCheck] = await db
      .select({
        donors: sql<number>`count(*) filter (where ${donorProfiles.isSampleData} = true)::int`,
      })
      .from(donorProfiles);

    res.json({
      overview: {
        totalDonors: donorStats?.total ?? 0,
        verifiedDonors: donorStats?.verified ?? 0,
        availableDonors: donorStats?.available ?? 0,
        totalSeekers: seekerStats?.total ?? 0,
        activeRequests: requestStats?.active ?? 0,
        fulfilledRequests: requestStats?.fulfilled ?? 0,
        totalRequests: requestStats?.total ?? 0,
        totalDonations: donationStats?.total ?? 0,
        verifiedDonations: donationStats?.verified ?? 0,
        pendingDonations: donationStats?.pending ?? 0,
        verifiedUnitsDonated: donationStats?.verifiedUnits ?? 0,
        upcomingCamps: campStats?.upcoming ?? 0,
        availableInventoryUnits: totalUnitsAvailable,
        expiringSoonUnits: expiringSoonTotal,
        lowStockGroups,
        hasSampleData: (sampleCheck?.donors ?? 0) > 0,
        sampleDonorCount: sampleCheck?.donors ?? 0,
      },
      bloodGroupDistribution,
      requestStatusDistribution,
      monthlyDonations,
    });
  } catch (error) {
    handleRouteError(res, 'GET /api/admin/analytics', error);
  }
});

router.get('/users', async (_req, res) => {
  try {
    const rows = await db
      .select({
        id: users.id,
        email: users.email,
        fullName: users.fullName,
        phone: users.phone,
        role: roles.name,
        accountStatus: users.accountStatus,
        isSampleData: users.isSampleData,
        createdAt: users.createdAt,
      })
      .from(users)
      .innerJoin(roles, eq(users.roleId, roles.id))
      .orderBy(desc(users.createdAt));

    res.json({ users: rows });
  } catch (error) {
    handleRouteError(res, 'GET /api/admin/users', error);
  }
});

const statusSchema = z.object({
  accountStatus: z.enum(['active', 'suspended']),
});

router.patch('/users/:id/status', async (req: AuthRequest, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid user ID.' });
      return;
    }
    if (id === req.appUser!.id) {
      res.status(400).json({ error: 'You cannot suspend your own administrator account.' });
      return;
    }
    const parsed = statusSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid account status.' });
      return;
    }

    const [updated] = await db
      .update(users)
      .set({ accountStatus: parsed.data.accountStatus, updatedAt: new Date() })
      .where(eq(users.id, id))
      .returning({ id: users.id, email: users.email, accountStatus: users.accountStatus });

    if (!updated) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    await logAudit({
      actorUserId: req.appUser!.id,
      action: 'USER_STATUS_CHANGED',
      entityType: 'user',
      entityId: id,
      details: { accountStatus: parsed.data.accountStatus },
    });

    res.json({ user: updated });
  } catch (error) {
    handleRouteError(res, 'PATCH /api/admin/users/:id/status', error);
  }
});

router.get('/donors', async (_req, res) => {
  try {
    const rows = await db
      .select({
        id: donorProfiles.id,
        userId: donorProfiles.userId,
        fullName: users.fullName,
        email: users.email,
        phone: users.phone,
        bloodGroup: bloodGroups.code,
        city: donorProfiles.city,
        state: donorProfiles.state,
        availabilityStatus: donorProfiles.availabilityStatus,
        isVerified: donorProfiles.isVerified,
        verifiedAt: donorProfiles.verifiedAt,
        visibilityConsent: donorProfiles.visibilityConsent,
        lastDonationDate: donorProfiles.lastDonationDate,
        isSampleData: donorProfiles.isSampleData,
        createdAt: donorProfiles.createdAt,
      })
      .from(donorProfiles)
      .innerJoin(users, eq(donorProfiles.userId, users.id))
      .innerJoin(bloodGroups, eq(donorProfiles.bloodGroupId, bloodGroups.id))
      .orderBy(asc(donorProfiles.isVerified), desc(donorProfiles.createdAt));

    res.json({ donors: rows });
  } catch (error) {
    handleRouteError(res, 'GET /api/admin/donors', error);
  }
});

const verifyDonorSchema = z.object({
  isVerified: z.boolean(),
});

router.patch('/donors/:id/verify', async (req: AuthRequest, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid donor profile ID.' });
      return;
    }
    const parsed = verifyDonorSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid verification payload.' });
      return;
    }

    const [updated] = await db
      .update(donorProfiles)
      .set({
        isVerified: parsed.data.isVerified,
        verifiedByUserId: parsed.data.isVerified ? req.appUser!.id : null,
        verifiedAt: parsed.data.isVerified ? new Date() : null,
        updatedAt: new Date(),
      })
      .where(eq(donorProfiles.id, id))
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'Donor profile not found.' });
      return;
    }

    await createNotification({
      userId: updated.userId,
      category: 'verification',
      title: parsed.data.isVerified
        ? 'Your donor profile is verified'
        : 'Donor verification status updated',
      message: parsed.data.isVerified
        ? 'Administrators verified your profile details. If you opted in to visibility consent, your anonymized listing now appears in compatible searches.'
        : 'Your donor profile verification was removed. Please review your details or contact support.',
      linkPath: '/donor/profile',
    });

    await logAudit({
      actorUserId: req.appUser!.id,
      action: parsed.data.isVerified ? 'DONOR_VERIFIED' : 'DONOR_UNVERIFIED',
      entityType: 'donor_profile',
      entityId: id,
    });

    res.json({ donor: updated });
  } catch (error) {
    handleRouteError(res, 'PATCH /api/admin/donors/:id/verify', error);
  }
});

router.get('/audit-logs', async (_req, res) => {
  try {
    const rows = await db
      .select({
        id: auditLogs.id,
        action: auditLogs.action,
        entityType: auditLogs.entityType,
        entityId: auditLogs.entityId,
        details: auditLogs.details,
        actorName: users.fullName,
        actorEmail: users.email,
        createdAt: auditLogs.createdAt,
      })
      .from(auditLogs)
      .leftJoin(users, eq(auditLogs.actorUserId, users.id))
      .orderBy(desc(auditLogs.createdAt))
      .limit(150);

    res.json({ logs: rows });
  } catch (error) {
    handleRouteError(res, 'GET /api/admin/audit-logs', error);
  }
});

router.get('/contact-messages', async (_req, res) => {
  try {
    const rows = await db
      .select()
      .from(contactMessages)
      .orderBy(desc(contactMessages.createdAt))
      .limit(100);
    res.json({ messages: rows });
  } catch (error) {
    handleRouteError(res, 'GET /api/admin/contact-messages', error);
  }
});

router.patch('/contact-messages/:id', async (req: AuthRequest, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid message ID.' });
      return;
    }
    const parsed = z.object({ status: z.enum(['new', 'reviewed', 'resolved']) }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid status.' });
      return;
    }
    const [updated] = await db
      .update(contactMessages)
      .set({ status: parsed.data.status })
      .where(eq(contactMessages.id, id))
      .returning();

    res.json({ messageRecord: updated });
  } catch (error) {
    handleRouteError(res, 'PATCH /api/admin/contact-messages/:id', error);
  }
});

// CSV Export endpoint (formula-injection protected)
router.get('/reports/export', async (req: AuthRequest, res) => {
  try {
    const type = typeof req.query.type === 'string' ? req.query.type : 'donors';
    let csv = '';
    const dateTag = new Date().toISOString().slice(0, 10);

    if (type === 'donors') {
      const rows = await db
        .select({
          id: donorProfiles.id,
          fullName: users.fullName,
          email: users.email,
          bloodGroup: bloodGroups.code,
          city: donorProfiles.city,
          state: donorProfiles.state,
          availability: donorProfiles.availabilityStatus,
          verified: donorProfiles.isVerified,
          consent: donorProfiles.visibilityConsent,
          lastDonationDate: donorProfiles.lastDonationDate,
          dataOrigin: sql<string>`case when ${donorProfiles.isSampleData} then 'Sample' else 'Operational' end`,
        })
        .from(donorProfiles)
        .innerJoin(users, eq(donorProfiles.userId, users.id))
        .innerJoin(bloodGroups, eq(donorProfiles.bloodGroupId, bloodGroups.id))
        .orderBy(asc(donorProfiles.id));

      csv = [
        ['ID', 'Name', 'Email', 'Blood Group', 'City', 'State', 'Availability', 'Verified', 'Public Consent', 'Last Donation', 'Data Origin'].map(sanitizeCsvCell).join(','),
        ...rows.map((r) =>
          [r.id, r.fullName, r.email, r.bloodGroup, r.city, r.state, r.availability, r.verified ? 'Yes' : 'No', r.consent ? 'Yes' : 'No', r.lastDonationDate ?? '', r.dataOrigin].map(sanitizeCsvCell).join(','),
        ),
      ].join('\n');
    } else if (type === 'requests') {
      const rows = await db
        .select({
          id: bloodRequests.id,
          bloodGroup: bloodGroups.code,
          units: bloodRequests.unitsRequired,
          hospital: bloodRequests.hospitalName,
          city: bloodRequests.hospitalCity,
          urgency: bloodRequests.urgency,
          status: bloodRequests.status,
          neededBy: bloodRequests.neededByDate,
          dataOrigin: sql<string>`case when ${bloodRequests.isSampleData} then 'Sample' else 'Operational' end`,
        })
        .from(bloodRequests)
        .innerJoin(bloodGroups, eq(bloodRequests.bloodGroupId, bloodGroups.id))
        .orderBy(desc(bloodRequests.createdAt));

      csv = [
        ['ID', 'Blood Group', 'Units', 'Hospital', 'City', 'Urgency', 'Status', 'Needed By', 'Data Origin'].map(sanitizeCsvCell).join(','),
        ...rows.map((r) =>
          [r.id, r.bloodGroup, r.units, r.hospital, r.city, r.urgency, r.status, r.neededBy, r.dataOrigin].map(sanitizeCsvCell).join(','),
        ),
      ].join('\n');
    } else if (type === 'inventory') {
      const rows = await db
        .select({
          id: bloodInventory.id,
          bloodGroup: bloodGroups.code,
          component: bloodInventory.componentType,
          units: bloodInventory.unitsAvailable,
          collectionDate: bloodInventory.collectionDate,
          expiryDate: bloodInventory.expiryDate,
          location: bloodInventory.storageLocation,
          status: bloodInventory.status,
          dataOrigin: sql<string>`case when ${bloodInventory.isSampleData} then 'Sample' else 'Operational' end`,
        })
        .from(bloodInventory)
        .innerJoin(bloodGroups, eq(bloodInventory.bloodGroupId, bloodGroups.id))
        .orderBy(asc(bloodInventory.expiryDate));

      csv = [
        ['Batch ID', 'Blood Group', 'Component', 'Units Available', 'Collection Date', 'Expiry Date', 'Storage Location', 'Status', 'Data Origin'].map(sanitizeCsvCell).join(','),
        ...rows.map((r) =>
          [r.id, r.bloodGroup, r.component, r.units, r.collectionDate, r.expiryDate, r.location, r.status, r.dataOrigin].map(sanitizeCsvCell).join(','),
        ),
      ].join('\n');
    } else if (type === 'donations') {
      const rows = await db
        .select({
          id: donations.id,
          donorName: users.fullName,
          bloodGroup: bloodGroups.code,
          units: donations.unitsDonated,
          date: donations.donationDate,
          location: donations.location,
          status: donations.verificationStatus,
          dataOrigin: sql<string>`case when ${donations.isSampleData} then 'Sample' else 'Operational' end`,
        })
        .from(donations)
        .innerJoin(donorProfiles, eq(donations.donorProfileId, donorProfiles.id))
        .innerJoin(users, eq(donorProfiles.userId, users.id))
        .innerJoin(bloodGroups, eq(donations.bloodGroupId, bloodGroups.id))
        .orderBy(desc(donations.donationDate));

      csv = [
        ['ID', 'Donor', 'Blood Group', 'Units', 'Donation Date', 'Location', 'Verification Status', 'Data Origin'].map(sanitizeCsvCell).join(','),
        ...rows.map((r) =>
          [r.id, r.donorName, r.bloodGroup, r.units, r.date, r.location, r.status, r.dataOrigin].map(sanitizeCsvCell).join(','),
        ),
      ].join('\n');
    } else {
      res.status(400).json({ error: 'Unsupported report type.' });
      return;
    }

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="lifelink-${type}-${dateTag}.csv"`);
    res.send(csv);
  } catch (error) {
    handleRouteError(res, 'GET /api/admin/reports/export', error);
  }
});

// Explicit, clearly flagged demonstration data loader (so academic demos can verify populated charts & workflows)
router.post('/sample-data/load', async (req: AuthRequest, res) => {
  try {
    const [existingSample] = await db
      .select({ id: donorProfiles.id })
      .from(donorProfiles)
      .where(eq(donorProfiles.isSampleData, true))
      .limit(1);

    if (existingSample) {
      res.status(409).json({ error: 'Sample demonstration data is already loaded.' });
      return;
    }

    const adminId = req.appUser!.id;
    const donorRoleId = await getRoleIdByName('donor');
    const seekerRoleId = await getRoleIdByName('seeker');
    const bgRows = await db.select().from(bloodGroups);
    const bgId = (code: string) => bgRows.find((b) => b.code === code)!.id;

    const addDays = (offset: number) =>
      new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);

    await db.transaction(async (tx) => {
      const sampleDonors = [
        { uid: 'sample-donor-01', email: 'ananya.rao@sample.lifelink.local', name: 'Ananya Rao', phone: '+91 98450 11201', group: 'O-', city: 'Bengaluru', state: 'Karnataka', verified: true, consent: true, lastDate: addDays(-120) },
        { uid: 'sample-donor-02', email: 'karthik.nair@sample.lifelink.local', name: 'Karthik Nair', phone: '+91 98450 11202', group: 'O+', city: 'Bengaluru', state: 'Karnataka', verified: true, consent: true, lastDate: addDays(-95) },
        { uid: 'sample-donor-03', email: 'meera.iyer@sample.lifelink.local', name: 'Meera Iyer', phone: '+91 98450 11203', group: 'A+', city: 'Chennai', state: 'Tamil Nadu', verified: true, consent: true, lastDate: addDays(-150) },
        { uid: 'sample-donor-04', email: 'rohan.desai@sample.lifelink.local', name: 'Rohan Desai', phone: '+91 98450 11204', group: 'B+', city: 'Hyderabad', state: 'Telangana', verified: true, consent: true, lastDate: addDays(-110) },
        { uid: 'sample-donor-05', email: 'priya.menon@sample.lifelink.local', name: 'Priya Menon', phone: '+91 98450 11205', group: 'A-', city: 'Kochi', state: 'Kerala', verified: true, consent: true, lastDate: addDays(-180) },
        { uid: 'sample-donor-06', email: 'vikram.shah@sample.lifelink.local', name: 'Vikram Shah', phone: '+91 98450 11206', group: 'AB+', city: 'Mumbai', state: 'Maharashtra', verified: true, consent: true, lastDate: addDays(-100) },
        { uid: 'sample-donor-07', email: 'divya.kapoor@sample.lifelink.local', name: 'Divya Kapoor', phone: '+91 98450 11207', group: 'B-', city: 'Bengaluru', state: 'Karnataka', verified: false, consent: true, lastDate: null },
        { uid: 'sample-donor-08', email: 'arjun.patel@sample.lifelink.local', name: 'Arjun Patel', phone: '+91 98450 11208', group: 'AB-', city: 'Pune', state: 'Maharashtra', verified: true, consent: false, lastDate: addDays(-210) },
      ];

      const donorProfileIds: number[] = [];
      for (const d of sampleDonors) {
        const [u] = await tx
          .insert(users)
          .values({
            uid: d.uid,
            email: d.email,
            fullName: d.name,
            phone: d.phone,
            roleId: donorRoleId,
            roleSelected: true,
            isSampleData: true,
          })
          .returning();

        const [dp] = await tx
          .insert(donorProfiles)
          .values({
            userId: u.id,
            bloodGroupId: bgId(d.group),
            city: d.city,
            state: d.state,
            availabilityStatus: 'available',
            isVerified: d.verified,
            verifiedByUserId: d.verified ? adminId : null,
            verifiedAt: d.verified ? new Date() : null,
            visibilityConsent: d.consent,
            lastDonationDate: d.lastDate,
            isSampleData: true,
          })
          .returning();
        donorProfileIds.push(dp.id);
      }

      const [seekerUser] = await tx
        .insert(users)
        .values({
          uid: 'sample-seeker-01',
          email: 'stmartha.desk@sample.lifelink.local',
          fullName: 'St. Martha Blood Desk',
          phone: '+91 80 2227 5081',
          roleId: seekerRoleId,
          roleSelected: true,
          isSampleData: true,
        })
        .returning();

      await tx.insert(seekerProfiles).values({
        userId: seekerUser.id,
        organizationName: 'St. Martha Memorial Hospital (Sample)',
        city: 'Bengaluru',
        state: 'Karnataka',
        emergencyContactName: 'Duty Coordinator',
        emergencyContactPhone: '+91 80 2227 5081',
        isSampleData: true,
      });

      const insertedCamps = await tx
        .insert(donationCamps)
        .values([
          {
            title: 'City Civic Hall Autumn Blood Drive (Sample)',
            description: 'Community voluntary whole-blood donation camp organized with licensed hematology nursing teams and post-donation refreshment care.',
            organizer: 'LifeLink Community Health Partners',
            venue: 'Town Hall Annex, Wing B',
            city: 'Bengaluru',
            address: '14 Kasturba Road, Central District',
            campDate: addDays(12),
            startTime: '09:00 AM',
            endTime: '04:00 PM',
            capacity: 80,
            status: 'upcoming',
            createdByUserId: adminId,
            isSampleData: true,
          },
          {
            title: 'University Campus Donor Awareness Camp (Sample)',
            description: 'Annual student and faculty voluntary donation drive with on-site hemoglobin screening and verified digital donation logs.',
            organizer: 'National Youth Health Forum',
            venue: 'Main Auditorium Foyer',
            city: 'Chennai',
            address: '22 College Avenue, Guindy',
            campDate: addDays(21),
            startTime: '10:00 AM',
            endTime: '03:30 PM',
            capacity: 120,
            status: 'upcoming',
            createdByUserId: adminId,
            isSampleData: true,
          },
          {
            title: 'Tech Park Quarterly Blood Drive (Sample)',
            description: 'Scheduled workplace blood donation camp supporting regional tertiary hospitals with packed red cell inventory.',
            organizer: 'Metro Hospital Blood Bank',
            venue: 'Block C Atrium',
            city: 'Hyderabad',
            address: 'HITEC Corridor, Madhapur',
            campDate: addDays(30),
            startTime: '09:30 AM',
            endTime: '04:30 PM',
            capacity: 60,
            status: 'upcoming',
            createdByUserId: adminId,
            isSampleData: true,
          },
        ])
        .returning();

      await tx.insert(campRegistrations).values([
        { campId: insertedCamps[0].id, donorProfileId: donorProfileIds[0], status: 'registered' },
        { campId: insertedCamps[0].id, donorProfileId: donorProfileIds[1], status: 'registered' },
        { campId: insertedCamps[1].id, donorProfileId: donorProfileIds[2], status: 'registered' },
      ]);

      const insertedRequests = await tx
        .insert(bloodRequests)
        .values([
          {
            requesterUserId: seekerUser.id,
            bloodGroupId: bgId('O-'),
            unitsRequired: 2,
            hospitalName: 'St. Martha Memorial Hospital',
            hospitalCity: 'Bengaluru',
            patientReference: 'ICU-Ward-4B (Sample)',
            urgency: 'critical',
            contactPhone: '+91 80 2227 5081',
            neededByDate: addDays(1),
            notes: 'Pre-surgical trauma support. Compatible O- RBC donors requested.',
            status: 'donor_responded',
            isSampleData: true,
          },
          {
            requesterUserId: seekerUser.id,
            bloodGroupId: bgId('A+'),
            unitsRequired: 3,
            hospitalName: 'City Care Specialty Center',
            hospitalCity: 'Chennai',
            patientReference: 'Oncology-Unit-2 (Sample)',
            urgency: 'urgent',
            contactPhone: '+91 44 2499 1020',
            neededByDate: addDays(4),
            notes: 'Scheduled transfusion support.',
            status: 'searching',
            isSampleData: true,
          },
          {
            requesterUserId: seekerUser.id,
            bloodGroupId: bgId('B+'),
            unitsRequired: 1,
            hospitalName: 'Deccan Medical Institute',
            hospitalCity: 'Hyderabad',
            patientReference: 'Orthopedic-Ward-1 (Sample)',
            urgency: 'routine',
            contactPhone: '+91 40 2345 6789',
            neededByDate: addDays(7),
            notes: 'Routine standby unit.',
            status: 'fulfilled',
            isSampleData: true,
          },
        ])
        .returning();

      await tx.insert(bloodRequestStatusHistory).values([
        { requestId: insertedRequests[0].id, previousStatus: null, newStatus: 'searching', changedByUserId: seekerUser.id, note: 'Request opened (Sample).' },
        { requestId: insertedRequests[0].id, previousStatus: 'searching', newStatus: 'donor_responded', changedByUserId: adminId, note: 'Sample compatible donor offered assistance.' },
        { requestId: insertedRequests[1].id, previousStatus: null, newStatus: 'searching', changedByUserId: seekerUser.id, note: 'Request opened (Sample).' },
        { requestId: insertedRequests[2].id, previousStatus: null, newStatus: 'fulfilled', changedByUserId: adminId, note: 'Fulfilled from verified hospital stock (Sample).' },
      ]);

      await tx.insert(donorResponses).values({
        requestId: insertedRequests[0].id,
        donorProfileId: donorProfileIds[0],
        status: 'offered',
        message: 'Available to visit the blood bank within 90 minutes (Sample).',
      });

      await tx.insert(donations).values([
        { donorProfileId: donorProfileIds[0], bloodGroupId: bgId('O-'), unitsDonated: 1, donationDate: addDays(-120), location: 'City Central Blood Bank', verificationStatus: 'verified', verifiedByUserId: adminId, verifiedAt: new Date(), notes: 'Sample verified record.', isSampleData: true },
        { donorProfileId: donorProfileIds[1], bloodGroupId: bgId('O+'), unitsDonated: 1, donationDate: addDays(-95), location: 'Town Hall Annex Camp', verificationStatus: 'verified', verifiedByUserId: adminId, verifiedAt: new Date(), notes: 'Sample verified record.', isSampleData: true },
        { donorProfileId: donorProfileIds[2], bloodGroupId: bgId('A+'), unitsDonated: 1, donationDate: addDays(-60), location: 'Guindy Campus Drive', verificationStatus: 'verified', verifiedByUserId: adminId, verifiedAt: new Date(), notes: 'Sample verified record.', isSampleData: true },
        { donorProfileId: donorProfileIds[3], bloodGroupId: bgId('B+'), unitsDonated: 1, donationDate: addDays(-30), location: 'Deccan Medical Institute', verificationStatus: 'verified', verifiedByUserId: adminId, verifiedAt: new Date(), notes: 'Sample verified record.', isSampleData: true },
        { donorProfileId: donorProfileIds[4], bloodGroupId: bgId('A-'), unitsDonated: 1, donationDate: addDays(-15), location: 'Kochi Community Bank', verificationStatus: 'pending', notes: 'Awaiting admin review (Sample).', isSampleData: true },
      ]);

      const invRows = [
        { code: 'O-', units: 6, coll: addDays(-25), exp: addDays(10), loc: 'Cold Storage Unit A-01' },
        { code: 'O+', units: 24, coll: addDays(-12), exp: addDays(30), loc: 'Cold Storage Unit A-02' },
        { code: 'A+', units: 18, coll: addDays(-10), exp: addDays(32), loc: 'Cold Storage Unit B-01' },
        { code: 'A-', units: 7, coll: addDays(-28), exp: addDays(9), loc: 'Cold Storage Unit B-02' },
        { code: 'B+', units: 16, coll: addDays(-8), exp: addDays(34), loc: 'Cold Storage Unit C-01' },
        { code: 'B-', units: 5, coll: addDays(-15), exp: addDays(27), loc: 'Cold Storage Unit C-02' },
        { code: 'AB+', units: 14, coll: addDays(-6), exp: addDays(36), loc: 'Cold Storage Unit D-01' },
        { code: 'AB-', units: 4, coll: addDays(-30), exp: addDays(7), loc: 'Cold Storage Unit D-02' },
      ];

      for (const item of invRows) {
        const [batch] = await tx
          .insert(bloodInventory)
          .values({
            bloodGroupId: bgId(item.code),
            componentType: 'packed_rbc',
            unitsAvailable: item.units,
            collectionDate: item.coll,
            expiryDate: item.exp,
            storageLocation: item.loc,
            status: 'available',
            updatedByUserId: adminId,
            isSampleData: true,
          })
          .returning();

        await tx.insert(inventoryTransactions).values({
          inventoryId: batch.id,
          transactionType: 'in',
          unitsDelta: item.units,
          balanceAfter: item.units,
          reason: 'Sample demonstration inventory batch',
          performedByUserId: adminId,
        });
      }

      await tx.insert(announcements).values([
        {
          title: 'Low O- and AB- reserves this week (Sample)',
          body: 'Hospitals in the central network currently show lower than target reserve levels for O-negative and AB-negative packed red cells. Eligible verified donors are encouraged to book a slot at an upcoming camp.',
          audience: 'all',
          status: 'published',
          publishedAt: new Date(),
          createdByUserId: adminId,
          isSampleData: true,
        },
        {
          title: 'Reminder: Verify donor profile consent settings (Sample)',
          body: 'Only verified donors who explicitly enable visibility consent appear in public donor searches. Review your privacy preferences inside your Donor Profile.',
          audience: 'donors',
          status: 'published',
          publishedAt: new Date(),
          createdByUserId: adminId,
          isSampleData: true,
        },
      ]);
    });

    await logAudit({
      actorUserId: adminId,
      action: 'SAMPLE_DATA_LOADED',
      entityType: 'system',
      entityId: 'sample',
    });

    res.status(201).json({ message: 'Sample demonstration data loaded successfully.' });
  } catch (error) {
    handleRouteError(res, 'POST /api/admin/sample-data/load', error);
  }
});

router.delete('/sample-data', async (req: AuthRequest, res) => {
  try {
    await db.transaction(async (tx) => {
      const sampleUsers = await tx
        .select({ id: users.id })
        .from(users)
        .where(eq(users.isSampleData, true));
      const sampleUserIds = sampleUsers.map((u) => u.id);

      await tx.delete(donations).where(eq(donations.isSampleData, true));
      await tx.delete(bloodRequests).where(eq(bloodRequests.isSampleData, true));
      await tx.delete(donationCamps).where(eq(donationCamps.isSampleData, true));
      await tx.delete(bloodInventory).where(eq(bloodInventory.isSampleData, true));
      await tx.delete(announcements).where(eq(announcements.isSampleData, true));
      await tx.delete(seekerProfiles).where(eq(seekerProfiles.isSampleData, true));
      await tx.delete(donorProfiles).where(eq(donorProfiles.isSampleData, true));

      if (sampleUserIds.length > 0) {
        await tx
          .delete(bloodRequestStatusHistory)
          .where(inArray(bloodRequestStatusHistory.changedByUserId, sampleUserIds));
        await tx
          .delete(notifications)
          .where(inArray(notifications.userId, sampleUserIds));
        await tx
          .update(auditLogs)
          .set({ actorUserId: null })
          .where(inArray(auditLogs.actorUserId, sampleUserIds));
        await tx.delete(users).where(inArray(users.id, sampleUserIds));
      }
    });

    await logAudit({
      actorUserId: req.appUser!.id,
      action: 'SAMPLE_DATA_CLEARED',
      entityType: 'system',
      entityId: 'sample',
    });

    res.json({ message: 'Sample demonstration data cleared. Operational records are untouched.' });
  } catch (error) {
    handleRouteError(res, 'DELETE /api/admin/sample-data', error);
  }
});

export default router;
