import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { eq } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db } from '../db/index.ts';
import { roles, users } from '../db/schema.ts';

export type UserRoleName = 'donor' | 'seeker' | 'admin';

export interface AppUserContext {
  id: number;
  uid: string;
  email: string;
  fullName: string;
  phone: string;
  role: UserRoleName;
  roleId: number;
  roleSelected: boolean;
  accountStatus: string;
}

export interface AuthRequest extends Request {
  firebaseUser?: DecodedIdToken;
  appUser?: AppUserContext;
}

export const requireFirebaseToken = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Authentication token is missing.' });
    return;
  }

  try {
    req.firebaseUser = await adminAuth.verifyIdToken(token);
    next();
  } catch (error) {
    console.error('Firebase token verification failed:', error);
    res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
  }
};

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  await requireFirebaseToken(req, res, async () => {
    try {
      const uid = req.firebaseUser?.uid;
      if (!uid) {
        res.status(401).json({ error: 'Invalid authentication context.' });
        return;
      }

      const [found] = await db
        .select({
          id: users.id,
          uid: users.uid,
          email: users.email,
          fullName: users.fullName,
          phone: users.phone,
          roleId: users.roleId,
          roleName: roles.name,
          roleSelected: users.roleSelected,
          accountStatus: users.accountStatus,
        })
        .from(users)
        .innerJoin(roles, eq(users.roleId, roles.id))
        .where(eq(users.uid, uid))
        .limit(1);

      if (!found) {
        res.status(403).json({
          error: 'Account profile not initialized. Complete sign-in first.',
          code: 'ACCOUNT_NOT_SYNCED',
        });
        return;
      }

      if (found.accountStatus === 'suspended') {
        res.status(403).json({
          error: 'This account has been suspended. Please contact an administrator.',
          code: 'ACCOUNT_SUSPENDED',
        });
        return;
      }

      req.appUser = {
        id: found.id,
        uid: found.uid,
        email: found.email,
        fullName: found.fullName,
        phone: found.phone,
        role: found.roleName as UserRoleName,
        roleId: found.roleId,
        roleSelected: found.roleSelected,
        accountStatus: found.accountStatus,
      };
      next();
    } catch (error) {
      console.error('Auth user lookup failed:', error);
      res.status(500).json({ error: 'Unable to verify account right now.' });
    }
  });
};

export const requireRole = (...allowedRoles: UserRoleName[]) => {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.appUser) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!allowedRoles.includes(req.appUser.role)) {
      res.status(403).json({
        error: 'You do not have permission to perform this action.',
      });
      return;
    }
    next();
  };
};
