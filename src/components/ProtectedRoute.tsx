import { Navigate } from 'react-router-dom';
import type { ReactNode } from 'react';
import { useAuth } from '../context/AuthContext.tsx';
import type { UserRole } from '../types/lifelink.ts';

interface ProtectedRouteProps {
  allowedRoles?: UserRole[];
  requireRoleSelected?: boolean;
  children: ReactNode;
}

export function ProtectedRoute({
  allowedRoles,
  requireRoleSelected = true,
  children,
}: ProtectedRouteProps) {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8F9FA]">
        <div className="text-sm text-[#5B6470]">Loading your workspace...</div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (requireRoleSelected && !user.roleSelected && user.role !== 'admin') {
    return <Navigate to="/onboarding" replace />;
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    const home =
      user.role === 'admin' ? '/admin' : user.role === 'seeker' ? '/seeker' : '/donor';
    return <Navigate to={home} replace />;
  }

  return <>{children}</>;
}
