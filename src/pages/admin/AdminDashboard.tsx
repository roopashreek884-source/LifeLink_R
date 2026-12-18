import { useCallback, useEffect, useState } from 'react';
import { Route, Routes } from 'react-router-dom';
import {
  Activity,
  BarChart3,
  Bell,
  CalendarDays,
  ClipboardList,
  Droplets,
  Mail,
  Megaphone,
  Package,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { DashboardLayout, type SidebarItem } from '../../components/DashboardLayout.tsx';
import { NotificationsView } from '../../components/NotificationsView.tsx';
import { AdminAnalyticsView } from './AdminAnalyticsView.tsx';
import { AdminInventoryView } from './AdminInventoryView.tsx';
import { AdminAnnouncementsView, AdminCampsView } from './AdminCampsAndComms.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { useToast } from '../../context/ToastContext.tsx';
import { api } from '../../services/api.ts';
import {
  extractApiError,
  formatLabel,
  formatShortDate,
  type BloodRequestItem,
  type DonationItem,
} from '../../types/lifelink.ts';

function AdminDonorsView() {
  const toast = useToast();
  const [donors, setDonors] = useState<
    Array<{
      id: number;
      fullName: string;
      email: string;
      phone: string;
      bloodGroup: string;
      city: string;
      availabilityStatus: string;
      isVerified: boolean;
      visibilityConsent: boolean;
      lastDonationDate: string | null;
      isSampleData: boolean;
    }>
  >([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get('/admin/donors');
      setDonors(data.donors ?? []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const toggleVerify = async (id: number, nextVerified: boolean) => {
    try {
      await api.patch(`/admin/donors/${id}/verify`, { isVerified: nextVerified });
      toast.success(nextVerified ? 'Donor verified.' : 'Donor verification removed.');
      await load();
    } catch (err) {
      toast.error(extractApiError(err));
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[#1A1D21]">Donor Verification &amp; Management</h1>
        <p className="text-sm text-[#5B6470] mt-1">
          Verify donor identity and blood group records. Only verified donors with visibility consent appear publicly.
        </p>
      </div>
      <div className="bg-white border border-neutral-200 rounded-xl overflow-x-auto">
        <table className="w-full text-left border-collapse min-w-[760px]">
          <thead>
            <tr className="border-b border-neutral-200 bg-[#F8F9FA] text-xs font-medium text-[#5B6470]">
              <th className="py-3 px-4">Donor</th>
              <th className="py-3 px-4">Group</th>
              <th className="py-3 px-4">City</th>
              <th className="py-3 px-4">Consent</th>
              <th className="py-3 px-4">Availability</th>
              <th className="py-3 px-4">Status</th>
              <th className="py-3 px-4 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-200 text-sm">
            {loading && <tr><td colSpan={7} className="py-8 text-center text-[#5B6470]">Loading donors...</td></tr>}
            {!loading && donors.length === 0 && <tr><td colSpan={7} className="py-8 text-center text-[#5B6470]">No donor profiles submitted yet.</td></tr>}
            {!loading && donors.map((d) => (
              <tr key={d.id}>
                <td className="py-3.5 px-4">
                  <div className="font-medium text-[#1A1D21]">
                    {d.fullName}
                    {d.isSampleData && <span className="ml-2 text-xs font-normal text-amber-700">Sample</span>}
                  </div>
                  <div className="text-xs text-[#5B6470]">{d.email}</div>
                </td>
                <td className="py-3.5 px-4 font-mono font-semibold text-[#9B1C1C]">{d.bloodGroup}</td>
                <td className="py-3.5 px-4 text-[#5B6470]">{d.city}</td>
                <td className="py-3.5 px-4">{d.visibilityConsent ? 'Yes' : 'Private'}</td>
                <td className="py-3.5 px-4">{formatLabel(d.availabilityStatus)}</td>
                <td className="py-3.5 px-4 font-medium">
                  <span className={d.isVerified ? 'text-emerald-700' : 'text-amber-700'}>
                    {d.isVerified ? 'Verified' : 'Pending'}
                  </span>
                </td>
                <td className="py-3.5 px-4 text-right">
                  <button
                    type="button"
                    onClick={() => toggleVerify(d.id, !d.isVerified)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg ${
                      d.isVerified
                        ? 'text-[#5B6470] border border-neutral-200 hover:bg-neutral-50'
                        : 'text-white bg-[#9B1C1C] hover:bg-[#7F1D1D]'
                    }`}
                  >
                    {d.isVerified ? 'Revoke' : 'Verify'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function AdminRequestsView() {
  const toast = useToast();
  const [requests, setRequests] = useState<BloodRequestItem[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get('/blood-requests');
      setRequests(data.requests ?? []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const updateStatus = async (id: number, status: string) => {
    try {
      await api.patch(`/blood-requests/${id}/status`, { status });
      toast.success(`Request #${id} updated to ${formatLabel(status)}.`);
      await load();
    } catch (err) {
      toast.error(extractApiError(err));
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[#1A1D21]">Blood Requests</h1>
        <p className="text-sm text-[#5B6470] mt-1">Oversee all hospital and patient blood requests across the platform.</p>
      </div>
      <div className="bg-white border border-neutral-200 rounded-xl overflow-x-auto">
        <table className="w-full text-left border-collapse min-w-[760px]">
          <thead>
            <tr className="border-b border-neutral-200 bg-[#F8F9FA] text-xs font-medium text-[#5B6470]">
              <th className="py-3 px-4">ID</th>
              <th className="py-3 px-4">Group / Units</th>
              <th className="py-3 px-4">Hospital</th>
              <th className="py-3 px-4">Urgency</th>
              <th className="py-3 px-4">Needed By</th>
              <th className="py-3 px-4">Offers</th>
              <th className="py-3 px-4">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-200 text-sm">
            {loading && <tr><td colSpan={7} className="py-8 text-center text-[#5B6470]">Loading requests...</td></tr>}
            {!loading && requests.length === 0 && <tr><td colSpan={7} className="py-8 text-center text-[#5B6470]">No blood requests submitted yet.</td></tr>}
            {!loading && requests.map((r) => (
              <tr key={r.id}>
                <td className="py-3.5 px-4 font-mono text-[#5B6470]">
                  #{r.id}
                  {r.isSampleData && <span className="ml-1.5 text-[11px] font-sans text-amber-700">Sample</span>}
                </td>
                <td className="py-3.5 px-4 font-mono font-semibold text-[#9B1C1C]">{r.bloodGroup} · {r.unitsRequired}u</td>
                <td className="py-3.5 px-4">{r.hospitalName}, {r.hospitalCity}</td>
                <td className="py-3.5 px-4">{formatLabel(r.urgency)}</td>
                <td className="py-3.5 px-4 tabular-nums">{formatShortDate(r.neededByDate)}</td>
                <td className="py-3.5 px-4 font-mono tabular-nums">{r.responseCount ?? 0}</td>
                <td className="py-3.5 px-4">
                  <select
                    value={r.status}
                    onChange={(e) => updateStatus(r.id, e.target.value)}
                    className="h-8 px-2 text-xs border border-neutral-200 rounded-lg bg-white"
                  >
                    <option value="pending">Pending</option>
                    <option value="searching">Searching</option>
                    <option value="donor_responded">Donor Responded</option>
                    <option value="fulfilled">Fulfilled</option>
                    <option value="cancelled">Cancelled</option>
                    <option value="expired">Expired</option>
                  </select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function AdminDonationsView() {
  const toast = useToast();
  const [donations, setDonations] = useState<DonationItem[]>([]);
  const [donors, setDonors] = useState<Array<{ id: number; fullName: string; bloodGroup: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState({
    donorProfileId: '',
    unitsDonated: 1,
    donationDate: new Date().toISOString().slice(0, 10),
    location: '',
    notes: '',
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [donRes, donorRes] = await Promise.all([api.get('/donations'), api.get('/admin/donors')]);
      setDonations(donRes.data.donations ?? []);
      setDonors(donorRes.data.donors ?? []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const recordDonation = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/donations', {
        ...form,
        donorProfileId: Number(form.donorProfileId),
      });
      toast.success('Donation logged as pending verification.');
      setForm({ ...form, location: '', notes: '' });
      await load();
    } catch (err) {
      toast.error(extractApiError(err));
    }
  };

  const verify = async (id: number, decision: 'verified' | 'rejected') => {
    try {
      await api.patch(`/donations/${id}/verify`, { verificationStatus: decision });
      toast.success(`Donation marked ${decision}.`);
      await load();
    } catch (err) {
      toast.error(extractApiError(err));
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[#1A1D21]">Donation Records</h1>
        <p className="text-sm text-[#5B6470] mt-1">
          Log completed donations and verify them. Duplicate donor/date/location entries are blocked automatically.
        </p>
      </div>

      <form onSubmit={recordDonation} className="bg-white border border-neutral-200 rounded-xl p-6 grid grid-cols-1 sm:grid-cols-6 gap-3 items-end">
        <div className="sm:col-span-2">
          <label className="block text-xs font-medium text-[#5B6470] mb-1">Donor</label>
          <select required value={form.donorProfileId} onChange={(e) => setForm({ ...form, donorProfileId: e.target.value })} className="w-full h-10 px-3 text-sm border border-neutral-200 rounded-lg bg-white">
            <option value="">Select donor...</option>
            {donors.map((d) => (
              <option key={d.id} value={d.id}>{d.fullName} ({d.bloodGroup})</option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium text-[#5B6470] mb-1">Units</label>
          <input
            type="number"
            min={1}
            max={4}
            required
            value={form.unitsDonated}
            onChange={(e) => setForm({ ...form, unitsDonated: Number(e.target.value) })}
            className="w-full h-10 px-3 text-sm border border-neutral-200 rounded-lg tabular-nums"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-[#5B6470] mb-1">Date</label>
          <input type="date" required value={form.donationDate} onChange={(e) => setForm({ ...form, donationDate: e.target.value })} className="w-full h-10 px-3 text-sm border border-neutral-200 rounded-lg" />
        </div>
        <div>
          <label className="block text-xs font-medium text-[#5B6470] mb-1">Location</label>
          <input required placeholder="Blood Bank / Camp" value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} className="w-full h-10 px-3 text-sm border border-neutral-200 rounded-lg" />
        </div>
        <button type="submit" className="h-10 px-4 text-sm font-semibold text-white bg-[#9B1C1C] hover:bg-[#7F1D1D] rounded-lg whitespace-nowrap">
          Log donation
        </button>
      </form>

      <div className="bg-white border border-neutral-200 rounded-xl overflow-x-auto">
        <table className="w-full text-left border-collapse min-w-[700px]">
          <thead>
            <tr className="border-b border-neutral-200 bg-[#F8F9FA] text-xs font-medium text-[#5B6470]">
              <th className="py-3 px-4">Donor</th>
              <th className="py-3 px-4">Group</th>
              <th className="py-3 px-4">Units</th>
              <th className="py-3 px-4">Date</th>
              <th className="py-3 px-4">Location</th>
              <th className="py-3 px-4">Status</th>
              <th className="py-3 px-4 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-200 text-sm">
            {loading && <tr><td colSpan={7} className="py-8 text-center text-[#5B6470]">Loading donations...</td></tr>}
            {!loading && donations.length === 0 && <tr><td colSpan={7} className="py-8 text-center text-[#5B6470]">No donation records yet.</td></tr>}
            {!loading && donations.map((d) => (
              <tr key={d.id}>
                <td className="py-3.5 px-4 font-medium text-[#1A1D21]">
                  {d.donorName}
                  {d.isSampleData && <span className="ml-2 text-xs font-normal text-amber-700">Sample</span>}
                </td>
                <td className="py-3.5 px-4 font-mono font-semibold text-[#9B1C1C]">{d.bloodGroup}</td>
                <td className="py-3.5 px-4 font-mono tabular-nums">{d.unitsDonated}</td>
                <td className="py-3.5 px-4 tabular-nums">{formatShortDate(d.donationDate)}</td>
                <td className="py-3.5 px-4 text-[#5B6470]">{d.location}</td>
                <td className="py-3.5 px-4 font-medium">{formatLabel(d.verificationStatus)}</td>
                <td className="py-3.5 px-4 text-right space-x-2 whitespace-nowrap">
                  {d.verificationStatus === 'pending' && (
                    <>
                      <button type="button" onClick={() => verify(d.id, 'verified')} className="text-xs font-semibold text-emerald-700 hover:underline">Verify</button>
                      <button type="button" onClick={() => verify(d.id, 'rejected')} className="text-xs font-medium text-[#9B1C1C] hover:underline">Reject</button>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function AdminUsersView() {
  const toast = useToast();
  const [users, setUsers] = useState<Array<{ id: number; fullName: string; email: string; role: string; accountStatus: string; isSampleData: boolean; createdAt: string }>>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get('/admin/users');
      setUsers(data.users ?? []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const toggleStatus = async (id: number, current: string) => {
    const next = current === 'active' ? 'suspended' : 'active';
    try {
      await api.patch(`/admin/users/${id}/status`, { accountStatus: next });
      toast.success(`User account set to ${next}.`);
      await load();
    } catch (err) {
      toast.error(extractApiError(err));
    }
  };

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold tracking-tight text-[#1A1D21]">Users &amp; Access</h1>
      <div className="bg-white border border-neutral-200 rounded-xl overflow-x-auto">
        <table className="w-full text-left border-collapse min-w-[660px]">
          <thead>
            <tr className="border-b border-neutral-200 bg-[#F8F9FA] text-xs font-medium text-[#5B6470]">
              <th className="py-3 px-4">User</th>
              <th className="py-3 px-4">Role</th>
              <th className="py-3 px-4">Status</th>
              <th className="py-3 px-4">Joined</th>
              <th className="py-3 px-4 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-200 text-sm">
            {loading && <tr><td colSpan={5} className="py-8 text-center text-[#5B6470]">Loading users...</td></tr>}
            {!loading && users.map((u) => (
              <tr key={u.id}>
                <td className="py-3.5 px-4">
                  <div className="font-medium text-[#1A1D21]">
                    {u.fullName}
                    {u.isSampleData && <span className="ml-2 text-xs font-normal text-amber-700">Sample</span>}
                  </div>
                  <div className="text-xs text-[#5B6470]">{u.email}</div>
                </td>
                <td className="py-3.5 px-4">{formatLabel(u.role)}</td>
                <td className="py-3.5 px-4 font-medium">{formatLabel(u.accountStatus)}</td>
                <td className="py-3.5 px-4 tabular-nums text-[#5B6470]">{formatShortDate(u.createdAt)}</td>
                <td className="py-3.5 px-4 text-right">
                  {u.role !== 'admin' && (
                    <button
                      type="button"
                      onClick={() => toggleStatus(u.id, u.accountStatus)}
                      className="text-xs font-semibold text-[#9B1C1C] hover:underline"
                    >
                      {u.accountStatus === 'active' ? 'Suspend' : 'Reactivate'}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function AdminAuditLogsView() {
  const [logs, setLogs] = useState<Array<{ id: number; action: string; entityType: string; entityId: string; actorName: string | null; createdAt: string; details: Record<string, unknown> | null }>>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const { data } = await api.get('/admin/audit-logs');
        setLogs(data.logs ?? []);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[#1A1D21]">Audit Logs</h1>
        <p className="text-sm text-[#5B6470] mt-1">Immutable record of administrative actions, verifications, and inventory updates.</p>
      </div>
      <div className="bg-white border border-neutral-200 rounded-xl overflow-x-auto">
        <table className="w-full text-left border-collapse min-w-[660px]">
          <thead>
            <tr className="border-b border-neutral-200 bg-[#F8F9FA] text-xs font-medium text-[#5B6470]">
              <th className="py-3 px-4">Date</th>
              <th className="py-3 px-4">Actor</th>
              <th className="py-3 px-4">Action</th>
              <th className="py-3 px-4">Entity</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-200 text-sm">
            {loading && <tr><td colSpan={4} className="py-8 text-center text-[#5B6470]">Loading logs...</td></tr>}
            {!loading && logs.map((l) => (
              <tr key={l.id}>
                <td className="py-3 px-4 tabular-nums text-[#5B6470]">{formatShortDate(l.createdAt)}</td>
                <td className="py-3 px-4">{l.actorName ?? 'System'}</td>
                <td className="py-3 px-4 font-mono text-xs">{l.action}</td>
                <td className="py-3 px-4 text-[#5B6470]">{l.entityType} #{l.entityId}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function AdminInquiriesView() {
  const toast = useToast();
  const [messages, setMessages] = useState<Array<{ id: number; name: string; email: string; subject: string; message: string; status: string; createdAt: string }>>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get('/admin/contact-messages');
      setMessages(data.messages ?? []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const markResolved = async (id: number) => {
    try {
      await api.patch(`/admin/contact-messages/${id}`, { status: 'resolved' });
      toast.success('Inquiry marked resolved.');
      await load();
    } catch (err) {
      toast.error(extractApiError(err));
    }
  };

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold tracking-tight text-[#1A1D21]">Contact Inquiries</h1>
      {loading && <div className="bg-white border border-neutral-200 rounded-xl p-6 text-sm text-[#5B6470]">Loading inquiries...</div>}
      {!loading && messages.length === 0 && <div className="bg-white border border-neutral-200 rounded-xl p-8 text-sm text-[#5B6470]">No public inquiries received yet.</div>}
      <div className="space-y-3">
        {!loading && messages.map((m) => (
          <div key={m.id} className="bg-white border border-neutral-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
            <div>
              <div className="text-xs text-[#5B6470]">
                {m.name} · {m.email} · {formatShortDate(m.createdAt)} · {formatLabel(m.status)}
              </div>
              <h2 className="mt-1 text-sm font-semibold text-[#1A1D21]">{m.subject}</h2>
              <p className="mt-1 text-sm text-[#5B6470]">{m.message}</p>
            </div>
            {m.status !== 'resolved' && (
              <button type="button" onClick={() => markResolved(m.id)} className="text-xs font-semibold text-emerald-700 hover:underline self-start whitespace-nowrap">
                Mark resolved
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

export function AdminDashboard() {
  const { unreadNotifications } = useAuth();
  const navItems: SidebarItem[] = [
    { to: '/admin', label: 'Analytics & Reports', icon: BarChart3, end: true },
    { to: '/admin/donors', label: 'Donors', icon: ShieldCheck },
    { to: '/admin/requests', label: 'Blood Requests', icon: ClipboardList },
    { to: '/admin/donations', label: 'Donations', icon: Droplets },
    { to: '/admin/inventory', label: 'Blood Inventory', icon: Package },
    { to: '/admin/camps', label: 'Donation Camps', icon: CalendarDays },
    { to: '/admin/announcements', label: 'Announcements', icon: Megaphone },
    { to: '/admin/users', label: 'Users', icon: Users },
    { to: '/admin/inquiries', label: 'Inquiries', icon: Mail },
    { to: '/admin/audit-logs', label: 'Audit Logs', icon: Activity },
    { to: '/admin/notifications', label: 'Notifications', icon: Bell, badgeCount: unreadNotifications },
  ];

  return (
    <Routes>
      <Route index element={<DashboardLayout portalTitle="Admin Console" breadcrumb="Analytics & Reports" navItems={navItems}><AdminAnalyticsView /></DashboardLayout>} />
      <Route path="donors" element={<DashboardLayout portalTitle="Admin Console" breadcrumb="Donors" navItems={navItems}><AdminDonorsView /></DashboardLayout>} />
      <Route path="requests" element={<DashboardLayout portalTitle="Admin Console" breadcrumb="Blood Requests" navItems={navItems}><AdminRequestsView /></DashboardLayout>} />
      <Route path="donations" element={<DashboardLayout portalTitle="Admin Console" breadcrumb="Donations" navItems={navItems}><AdminDonationsView /></DashboardLayout>} />
      <Route path="inventory" element={<DashboardLayout portalTitle="Admin Console" breadcrumb="Blood Inventory" navItems={navItems}><AdminInventoryView /></DashboardLayout>} />
      <Route path="camps" element={<DashboardLayout portalTitle="Admin Console" breadcrumb="Donation Camps" navItems={navItems}><AdminCampsView /></DashboardLayout>} />
      <Route path="announcements" element={<DashboardLayout portalTitle="Admin Console" breadcrumb="Announcements" navItems={navItems}><AdminAnnouncementsView /></DashboardLayout>} />
      <Route path="users" element={<DashboardLayout portalTitle="Admin Console" breadcrumb="Users" navItems={navItems}><AdminUsersView /></DashboardLayout>} />
      <Route path="inquiries" element={<DashboardLayout portalTitle="Admin Console" breadcrumb="Inquiries" navItems={navItems}><AdminInquiriesView /></DashboardLayout>} />
      <Route path="audit-logs" element={<DashboardLayout portalTitle="Admin Console" breadcrumb="Audit Logs" navItems={navItems}><AdminAuditLogsView /></DashboardLayout>} />
      <Route path="notifications" element={<DashboardLayout portalTitle="Admin Console" breadcrumb="Notifications" navItems={navItems}><NotificationsView /></DashboardLayout>} />
    </Routes>
  );
}
