import { Router } from 'express';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import { seekerProfiles, users } from '../../db/schema.ts';
import { requireAuth, requireRole, type AuthRequest } from '../../middleware/auth.ts';
import { handleRouteError } from '../helpers.ts';

const router = Router();

const seekerSchema = z.object({
  organizationName: z.string().trim().max(160).optional().default(''),
  city: z.string().trim().max(100).optional().default(''),
  state: z.string().trim().max(100).optional().default(''),
  emergencyContactName: z.string().trim().max(120).optional().default(''),
  emergencyContactPhone: z.string().trim().max(30).optional().default(''),
  fullName: z.string().trim().min(2).max(120).optional(),
  phone: z.string().trim().max(30).optional(),
});

router.get('/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    const [profile] = await db
      .select()
      .from(seekerProfiles)
      .where(eq(seekerProfiles.userId, req.appUser!.id))
      .limit(1);

    res.json({ profile: profile ?? null });
  } catch (error) {
    handleRouteError(res, 'GET /api/seekers/me', error);
  }
});

router.put('/me', requireAuth, requireRole('seeker', 'admin'), async (req: AuthRequest, res) => {
  try {
    const parsed = seekerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid profile data.' });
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

    const [saved] = await db
      .insert(seekerProfiles)
      .values({
        userId: appUser.id,
        organizationName: parsed.data.organizationName,
        city: parsed.data.city,
        state: parsed.data.state,
        emergencyContactName: parsed.data.emergencyContactName,
        emergencyContactPhone: parsed.data.emergencyContactPhone,
      })
      .onConflictDoUpdate({
        target: seekerProfiles.userId,
        set: {
          organizationName: parsed.data.organizationName,
          city: parsed.data.city,
          state: parsed.data.state,
          emergencyContactName: parsed.data.emergencyContactName,
          emergencyContactPhone: parsed.data.emergencyContactPhone,
          updatedAt: new Date(),
        },
      })
      .returning();

    res.json({ profile: saved, message: 'Profile saved successfully.' });
  } catch (error) {
    handleRouteError(res, 'PUT /api/seekers/me', error);
  }
});

export default router;
