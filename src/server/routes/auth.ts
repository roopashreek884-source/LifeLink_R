import { Router } from 'express';
import { eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  bloodGroups,
  donorProfiles,
  notifications,
  roles,
  seekerProfiles,
  users,
} from '../../db/schema.ts';
import {
  requireAuth,
  requireFirebaseToken,
  type AuthRequest,
} from '../../middleware/auth.ts';
import {
  countAdminUsers,
  createNotification,
  getRoleIdByName,
  handleRouteError,
  isConfiguredAdminEmail,
  logAudit,
} from '../helpers.ts';

const router = Router();

async function buildUserPayload(userId: number) {
  const [userRow] = await db
    .select({
      id: users.id,
      uid: users.uid,
      email: users.email,
      fullName: users.fullName,
      phone: users.phone,
      role: roles.name,
      roleSelected: users.roleSelected,
      accountStatus: users.accountStatus,
      createdAt: users.createdAt,
    })
    .from(users)
    .innerJoin(roles, eq(users.roleId, roles.id))
    .where(eq(users.id, userId))
    .limit(1);

  if (!userRow) return null;

  const [donorProfile] = await db
    .select({
      id: donorProfiles.id,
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
    })
    .from(donorProfiles)
    .innerJoin(bloodGroups, eq(donorProfiles.bloodGroupId, bloodGroups.id))
    .where(eq(donorProfiles.userId, userId))
    .limit(1);

  const [seekerProfile] = await db
    .select({
      id: seekerProfiles.id,
      organizationName: seekerProfiles.organizationName,
      city: seekerProfiles.city,
      state: seekerProfiles.state,
      emergencyContactName: seekerProfiles.emergencyContactName,
      emergencyContactPhone: seekerProfiles.emergencyContactPhone,
    })
    .from(seekerProfiles)
    .where(eq(seekerProfiles.userId, userId))
    .limit(1);

  const [notifCount] = await db
    .select({ unread: sql<number>`count(*)::int` })
    .from(notifications)
    .where(sql`${notifications.userId} = ${userId} and ${notifications.isRead} = false`);

  return {
    user: userRow,
    donorProfile: donorProfile ?? null,
    seekerProfile: seekerProfile ?? null,
    unreadNotifications: notifCount?.unread ?? 0,
  };
}

// Atomically sync Firebase Auth user to PostgreSQL `users` table
router.post('/sync', requireFirebaseToken, async (req: AuthRequest, res) => {
  try {
    const firebaseUser = req.firebaseUser!;
    const uid = firebaseUser.uid;
    const email = (firebaseUser.email ?? '').trim().toLowerCase();
    if (!email) {
      res.status(400).json({ error: 'A verified email address is required to use LifeLink.' });
      return;
    }

    const displayName = (firebaseUser.name ?? email.split('@')[0] ?? 'LifeLink Member').trim();

    const [existing] = await db
      .select({ id: users.id, roleId: users.roleId, accountStatus: users.accountStatus })
      .from(users)
      .where(eq(users.uid, uid))
      .limit(1);

    if (existing) {
      if (existing.accountStatus === 'suspended') {
        res.status(403).json({
          error: 'This account has been suspended. Please contact an administrator.',
          code: 'ACCOUNT_SUSPENDED',
        });
        return;
      }
      // If ADMIN_EMAILS explicitly includes this email, promote server-side
      if (isConfiguredAdminEmail(email)) {
        const adminRoleId = await getRoleIdByName('admin');
        if (existing.roleId !== adminRoleId) {
          await db
            .update(users)
            .set({ roleId: adminRoleId, roleSelected: true, updatedAt: new Date() })
            .where(eq(users.id, existing.id));
        }
      }
      const payload = await buildUserPayload(existing.id);
      res.json(payload);
      return;
    }

    // New user: assign admin ONLY if email is in server ADMIN_EMAILS or no admin exists yet (first-run bootstrap)
    const adminCount = await countAdminUsers();
    const shouldBeAdmin = isConfiguredAdminEmail(email) || adminCount === 0;
    const assignedRoleName = shouldBeAdmin ? 'admin' : 'donor';
    const assignedRoleId = await getRoleIdByName(assignedRoleName);

    const [created] = await db
      .insert(users)
      .values({
        uid,
        email,
        fullName: displayName,
        roleId: assignedRoleId,
        roleSelected: shouldBeAdmin,
        accountStatus: 'active',
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: { email, updatedAt: new Date() },
      })
      .returning({ id: users.id });

    await createNotification({
      userId: created.id,
      category: 'registration',
      title: 'Welcome to LifeLink',
      message: shouldBeAdmin
        ? 'Your administrator account is active. Review platform settings and verification queues.'
        : 'Your account has been created. Choose your role and complete your profile to get started.',
      linkPath: shouldBeAdmin ? '/admin' : '/onboarding',
    });

    await logAudit({
      actorUserId: created.id,
      action: shouldBeAdmin ? 'USER_REGISTERED_ADMIN' : 'USER_REGISTERED',
      entityType: 'user',
      entityId: created.id,
      details: { email, role: assignedRoleName },
    });

    const payload = await buildUserPayload(created.id);
    res.status(201).json(payload);
  } catch (error) {
    handleRouteError(res, 'POST /api/auth/sync', error);
  }
});

router.get('/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    const payload = await buildUserPayload(req.appUser!.id);
    res.json(payload);
  } catch (error) {
    handleRouteError(res, 'GET /api/auth/me', error);
  }
});

// Client can only pick 'donor' or 'seeker' — never 'admin'
const selectRoleSchema = z.object({
  role: z.enum(['donor', 'seeker']),
  fullName: z.string().trim().min(2).max(120).optional(),
  phone: z.string().trim().max(30).optional(),
});

router.post('/select-role', requireAuth, async (req: AuthRequest, res) => {
  try {
    const parsed = selectRoleSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid role selection.' });
      return;
    }

    const appUser = req.appUser!;
    if (appUser.role === 'admin') {
      res.status(403).json({ error: 'Administrator accounts cannot change role via onboarding.' });
      return;
    }

    const roleId = await getRoleIdByName(parsed.data.role);

    await db
      .update(users)
      .set({
        roleId,
        roleSelected: true,
        fullName: parsed.data.fullName ?? appUser.fullName,
        phone: parsed.data.phone ?? appUser.phone,
        updatedAt: new Date(),
      })
      .where(eq(users.id, appUser.id));

    if (parsed.data.role === 'seeker') {
      await db
        .insert(seekerProfiles)
        .values({ userId: appUser.id })
        .onConflictDoNothing({ target: seekerProfiles.userId });
    }

    await logAudit({
      actorUserId: appUser.id,
      action: 'USER_ROLE_SELECTED',
      entityType: 'user',
      entityId: appUser.id,
      details: { role: parsed.data.role },
    });

    const payload = await buildUserPayload(appUser.id);
    res.json(payload);
  } catch (error) {
    handleRouteError(res, 'POST /api/auth/select-role', error);
  }
});

const updateAccountSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name is required.').max(120),
  phone: z.string().trim().max(30).default(''),
});

router.put('/profile', requireAuth, async (req: AuthRequest, res) => {
  try {
    const parsed = updateAccountSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid profile data.' });
      return;
    }

    await db
      .update(users)
      .set({
        fullName: parsed.data.fullName,
        phone: parsed.data.phone,
        updatedAt: new Date(),
      })
      .where(eq(users.id, req.appUser!.id));

    const payload = await buildUserPayload(req.appUser!.id);
    res.json(payload);
  } catch (error) {
    handleRouteError(res, 'PUT /api/auth/profile', error);
  }
});

export default router;
