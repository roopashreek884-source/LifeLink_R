import { Router } from 'express';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import { announcements, notifications, roles, users } from '../../db/schema.ts';
import { requireAuth, requireRole, type AuthRequest } from '../../middleware/auth.ts';
import {
  createBulkNotifications,
  handleRouteError,
  logAudit,
  parsePositiveInt,
} from '../helpers.ts';

const router = Router();

// --- Notifications ---
router.get('/notifications', requireAuth, async (req: AuthRequest, res) => {
  try {
    const items = await db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, req.appUser!.id))
      .orderBy(desc(notifications.createdAt))
      .limit(100);

    const unreadCount = items.filter((n) => !n.isRead).length;
    res.json({ notifications: items, unreadCount });
  } catch (error) {
    handleRouteError(res, 'GET /api/communications/notifications', error);
  }
});

router.patch('/notifications/:id/read', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid notification ID.' });
      return;
    }

    const [updated] = await db
      .update(notifications)
      .set({ isRead: true })
      .where(and(eq(notifications.id, id), eq(notifications.userId, req.appUser!.id)))
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'Notification not found.' });
      return;
    }

    res.json({ notification: updated });
  } catch (error) {
    handleRouteError(res, 'PATCH /api/communications/notifications/:id/read', error);
  }
});

router.post('/notifications/read-all', requireAuth, async (req: AuthRequest, res) => {
  try {
    await db
      .update(notifications)
      .set({ isRead: true })
      .where(and(eq(notifications.userId, req.appUser!.id), eq(notifications.isRead, false)));

    res.json({ message: 'All notifications marked as read.' });
  } catch (error) {
    handleRouteError(res, 'POST /api/communications/notifications/read-all', error);
  }
});

// --- Announcements ---
const announcementSchema = z.object({
  title: z.string().trim().min(3, 'Title is required.').max(160),
  body: z.string().trim().min(10, 'Announcement content is required.').max(3000),
  audience: z.enum(['all', 'donors', 'seekers', 'admins']).default('all'),
  status: z.enum(['draft', 'published', 'archived']).default('published'),
});

router.get('/announcements', requireAuth, async (req: AuthRequest, res) => {
  try {
    const appUser = req.appUser!;
    if (appUser.role === 'admin') {
      const rows = await db
        .select({
          id: announcements.id,
          title: announcements.title,
          body: announcements.body,
          audience: announcements.audience,
          status: announcements.status,
          publishedAt: announcements.publishedAt,
          isSampleData: announcements.isSampleData,
          createdByName: users.fullName,
          createdAt: announcements.createdAt,
        })
        .from(announcements)
        .innerJoin(users, eq(announcements.createdByUserId, users.id))
        .orderBy(desc(announcements.createdAt));

      res.json({ announcements: rows });
      return;
    }

    const allowedAudiences =
      appUser.role === 'donor' ? ['all', 'donors'] : ['all', 'seekers'];

    const rows = await db
      .select({
        id: announcements.id,
        title: announcements.title,
        body: announcements.body,
        audience: announcements.audience,
        status: announcements.status,
        publishedAt: announcements.publishedAt,
        isSampleData: announcements.isSampleData,
      })
      .from(announcements)
      .where(
        and(
          eq(announcements.status, 'published'),
          inArray(announcements.audience, allowedAudiences),
        ),
      )
      .orderBy(desc(announcements.publishedAt));

    res.json({ announcements: rows });
  } catch (error) {
    handleRouteError(res, 'GET /api/communications/announcements', error);
  }
});

router.post('/announcements', requireAuth, requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const parsed = announcementSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid announcement.' });
      return;
    }

    const [created] = await db
      .insert(announcements)
      .values({
        title: parsed.data.title,
        body: parsed.data.body,
        audience: parsed.data.audience,
        status: parsed.data.status,
        publishedAt: parsed.data.status === 'published' ? new Date() : null,
        createdByUserId: req.appUser!.id,
      })
      .returning();

    if (parsed.data.status === 'published') {
      const targetRoles =
        parsed.data.audience === 'all'
          ? ['donor', 'seeker', 'admin']
          : parsed.data.audience === 'donors'
            ? ['donor']
            : parsed.data.audience === 'seekers'
              ? ['seeker']
              : ['admin'];

      const recipients = await db
        .select({ id: users.id })
        .from(users)
        .innerJoin(roles, eq(users.roleId, roles.id))
        .where(and(inArray(roles.name, targetRoles), eq(users.accountStatus, 'active')));

      await createBulkNotifications(
        recipients.map((r) => r.id).filter((id) => id !== req.appUser!.id),
        {
          category: 'announcement',
          title: parsed.data.title,
          message: parsed.data.body.slice(0, 180),
          linkPath:
            parsed.data.audience === 'donors'
              ? '/donor/announcements'
              : parsed.data.audience === 'seekers'
                ? '/seeker/announcements'
                : '',
        },
      );
    }

    await logAudit({
      actorUserId: req.appUser!.id,
      action: 'ANNOUNCEMENT_CREATED',
      entityType: 'announcement',
      entityId: created.id,
      details: { audience: created.audience, status: created.status },
    });

    res.status(201).json({ announcement: created, message: 'Announcement saved.' });
  } catch (error) {
    handleRouteError(res, 'POST /api/communications/announcements', error);
  }
});

router.put('/announcements/:id', requireAuth, requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid announcement ID.' });
      return;
    }

    const parsed = announcementSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid announcement.' });
      return;
    }

    const [updated] = await db
      .update(announcements)
      .set({
        title: parsed.data.title,
        body: parsed.data.body,
        audience: parsed.data.audience,
        status: parsed.data.status,
        publishedAt:
          parsed.data.status === 'published' ? sql`coalesce(${announcements.publishedAt}, now())` : null,
        updatedAt: new Date(),
      })
      .where(eq(announcements.id, id))
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'Announcement not found.' });
      return;
    }

    res.json({ announcement: updated, message: 'Announcement updated.' });
  } catch (error) {
    handleRouteError(res, 'PUT /api/communications/announcements/:id', error);
  }
});

router.delete('/announcements/:id', requireAuth, requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid announcement ID.' });
      return;
    }

    const [archived] = await db
      .update(announcements)
      .set({ status: 'archived', updatedAt: new Date() })
      .where(eq(announcements.id, id))
      .returning();

    if (!archived) {
      res.status(404).json({ error: 'Announcement not found.' });
      return;
    }

    res.json({ announcement: archived, message: 'Announcement archived.' });
  } catch (error) {
    handleRouteError(res, 'DELETE /api/communications/announcements/:id', error);
  }
});

export default router;
