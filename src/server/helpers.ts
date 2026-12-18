import { eq } from 'drizzle-orm';
import type { Response } from 'express';
import { db } from '../db/index.ts';
import { auditLogs, notifications, roles, users } from '../db/schema.ts';

export async function logAudit(params: {
  actorUserId?: number | null;
  action: string;
  entityType: string;
  entityId: string | number;
  details?: Record<string, unknown>;
}): Promise<void> {
  try {
    await db.insert(auditLogs).values({
      actorUserId: params.actorUserId ?? null,
      action: params.action,
      entityType: params.entityType,
      entityId: String(params.entityId),
      details: params.details ?? null,
    });
  } catch (error) {
    console.error('Failed to write audit log:', error);
  }
}

export async function createNotification(params: {
  userId: number;
  category:
    | 'registration'
    | 'verification'
    | 'request'
    | 'response'
    | 'camp'
    | 'announcement'
    | 'account';
  title: string;
  message: string;
  linkPath?: string;
}): Promise<void> {
  try {
    await db.insert(notifications).values({
      userId: params.userId,
      category: params.category,
      title: params.title,
      message: params.message,
      linkPath: params.linkPath ?? '',
      isRead: false,
    });
  } catch (error) {
    console.error('Failed to create notification:', error);
  }
}

export async function createBulkNotifications(
  userIds: number[],
  payload: {
    category:
      | 'registration'
      | 'verification'
      | 'request'
      | 'response'
      | 'camp'
      | 'announcement'
      | 'account';
    title: string;
    message: string;
    linkPath?: string;
  },
): Promise<void> {
  if (userIds.length === 0) return;
  try {
    await db.insert(notifications).values(
      userIds.map((userId) => ({
        userId,
        category: payload.category,
        title: payload.title,
        message: payload.message,
        linkPath: payload.linkPath ?? '',
        isRead: false,
      })),
    );
  } catch (error) {
    console.error('Failed to create bulk notifications:', error);
  }
}

export async function getRoleIdByName(name: 'donor' | 'seeker' | 'admin'): Promise<number> {
  const [role] = await db.select({ id: roles.id }).from(roles).where(eq(roles.name, name)).limit(1);
  if (!role) {
    throw new Error(`Role "${name}" is not configured in the database.`);
  }
  return role.id;
}

export function isConfiguredAdminEmail(email: string): boolean {
  const normalized = email.trim().toLowerCase();
  const envList = (process.env['ADMIN_EMAILS'] ?? '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return envList.includes(normalized);
}

export async function countAdminUsers(): Promise<number> {
  const adminRoleId = await getRoleIdByName('admin');
  const rows = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.roleId, adminRoleId));
  return rows.length;
}

export function parsePositiveInt(raw: string | string[] | undefined): number | null {
  const str = Array.isArray(raw) ? raw[0] : raw;
  if (!str || !/^\d+$/.test(str)) return null;
  const n = Number(str);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

export function handleRouteError(res: Response, context: string, error: unknown): void {
  console.error(`${context}:`, error);
  const pgCode =
    (error as { code?: string; cause?: { code?: string } })?.code ??
    (error as { cause?: { code?: string } })?.cause?.code;
  if (pgCode === '23505') {
    res.status(409).json({ error: 'A duplicate record already exists.' });
    return;
  }
  if (pgCode === '23503') {
    res.status(400).json({ error: 'Referenced record was not found.' });
    return;
  }
  res.status(500).json({ error: 'Unable to complete the request right now. Please try again.' });
}

export function sanitizeCsvCell(value: unknown): string {
  const str = value === null || value === undefined ? '' : String(value);
  const trimmed = str.replace(/\r?\n/g, ' ');
  const neutralized = /^[=+\-@\t\r]/.test(trimmed) ? `'${trimmed}` : trimmed;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

export function toFirstNameMasked(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'Verified Donor';
  if (parts.length === 1) return parts[0];
  return `${parts[0]} ${parts[1][0].toUpperCase()}.`;
}
