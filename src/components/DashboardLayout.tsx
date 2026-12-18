import { useState, type ReactNode } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { Bell, LogOut, Menu, X, type LucideIcon } from 'lucide-react';
import { BrandLogo } from './BrandLogo.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { formatLabel } from '../types/lifelink.ts';

export interface SidebarItem {
  to: string;
  label: string;
  icon: LucideIcon;
  end?: boolean;
  badgeCount?: number;
}

interface DashboardLayoutProps {
  portalTitle: string;
  breadcrumb: string;
  navItems: SidebarItem[];
  headerAction?: ReactNode;
  children: ReactNode;
}

export function DashboardLayout({
  portalTitle,
  breadcrumb,
  navItems,
  headerAction,
  children,
}: DashboardLayoutProps) {
  const { user, unreadNotifications, signOutUser } = useAuth();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);

  const notificationsPath =
    user?.role === 'admin'
      ? '/admin/notifications'
      : user?.role === 'seeker'
        ? '/seeker/notifications'
        : '/donor/notifications';

  const handleSignOut = async () => {
    await signOutUser();
    navigate('/');
  };

  const renderNav = (onClickItem?: () => void) => (
    <nav className="flex flex-col gap-1 px-3 py-4" aria-label="Dashboard navigation">
      {navItems.map((item) => {
        const Icon = item.icon;
        return (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            onClick={onClickItem}
            className={({ isActive }) =>
              `flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                isActive
                  ? 'bg-[#FDF2F2] text-[#9B1C1C]'
                  : 'text-[#5B6470] hover:bg-neutral-100 hover:text-[#1A1D21]'
              }`
            }
          >
            <span className="flex items-center gap-3 min-w-0">
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate">{item.label}</span>
            </span>
            {item.badgeCount && item.badgeCount > 0 ? (
              <span className="font-mono text-xs tabular-nums text-[#9B1C1C] font-semibold">
                {item.badgeCount}
              </span>
            ) : null}
          </NavLink>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-screen bg-[#F8F9FA] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 bg-white border-r border-neutral-200 sticky top-0 h-screen">
        <div className="h-16 px-5 flex items-center border-b border-neutral-200">
          <Link to="/" aria-label="LifeLink home">
            <BrandLogo />
          </Link>
        </div>
        <div className="px-5 pt-4 pb-1 text-xs font-medium text-[#5B6470]">
          {portalTitle}
        </div>
        <div className="flex-1 overflow-y-auto">{renderNav()}</div>
        <div className="border-t border-neutral-200 p-4">
          <div className="text-sm font-semibold text-[#1A1D21] truncate">
            {user?.fullName || 'LifeLink User'}
          </div>
          <div className="text-xs text-[#5B6470] truncate mt-0.5">
            {user ? formatLabel(user.role) : ''} · {user?.email}
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            className="mt-3 w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-[#5B6470] border border-neutral-200 rounded-lg hover:bg-neutral-50 hover:text-[#1A1D21] transition-colors whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign out
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/40" onClick={() => setMobileOpen(false)} />
          <aside className="relative w-72 max-w-[85vw] bg-white h-full flex flex-col border-r border-neutral-200 z-10">
            <div className="h-16 px-5 flex items-center justify-between border-b border-neutral-200">
              <Link to="/" onClick={() => setMobileOpen(false)}>
                <BrandLogo />
              </Link>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="p-2 text-[#5B6470] hover:text-[#1A1D21]"
                aria-label="Close menu"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="px-5 pt-4 pb-1 text-xs font-medium text-[#5B6470]">
              {portalTitle}
            </div>
            <div className="flex-1 overflow-y-auto">
              {renderNav(() => setMobileOpen(false))}
            </div>
            <div className="border-t border-neutral-200 p-4">
              <button
                type="button"
                onClick={handleSignOut}
                className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-[#5B6470] border border-neutral-200 rounded-lg hover:bg-neutral-50"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign out
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-16 bg-white border-b border-neutral-200 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 -ml-2 text-[#5B6470] hover:text-[#1A1D21]"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm text-[#5B6470] min-w-0">
              <span className="hidden sm:inline whitespace-nowrap">{portalTitle}</span>
              <span className="hidden sm:inline" aria-hidden="true">/</span>
              <span className="font-semibold text-[#1A1D21] truncate">{breadcrumb}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {headerAction}
            <Link
              to={notificationsPath}
              className="relative inline-flex items-center justify-center w-10 h-10 rounded-lg text-[#5B6470] hover:bg-neutral-100 hover:text-[#1A1D21] transition-colors"
              aria-label="Notifications"
            >
              <Bell className="w-4 h-4" />
              {unreadNotifications > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#9B1C1C] text-white text-[11px] font-mono tabular-nums flex items-center justify-center">
                  {unreadNotifications > 9 ? '9+' : unreadNotifications}
                </span>
              )}
            </Link>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1280px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
