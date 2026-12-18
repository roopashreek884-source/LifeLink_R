import { Router } from 'express';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  bloodGroups,
  bloodRequestStatusHistory,
  bloodRequests,
  donorProfiles,
  donorResponses,
  users,
} from '../../db/schema.ts';
import { requireAuth, requireRole, type AuthRequest } from '../../middleware/auth.ts';
import {
  getCompatibleDonorGroups,
  getCompatibleRecipientGroups,
  type BloodGroupCode,
} from '../../shared/bloodCompatibility.ts';
import {
  createBulkNotifications,
  createNotification,
  handleRouteError,
  logAudit,
  parsePositiveInt,
  toFirstNameMasked,
} from '../helpers.ts';

const router = Router();

const createRequestSchema = z.object({
  bloodGroupCode: z.enum(['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-']),
  unitsRequired: z.coerce.number().int().min(1).max(20),
  hospitalName: z.string().trim().min(2, 'Hospital name is required.').max(160),
  hospitalCity: z.string().trim().min(2, 'Hospital city is required.').max(100),
  hospitalAddress: z.string().trim().max(300).optional().default(''),
  patientReference: z.string().trim().min(2, 'Patient reference or ward is required.').max(120),
  urgency: z.enum(['routine', 'urgent', 'critical']).default('urgent'),
  contactPhone: z.string().trim().min(6, 'Contact phone is required.').max(30),
  neededByDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD date format.'),
  notes: z.string().trim().max(1000).optional().default(''),
});

const statusUpdateSchema = z.object({
  status: z.enum(['pending', 'searching', 'donor_responded', 'fulfilled', 'cancelled', 'expired']),
  note: z.string().trim().max(500).optional().default(''),
});

const donorRespondSchema = z.object({
  status: z.enum(['offered', 'declined', 'withdrawn']),
  message: z.string().trim().max(500).optional().default(''),
});

const seekerResponseActionSchema = z.object({
  status: z.enum(['accepted_by_seeker', 'rejected_by_seeker']),
});

const ALLOWED_TRANSITIONS: Record<string, ReadonlyArray<string>> = {
  pending: ['searching', 'donor_responded', 'cancelled', 'expired'],
  searching: ['donor_responded', 'fulfilled', 'cancelled', 'expired'],
  donor_responded: ['searching', 'fulfilled', 'cancelled', 'expired'],
  fulfilled: [],
  cancelled: [],
  expired: [],
};

router.post('/', requireAuth, requireRole('seeker', 'admin'), async (req: AuthRequest, res) => {
  try {
    const parsed = createRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid blood request.' });
      return;
    }

    const [bg] = await db
      .select({ id: bloodGroups.id })
      .from(bloodGroups)
      .where(eq(bloodGroups.code, parsed.data.bloodGroupCode))
      .limit(1);

    if (!bg) {
      res.status(400).json({ error: 'Invalid blood group selected.' });
      return;
    }

    const appUser = req.appUser!;
    const created = await db.transaction(async (tx) => {
      const [row] = await tx
        .insert(bloodRequests)
        .values({
          requesterUserId: appUser.id,
          bloodGroupId: bg.id,
          unitsRequired: parsed.data.unitsRequired,
          hospitalName: parsed.data.hospitalName,
          hospitalCity: parsed.data.hospitalCity,
          hospitalAddress: parsed.data.hospitalAddress,
          patientReference: parsed.data.patientReference,
          urgency: parsed.data.urgency,
          contactPhone: parsed.data.contactPhone,
          neededByDate: parsed.data.neededByDate,
          notes: parsed.data.notes,
          status: 'searching',
        })
        .returning();

      await tx.insert(bloodRequestStatusHistory).values({
        requestId: row.id,
        previousStatus: null,
        newStatus: 'searching',
        changedByUserId: appUser.id,
        note: 'Blood request submitted and opened for compatible donors.',
      });

      return row;
    });

    // Notify compatible, available, verified donors
    const compatibleDonorGroups = [...getCompatibleDonorGroups(parsed.data.bloodGroupCode)];
    const matchingDonors = await db
      .select({ userId: donorProfiles.userId })
      .from(donorProfiles)
      .innerJoin(bloodGroups, eq(donorProfiles.bloodGroupId, bloodGroups.id))
      .innerJoin(users, eq(donorProfiles.userId, users.id))
      .where(
        and(
          inArray(bloodGroups.code, compatibleDonorGroups),
          eq(donorProfiles.availabilityStatus, 'available'),
          eq(donorProfiles.isVerified, true),
          eq(users.accountStatus, 'active'),
        ),
      );

    await createBulkNotifications(
      matchingDonors.map((d) => d.userId).filter((id) => id !== appUser.id),
      {
        category: 'request',
        title: `${parsed.data.urgency === 'critical' ? 'Critical' : 'New'} ${parsed.data.bloodGroupCode} blood request`,
        message: `${parsed.data.unitsRequired} unit(s) requested at ${parsed.data.hospitalName}, ${parsed.data.hospitalCity}.`,
        linkPath: '/donor/requests',
      },
    );

    await logAudit({
      actorUserId: appUser.id,
      action: 'BLOOD_REQUEST_CREATED',
      entityType: 'blood_request',
      entityId: created.id,
      details: {
        bloodGroup: parsed.data.bloodGroupCode,
        units: parsed.data.unitsRequired,
        urgency: parsed.data.urgency,
      },
    });

    res.status(201).json({ request: created, message: 'Blood request submitted.' });
  } catch (error) {
    handleRouteError(res, 'POST /api/blood-requests', error);
  }
});

router.get('/', requireAuth, async (req: AuthRequest, res) => {
  try {
    const appUser = req.appUser!;
    const statusFilter = typeof req.query.status === 'string' ? req.query.status.trim() : '';

    if (appUser.role === 'seeker') {
      const conditions = [eq(bloodRequests.requesterUserId, appUser.id)];
      if (statusFilter && statusFilter !== 'all') {
        conditions.push(eq(bloodRequests.status, statusFilter));
      }
      const rows = await db
        .select({
          id: bloodRequests.id,
          bloodGroup: bloodGroups.code,
          unitsRequired: bloodRequests.unitsRequired,
          hospitalName: bloodRequests.hospitalName,
          hospitalCity: bloodRequests.hospitalCity,
          hospitalAddress: bloodRequests.hospitalAddress,
          patientReference: bloodRequests.patientReference,
          urgency: bloodRequests.urgency,
          contactPhone: bloodRequests.contactPhone,
          neededByDate: bloodRequests.neededByDate,
          notes: bloodRequests.notes,
          status: bloodRequests.status,
          isSampleData: bloodRequests.isSampleData,
          createdAt: bloodRequests.createdAt,
          responseCount: sql<number>`count(${donorResponses.id}) filter (where ${donorResponses.status} in ('offered', 'accepted_by_seeker'))::int`,
        })
        .from(bloodRequests)
        .innerJoin(bloodGroups, eq(bloodRequests.bloodGroupId, bloodGroups.id))
        .leftJoin(donorResponses, eq(donorResponses.requestId, bloodRequests.id))
        .where(and(...conditions))
        .groupBy(bloodRequests.id, bloodGroups.id)
        .orderBy(desc(bloodRequests.createdAt));

      res.json({ requests: rows });
      return;
    }

    if (appUser.role === 'admin') {
      const conditions = [];
      if (statusFilter && statusFilter !== 'all') {
        conditions.push(eq(bloodRequests.status, statusFilter));
      }
      const query = db
        .select({
          id: bloodRequests.id,
          requesterName: users.fullName,
          requesterEmail: users.email,
          bloodGroup: bloodGroups.code,
          unitsRequired: bloodRequests.unitsRequired,
          hospitalName: bloodRequests.hospitalName,
          hospitalCity: bloodRequests.hospitalCity,
          patientReference: bloodRequests.patientReference,
          urgency: bloodRequests.urgency,
          contactPhone: bloodRequests.contactPhone,
          neededByDate: bloodRequests.neededByDate,
          notes: bloodRequests.notes,
          status: bloodRequests.status,
          isSampleData: bloodRequests.isSampleData,
          createdAt: bloodRequests.createdAt,
          responseCount: sql<number>`count(${donorResponses.id}) filter (where ${donorResponses.status} in ('offered', 'accepted_by_seeker'))::int`,
        })
        .from(bloodRequests)
        .innerJoin(users, eq(bloodRequests.requesterUserId, users.id))
        .innerJoin(bloodGroups, eq(bloodRequests.bloodGroupId, bloodGroups.id))
        .leftJoin(donorResponses, eq(donorResponses.requestId, bloodRequests.id));

      const rows = conditions.length
        ? await query
            .where(and(...conditions))
            .groupBy(bloodRequests.id, users.id, bloodGroups.id)
            .orderBy(desc(bloodRequests.createdAt))
        : await query
            .groupBy(bloodRequests.id, users.id, bloodGroups.id)
            .orderBy(desc(bloodRequests.createdAt));

      res.json({ requests: rows });
      return;
    }

    // Donor sees requests compatible with their blood group
    const [donor] = await db
      .select({ id: donorProfiles.id, bloodGroup: bloodGroups.code })
      .from(donorProfiles)
      .innerJoin(bloodGroups, eq(donorProfiles.bloodGroupId, bloodGroups.id))
      .where(eq(donorProfiles.userId, appUser.id))
      .limit(1);

    if (!donor) {
      res.json({ requests: [] });
      return;
    }

    const compatible = [...getCompatibleRecipientGroups(donor.bloodGroup as BloodGroupCode)];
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
      })
      .from(bloodRequests)
      .innerJoin(bloodGroups, eq(bloodRequests.bloodGroupId, bloodGroups.id))
      .where(
        and(
          inArray(bloodGroups.code, compatible),
          inArray(bloodRequests.status, ['pending', 'searching', 'donor_responded']),
        ),
      )
      .orderBy(desc(bloodRequests.createdAt));

    res.json({ requests: rows });
  } catch (error) {
    handleRouteError(res, 'GET /api/blood-requests', error);
  }
});

router.get('/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid request ID.' });
      return;
    }

    const [requestRow] = await db
      .select({
        id: bloodRequests.id,
        requesterUserId: bloodRequests.requesterUserId,
        requesterName: users.fullName,
        bloodGroup: bloodGroups.code,
        unitsRequired: bloodRequests.unitsRequired,
        hospitalName: bloodRequests.hospitalName,
        hospitalCity: bloodRequests.hospitalCity,
        hospitalAddress: bloodRequests.hospitalAddress,
        patientReference: bloodRequests.patientReference,
        urgency: bloodRequests.urgency,
        contactPhone: bloodRequests.contactPhone,
        neededByDate: bloodRequests.neededByDate,
        notes: bloodRequests.notes,
        status: bloodRequests.status,
        isSampleData: bloodRequests.isSampleData,
        createdAt: bloodRequests.createdAt,
        updatedAt: bloodRequests.updatedAt,
      })
      .from(bloodRequests)
      .innerJoin(users, eq(bloodRequests.requesterUserId, users.id))
      .innerJoin(bloodGroups, eq(bloodRequests.bloodGroupId, bloodGroups.id))
      .where(eq(bloodRequests.id, id))
      .limit(1);

    if (!requestRow) {
      res.status(404).json({ error: 'Blood request not found.' });
      return;
    }

    const appUser = req.appUser!;
    const isOwner = requestRow.requesterUserId === appUser.id;
    const isAdmin = appUser.role === 'admin';

    if (!isOwner && !isAdmin && appUser.role !== 'donor') {
      res.status(403).json({ error: 'You are not authorized to view this request.' });
      return;
    }

    const history = await db
      .select({
        id: bloodRequestStatusHistory.id,
        previousStatus: bloodRequestStatusHistory.previousStatus,
        newStatus: bloodRequestStatusHistory.newStatus,
        note: bloodRequestStatusHistory.note,
        changedByName: users.fullName,
        createdAt: bloodRequestStatusHistory.createdAt,
      })
      .from(bloodRequestStatusHistory)
      .innerJoin(users, eq(bloodRequestStatusHistory.changedByUserId, users.id))
      .where(eq(bloodRequestStatusHistory.requestId, id))
      .orderBy(desc(bloodRequestStatusHistory.createdAt));

    let responses: Array<Record<string, unknown>> = [];
    if (isOwner || isAdmin) {
      const respRows = await db
        .select({
          id: donorResponses.id,
          donorProfileId: donorResponses.donorProfileId,
          donorName: users.fullName,
          donorPhone: users.phone,
          donorEmail: users.email,
          bloodGroup: bloodGroups.code,
          city: donorProfiles.city,
          isVerified: donorProfiles.isVerified,
          status: donorResponses.status,
          message: donorResponses.message,
          respondedAt: donorResponses.respondedAt,
        })
        .from(donorResponses)
        .innerJoin(donorProfiles, eq(donorResponses.donorProfileId, donorProfiles.id))
        .innerJoin(users, eq(donorProfiles.userId, users.id))
        .innerJoin(bloodGroups, eq(donorProfiles.bloodGroupId, bloodGroups.id))
        .where(eq(donorResponses.requestId, id))
        .orderBy(desc(donorResponses.respondedAt));

      responses = respRows.map((r) => {
        // Reveal donor contact info to the seeker only once the seeker explicitly accepted the offer or to admin
        const canSeeContact = isAdmin || r.status === 'accepted_by_seeker';
        return {
          id: r.id,
          donorProfileId: r.donorProfileId,
          displayName: canSeeContact ? r.donorName : toFirstNameMasked(r.donorName),
          ...(canSeeContact ? { phone: r.donorPhone, email: r.donorEmail } : {}),
          bloodGroup: r.bloodGroup,
          city: r.city,
          isVerified: r.isVerified,
          status: r.status,
          message: r.message,
          respondedAt: r.respondedAt,
        };
      });
    }

    res.json({
      request: {
        ...requestRow,
        contactPhone: isOwner || isAdmin ? requestRow.contactPhone : undefined,
      },
      history,
      responses,
    });
  } catch (error) {
    handleRouteError(res, 'GET /api/blood-requests/:id', error);
  }
});

router.patch('/:id/status', requireAuth, requireRole('seeker', 'admin'), async (req: AuthRequest, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid request ID.' });
      return;
    }

    const parsed = statusUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid status update.' });
      return;
    }

    const [existing] = await db
      .select()
      .from(bloodRequests)
      .where(eq(bloodRequests.id, id))
      .limit(1);

    if (!existing) {
      res.status(404).json({ error: 'Blood request not found.' });
      return;
    }

    const appUser = req.appUser!;
    if (appUser.role !== 'admin' && existing.requesterUserId !== appUser.id) {
      res.status(403).json({ error: 'Only the requester or an administrator can update this request.' });
      return;
    }

    if (appUser.role !== 'admin') {
      const allowed = ALLOWED_TRANSITIONS[existing.status] ?? [];
      if (!allowed.includes(parsed.data.status)) {
        res.status(400).json({
          error: `Cannot transition request from "${existing.status}" to "${parsed.data.status}".`,
        });
        return;
      }
    }

    const updated = await db.transaction(async (tx) => {
      const [row] = await tx
        .update(bloodRequests)
        .set({ status: parsed.data.status, updatedAt: new Date() })
        .where(eq(bloodRequests.id, id))
        .returning();

      await tx.insert(bloodRequestStatusHistory).values({
        requestId: id,
        previousStatus: existing.status,
        newStatus: parsed.data.status,
        changedByUserId: appUser.id,
        note: parsed.data.note || `Status updated to ${parsed.data.status.replace(/_/g, ' ')}.`,
      });

      return row;
    });

    if (existing.requesterUserId !== appUser.id) {
      await createNotification({
        userId: existing.requesterUserId,
        category: 'request',
        title: 'Blood request status updated',
        message: `Request #${id} is now ${parsed.data.status.replace(/_/g, ' ')}.`,
        linkPath: '/seeker/requests',
      });
    }

    await logAudit({
      actorUserId: appUser.id,
      action: 'BLOOD_REQUEST_STATUS_UPDATED',
      entityType: 'blood_request',
      entityId: id,
      details: { from: existing.status, to: parsed.data.status },
    });

    res.json({ request: updated });
  } catch (error) {
    handleRouteError(res, 'PATCH /api/blood-requests/:id/status', error);
  }
});

// Donor responds to a compatible blood request. Does NOT auto-fulfill the request.
router.post('/:id/respond', requireAuth, requireRole('donor'), async (req: AuthRequest, res) => {
  try {
    const requestId = parsePositiveInt(req.params.id);
    if (!requestId) {
      res.status(400).json({ error: 'Invalid request ID.' });
      return;
    }

    const parsed = donorRespondSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid response.' });
      return;
    }

    const [donor] = await db
      .select({
        id: donorProfiles.id,
        bloodGroup: bloodGroups.code,
        isVerified: donorProfiles.isVerified,
      })
      .from(donorProfiles)
      .innerJoin(bloodGroups, eq(donorProfiles.bloodGroupId, bloodGroups.id))
      .where(eq(donorProfiles.userId, req.appUser!.id))
      .limit(1);

    if (!donor) {
      res.status(400).json({ error: 'Please complete your donor profile before responding.' });
      return;
    }

    const [requestRow] = await db
      .select({
        id: bloodRequests.id,
        requesterUserId: bloodRequests.requesterUserId,
        bloodGroup: bloodGroups.code,
        status: bloodRequests.status,
      })
      .from(bloodRequests)
      .innerJoin(bloodGroups, eq(bloodRequests.bloodGroupId, bloodGroups.id))
      .where(eq(bloodRequests.id, requestId))
      .limit(1);

    if (!requestRow) {
      res.status(404).json({ error: 'Blood request not found.' });
      return;
    }

    if (!['pending', 'searching', 'donor_responded'].includes(requestRow.status)) {
      res.status(400).json({ error: 'This blood request is no longer accepting donor responses.' });
      return;
    }

    // Validate RBC compatibility on the server
    const compatibleRecipients = getCompatibleRecipientGroups(donor.bloodGroup as BloodGroupCode);
    if (!compatibleRecipients.includes(requestRow.bloodGroup as BloodGroupCode)) {
      res.status(400).json({
        error: `Blood group ${donor.bloodGroup} is not RBC-compatible with recipient group ${requestRow.bloodGroup}.`,
      });
      return;
    }

    const saved = await db.transaction(async (tx) => {
      const [resp] = await tx
        .insert(donorResponses)
        .values({
          requestId,
          donorProfileId: donor.id,
          status: parsed.data.status,
          message: parsed.data.message,
        })
        .onConflictDoUpdate({
          target: [donorResponses.requestId, donorResponses.donorProfileId],
          set: {
            status: parsed.data.status,
            message: parsed.data.message,
            updatedAt: new Date(),
          },
        })
        .returning();

      // Advance request to 'donor_responded' (never 'fulfilled' automatically)
      if (
        parsed.data.status === 'offered' &&
        (requestRow.status === 'pending' || requestRow.status === 'searching')
      ) {
        await tx
          .update(bloodRequests)
          .set({ status: 'donor_responded', updatedAt: new Date() })
          .where(eq(bloodRequests.id, requestId));

        await tx.insert(bloodRequestStatusHistory).values({
          requestId,
          previousStatus: requestRow.status,
          newStatus: 'donor_responded',
          changedByUserId: req.appUser!.id,
          note: 'A compatible donor submitted an offer to donate. Donation confirmation is still required.',
        });
      }

      return resp;
    });

    if (parsed.data.status === 'offered') {
      await createNotification({
        userId: requestRow.requesterUserId,
        category: 'response',
        title: 'A donor responded to your request',
        message: `A compatible ${donor.bloodGroup} donor offered to help with Request #${requestId}. Review and accept to coordinate.`,
        linkPath: '/seeker/requests',
      });
    }

    res.json({
      response: saved,
      message:
        parsed.data.status === 'offered'
          ? 'Your interest has been sent to the requester. This does not confirm a completed donation.'
          : 'Response updated.',
    });
  } catch (error) {
    handleRouteError(res, 'POST /api/blood-requests/:id/respond', error);
  }
});

// Seeker or Admin accepts/rejects a donor's offer
router.patch('/responses/:responseId', requireAuth, requireRole('seeker', 'admin'), async (req: AuthRequest, res) => {
  try {
    const responseId = parsePositiveInt(req.params.responseId);
    if (!responseId) {
      res.status(400).json({ error: 'Invalid response ID.' });
      return;
    }

    const parsed = seekerResponseActionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid action.' });
      return;
    }

    const [row] = await db
      .select({
        id: donorResponses.id,
        requestId: donorResponses.requestId,
        requesterUserId: bloodRequests.requesterUserId,
        donorUserId: donorProfiles.userId,
      })
      .from(donorResponses)
      .innerJoin(bloodRequests, eq(donorResponses.requestId, bloodRequests.id))
      .innerJoin(donorProfiles, eq(donorResponses.donorProfileId, donorProfiles.id))
      .where(eq(donorResponses.id, responseId))
      .limit(1);

    if (!row) {
      res.status(404).json({ error: 'Donor response not found.' });
      return;
    }

    if (req.appUser!.role !== 'admin' && row.requesterUserId !== req.appUser!.id) {
      res.status(403).json({ error: 'You are not authorized to update this response.' });
      return;
    }

    const [updated] = await db
      .update(donorResponses)
      .set({ status: parsed.data.status, updatedAt: new Date() })
      .where(eq(donorResponses.id, responseId))
      .returning();

    await createNotification({
      userId: row.donorUserId,
      category: 'response',
      title:
        parsed.data.status === 'accepted_by_seeker'
          ? 'Your donor offer was accepted'
          : 'Donor offer status updated',
      message:
        parsed.data.status === 'accepted_by_seeker'
          ? `The requester accepted your offer for Request #${row.requestId}. Coordinate next steps with hospital staff.`
          : `Your offer for Request #${row.requestId} was declined by the requester.`,
      linkPath: '/donor/requests',
    });

    res.json({ response: updated });
  } catch (error) {
    handleRouteError(res, 'PATCH /api/blood-requests/responses/:responseId', error);
  }
});

export default router;
