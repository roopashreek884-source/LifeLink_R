import { useCallback, useEffect, useState } from 'react';
import { Route, Routes, Link } from 'react-router-dom';
import {
  Bell,
  ClipboardList,
  LayoutDashboard,
  Megaphone,
  PlusCircle,
  Search,
  UserCircle2,
} from 'lucide-react';
import { DashboardLayout, type SidebarItem } from '../../components/DashboardLayout.tsx';
import { DonorSearchPanel } from '../../components/DonorSearchPanel.tsx';
import { NotificationsView } from '../../components/NotificationsView.tsx';
import { AnnouncementsView } from '../../components/AnnouncementsView.tsx';
import { ConfirmDialog } from '../../components/ConfirmDialog.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { useToast } from '../../context/ToastContext.tsx';
import { api } from '../../services/api.ts';
import { BLOOD_GROUPS } from '../../shared/bloodCompatibility.ts';
import {
  extractApiError,
  formatLabel,
  formatShortDate,
  type BloodRequestItem,
  type InventorySummaryItem,
} from '../../types/lifelink.ts';

function SeekerOverview() {
  const [requests, setRequests] = useState<BloodRequestItem[]>([]);
  const [inventory, setInventory] = useState<InventorySummaryItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [reqRes, invRes] = await Promise.all([
          api.get('/blood-requests'),
          api.get('/inventory'),
        ]);
        if (!active) return;
        setRequests(reqRes.data.requests ?? []);
        setInventory(invRes.data.summary ?? []);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const activeCount = requests.filter((r) =>
    ['pending', 'searching', 'donor_responded'].includes(r.status),
  ).length;
  const fulfilledCount = requests.filter((r) => r.status === 'fulfilled').length;
  const totalResponses = requests.reduce((sum, r) => sum + (r.responseCount ?? 0), 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#1A1D21]">Seeker Dashboard</h1>
          <p className="text-sm text-[#5B6470] mt-1">
            Search verified compatible donors, submit hospital blood requests, and review donor responses.
          </p>
        </div>
        <Link
          to="/seeker/new-request"
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#9B1C1C] hover:bg-[#7F1D1D] rounded-lg whitespace-nowrap"
        >
          <PlusCircle className="w-4 h-4" />
          New Blood Request
        </Link>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-neutral-200 rounded-xl p-5">
          <div className="text-xs text-[#5B6470]">Active Requests</div>
          <div className="mt-2 font-mono text-2xl font-semibold tabular-nums">
            {loading ? '—' : activeCount}
          </div>
        </div>
        <div className="bg-white border border-neutral-200 rounded-xl p-5">
          <div className="text-xs text-[#5B6470]">Donor Offers Received</div>
          <div className="mt-2 font-mono text-2xl font-semibold text-[#9B1C1C] tabular-nums">
            {loading ? '—' : totalResponses}
          </div>
        </div>
        <div className="bg-white border border-neutral-200 rounded-xl p-5">
          <div className="text-xs text-[#5B6470]">Fulfilled Requests</div>
          <div className="mt-2 font-mono text-2xl font-semibold text-emerald-700 tabular-nums">
            {loading ? '—' : fulfilledCount}
          </div>
        </div>
      </div>

      <div className="bg-white border border-neutral-200 rounded-xl p-6">
        <h2 className="text-base font-semibold text-[#1A1D21]">Blood Bank Stock Availability</h2>
        <p className="text-xs text-[#5B6470] mt-1">
          Non-expired verified units currently recorded in inventory.
        </p>
        <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3">
          {inventory.map((item) => (
            <div
              key={item.bloodGroup}
              className={`border rounded-lg p-3 text-center ${
                item.isLowStock ? 'border-red-200 bg-[#FDF2F2]/60' : 'border-neutral-200 bg-[#F8F9FA]'
              }`}
            >
              <div className="font-mono text-sm font-semibold text-[#9B1C1C]">{item.bloodGroup}</div>
              <div className="mt-1 font-mono text-lg font-semibold text-[#1A1D21] tabular-nums">
                {item.availableUnits}
              </div>
              <div className="text-[11px] text-[#5B6470]">
                {item.isLowStock ? 'Low stock' : 'units'}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function SeekerNewRequestView() {
  const toast = useToast();
  const { user } = useAuth();
  const [form, setForm] = useState({
    bloodGroupCode: 'O+',
    unitsRequired: 1,
    hospitalName: '',
    hospitalCity: '',
    hospitalAddress: '',
    patientReference: '',
    urgency: 'urgent',
    contactPhone: user?.phone ?? '',
    neededByDate: new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10),
    notes: '',
  });
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await api.post('/blood-requests', form);
      toast.success('Blood request submitted and compatible verified donors notified.');
      setForm({
        ...form,
        hospitalName: '',
        hospitalCity: '',
        hospitalAddress: '',
        patientReference: '',
        notes: '',
        unitsRequired: 1,
      });
    } catch (err) {
      toast.error(extractApiError(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[#1A1D21]">Submit Blood Request</h1>
        <p className="text-sm text-[#5B6470] mt-1">
          Compatible, verified donors will automatically receive an in-app notification based on ABO/Rh RBC rules.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="bg-white border border-neutral-200 rounded-xl p-6 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label htmlFor="req-bg" className="block text-xs font-medium text-[#5B6470] mb-1">Blood group</label>
            <select
              id="req-bg"
              value={form.bloodGroupCode}
              onChange={(e) => setForm({ ...form, bloodGroupCode: e.target.value })}
              className="w-full h-10 px-3 text-sm border border-neutral-200 rounded-lg bg-white"
            >
              {BLOOD_GROUPS.map((bg) => (
                <option key={bg.code} value={bg.code}>{bg.code}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="req-units" className="block text-xs font-medium text-[#5B6470] mb-1">Units required</label>
            <input
              id="req-units"
              type="number"
              min={1}
              max={20}
              required
              value={form.unitsRequired}
              onChange={(e) => setForm({ ...form, unitsRequired: Number(e.target.value) })}
              className="w-full h-10 px-3 text-sm border border-neutral-200 rounded-lg tabular-nums"
            />
          </div>
          <div>
            <label htmlFor="req-urgency" className="block text-xs font-medium text-[#5B6470] mb-1">Urgency</label>
            <select
              id="req-urgency"
              value={form.urgency}
              onChange={(e) => setForm({ ...form, urgency: e.target.value })}
              className="w-full h-10 px-3 text-sm border border-neutral-200 rounded-lg bg-white"
            >
              <option value="routine">Routine</option>
              <option value="urgent">Urgent</option>
              <option value="critical">Critical</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="req-hosp" className="block text-xs font-medium text-[#5B6470] mb-1">Hospital name</label>
            <input
              id="req-hosp"
              required
              value={form.hospitalName}
              onChange={(e) => setForm({ ...form, hospitalName: e.target.value })}
              className="w-full h-10 px-3 text-sm border border-neutral-200 rounded-lg"
            />
          </div>
          <div>
            <label htmlFor="req-city" className="block text-xs font-medium text-[#5B6470] mb-1">Hospital city</label>
            <input
              id="req-city"
              required
              value={form.hospitalCity}
              onChange={(e) => setForm({ ...form, hospitalCity: e.target.value })}
              className="w-full h-10 px-3 text-sm border border-neutral-200 rounded-lg"
            />
          </div>
          <div>
            <label htmlFor="req-pat" className="block text-xs font-medium text-[#5B6470] mb-1">Patient reference / ward</label>
            <input
              id="req-pat"
              required
              placeholder="e.g. Ward 3B / Case #104"
              value={form.patientReference}
              onChange={(e) => setForm({ ...form, patientReference: e.target.value })}
              className="w-full h-10 px-3 text-sm border border-neutral-200 rounded-lg"
            />
          </div>
          <div>
            <label htmlFor="req-phone" className="block text-xs font-medium text-[#5B6470] mb-1">Coordinator contact phone</label>
            <input
              id="req-phone"
              required
              value={form.contactPhone}
              onChange={(e) => setForm({ ...form, contactPhone: e.target.value })}
              className="w-full h-10 px-3 text-sm border border-neutral-200 rounded-lg"
            />
          </div>
          <div>
            <label htmlFor="req-date" className="block text-xs font-medium text-[#5B6470] mb-1">Needed by date</label>
            <input
              id="req-date"
              type="date"
              required
              value={form.neededByDate}
              onChange={(e) => setForm({ ...form, neededByDate: e.target.value })}
              className="w-full h-10 px-3 text-sm border border-neutral-200 rounded-lg"
            />
          </div>
          <div>
            <label htmlFor="req-addr" className="block text-xs font-medium text-[#5B6470] mb-1">Hospital address (optional)</label>
            <input
              id="req-addr"
              value={form.hospitalAddress}
              onChange={(e) => setForm({ ...form, hospitalAddress: e.target.value })}
              className="w-full h-10 px-3 text-sm border border-neutral-200 rounded-lg"
            />
          </div>
        </div>

        <div>
          <label htmlFor="req-notes" className="block text-xs font-medium text-[#5B6470] mb-1">Additional notes</label>
          <textarea
            id="req-notes"
            rows={3}
            value={form.notes}
            onChange={(e) => setForm({ ...form, notes: e.target.value })}
            className="w-full p-3 text-sm border border-neutral-200 rounded-lg"
          />
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={submitting}
            className="px-5 py-2.5 text-sm font-semibold text-white bg-[#9B1C1C] hover:bg-[#7F1D1D] rounded-lg disabled:opacity-60"
          >
            {submitting ? 'Submitting...' : 'Submit blood request'}
          </button>
        </div>
      </form>
    </div>
  );
}

interface RequestDetailPayload {
  request: BloodRequestItem;
  history: Array<{ id: number; previousStatus: string | null; newStatus: string; note: string; changedByName: string; createdAt: string }>;
  responses: Array<{
    id: number;
    displayName: string;
    phone?: string;
    email?: string;
    bloodGroup: string;
    city: string;
    isVerified: boolean;
    status: string;
    message: string;
    respondedAt: string;
  }>;
}

function SeekerRequestsView() {
  const toast = useToast();
  const [requests, setRequests] = useState<BloodRequestItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<RequestDetailPayload | null>(null);
  const [cancelTarget, setCancelTarget] = useState<BloodRequestItem | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get('/blood-requests');
      setRequests(data.requests ?? []);
    } catch (err) {
      toast.error(extractApiError(err));
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    void load();
  }, [load]);

  const openDetails = async (id: number) => {
    try {
      const { data } = await api.get(`/blood-requests/${id}`);
      setSelected(data);
    } catch (err) {
      toast.error(extractApiError(err));
    }
  };

  const handleResponseDecision = async (
    responseId: number,
    status: 'accepted_by_seeker' | 'rejected_by_seeker',
  ) => {
    if (!selected) return;
    try {
      await api.patch(`/blood-requests/responses/${responseId}`, { status });
      toast.success(
        status === 'accepted_by_seeker'
          ? 'Donor offer accepted. Contact details are now unlocked for coordination.'
          : 'Donor offer declined.',
      );
      await openDetails(selected.request.id);
      await load();
    } catch (err) {
      toast.error(extractApiError(err));
    }
  };

  const markStatus = async (id: number, status: 'fulfilled' | 'cancelled') => {
    setBusy(true);
    try {
      await api.patch(`/blood-requests/${id}/status`, {
        status,
        note:
          status === 'fulfilled'
            ? 'Marked fulfilled after confirmed hospital receipt.'
            : 'Cancelled by requester.',
      });
      toast.success(`Request marked ${status}.`);
      setCancelTarget(null);
      if (selected?.request.id === id) await openDetails(id);
      await load();
    } catch (err) {
      toast.error(extractApiError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[#1A1D21]">My Blood Requests</h1>
        <p className="text-sm text-[#5B6470] mt-1">
          Inspect request status history, accept or decline donor offers, and mark confirmed requests fulfilled.
        </p>
      </div>

      <div className="bg-white border border-neutral-200 rounded-xl overflow-x-auto">
        <table className="w-full text-left border-collapse min-w-[680px]">
          <thead>
            <tr className="border-b border-neutral-200 bg-[#F8F9FA] text-xs font-medium text-[#5B6470]">
              <th className="py-3 px-4">ID</th>
              <th className="py-3 px-4">Blood Group</th>
              <th className="py-3 px-4">Hospital</th>
              <th className="py-3 px-4">Urgency</th>
              <th className="py-3 px-4">Offers</th>
              <th className="py-3 px-4">Status</th>
              <th className="py-3 px-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-200 text-sm">
            {loading && (
              <tr>
                <td colSpan={7} className="py-8 text-center text-[#5B6470]">
                  Loading requests...
                </td>
              </tr>
            )}
            {!loading && requests.length === 0 && (
              <tr>
                <td colSpan={7} className="py-8 text-center text-[#5B6470]">
                  You have not submitted any blood requests yet.
                </td>
              </tr>
            )}
            {!loading &&
              requests.map((r) => (
                <tr key={r.id}>
                  <td className="py-3.5 px-4 font-mono tabular-nums text-[#5B6470]">#{r.id}</td>
                  <td className="py-3.5 px-4 font-mono font-semibold text-[#9B1C1C]">
                    {r.bloodGroup} · {r.unitsRequired}u
                  </td>
                  <td className="py-3.5 px-4 text-[#1A1D21]">
                    {r.hospitalName}, {r.hospitalCity}
                  </td>
                  <td className="py-3.5 px-4">{formatLabel(r.urgency)}</td>
                  <td className="py-3.5 px-4 font-mono tabular-nums">{r.responseCount ?? 0}</td>
                  <td className="py-3.5 px-4 font-medium">{formatLabel(r.status)}</td>
                  <td className="py-3.5 px-4 text-right space-x-2 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => openDetails(r.id)}
                      className="text-xs font-semibold text-[#9B1C1C] hover:underline"
                    >
                      View
                    </button>
                    {['pending', 'searching', 'donor_responded'].includes(r.status) && (
                      <button
                        type="button"
                        onClick={() => setCancelTarget(r)}
                        className="text-xs font-medium text-[#5B6470] hover:underline"
                      >
                        Cancel
                      </button>
                    )}
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>

      {selected && (
        <div className="bg-white border border-neutral-200 rounded-xl p-6 space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h2 className="text-lg font-semibold text-[#1A1D21]">
                Request #{selected.request.id} · {selected.request.bloodGroup} ({selected.request.unitsRequired} unit(s))
              </h2>
              <p className="text-sm text-[#5B6470]">
                {selected.request.hospitalName}, {selected.request.hospitalCity} · Status: {formatLabel(selected.request.status)}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {['searching', 'donor_responded'].includes(selected.request.status) && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => markStatus(selected.request.id, 'fulfilled')}
                  className="px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg"
                >
                  Confirm fulfilled
                </button>
              )}
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="px-3 py-1.5 text-xs font-medium border border-neutral-200 rounded-lg"
              >
                Close
              </button>
            </div>
          </div>

          <div>
            <h3 className="text-sm font-semibold text-[#1A1D21]">Donor Responses</h3>
            {selected.responses.length === 0 ? (
              <p className="mt-2 text-sm text-[#5B6470]">No compatible donors have responded yet.</p>
            ) : (
              <div className="mt-3 divide-y divide-neutral-200 border border-neutral-200 rounded-lg">
                {selected.responses.map((resp) => (
                  <div key={resp.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <div className="text-sm font-semibold text-[#1A1D21]">
                        {resp.displayName} · <span className="font-mono text-[#9B1C1C]">{resp.bloodGroup}</span> · {resp.city}
                      </div>
                      {resp.message && <p className="text-xs text-[#5B6470] mt-1">{resp.message}</p>}
                      {resp.status === 'accepted_by_seeker' && (
                        <div className="text-xs text-emerald-800 mt-1">
                          Contact unlocked: {resp.email} {resp.phone ? `· ${resp.phone}` : ''}
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {resp.status === 'offered' ? (
                        <>
                          <button
                            type="button"
                            onClick={() => handleResponseDecision(resp.id, 'accepted_by_seeker')}
                            className="px-3 py-1.5 text-xs font-semibold text-white bg-[#9B1C1C] rounded-lg"
                          >
                            Accept offer
                          </button>
                          <button
                            type="button"
                            onClick={() => handleResponseDecision(resp.id, 'rejected_by_seeker')}
                            className="px-3 py-1.5 text-xs font-medium border border-neutral-200 rounded-lg"
                          >
                            Decline
                          </button>
                        </>
                      ) : (
                        <span className="text-xs font-medium text-[#5B6470]">
                          {formatLabel(resp.status)}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div>
            <h3 className="text-sm font-semibold text-[#1A1D21]">Lifecycle History</h3>
            <ul className="mt-2 space-y-2 text-xs text-[#5B6470]">
              {selected.history.map((h) => (
                <li key={h.id} className="flex flex-wrap gap-2">
                  <span className="tabular-nums">{formatShortDate(h.createdAt)}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-medium text-[#1A1D21]">{formatLabel(h.newStatus)}</span>
                  <span aria-hidden="true">·</span>
                  <span>{h.note}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        title="Cancel blood request?"
        description={`Are you sure you want to cancel Request #${cancelTarget?.id}? Compatible donors will see it is no longer active.`}
        confirmLabel="Cancel request"
        destructive
        busy={busy}
        onConfirm={() => cancelTarget && markStatus(cancelTarget.id, 'cancelled')}
        onCancel={() => setCancelTarget(null)}
      />
    </div>
  );
}

function SeekerProfileView() {
  const { user, seekerProfile, refreshSession } = useAuth();
  const toast = useToast();
  const [form, setForm] = useState({
    fullName: user?.fullName ?? '',
    phone: user?.phone ?? '',
    organizationName: seekerProfile?.organizationName ?? '',
    city: seekerProfile?.city ?? '',
    state: seekerProfile?.state ?? '',
    emergencyContactName: seekerProfile?.emergencyContactName ?? '',
    emergencyContactPhone: seekerProfile?.emergencyContactPhone ?? '',
  });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setForm({
      fullName: user?.fullName ?? '',
      phone: user?.phone ?? '',
      organizationName: seekerProfile?.organizationName ?? '',
      city: seekerProfile?.city ?? '',
      state: seekerProfile?.state ?? '',
      emergencyContactName: seekerProfile?.emergencyContactName ?? '',
      emergencyContactPhone: seekerProfile?.emergencyContactPhone ?? '',
    });
  }, [user, seekerProfile]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.put('/seekers/me', form);
      await refreshSession();
      toast.success('Seeker profile updated.');
    } catch (err) {
      toast.error(extractApiError(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-2xl">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[#1A1D21]">Seeker Profile</h1>
        <p className="text-sm text-[#5B6470] mt-1">
          Keep hospital and emergency coordinator details current for faster blood request handling.
        </p>
      </div>
      <form onSubmit={handleSave} className="bg-white border border-neutral-200 rounded-xl p-6 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-[#5B6470] mb-1">Full name</label>
            <input
              required
              value={form.fullName}
              onChange={(e) => setForm({ ...form, fullName: e.target.value })}
              className="w-full h-10 px-3 text-sm border border-neutral-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#5B6470] mb-1">Phone</label>
            <input
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              className="w-full h-10 px-3 text-sm border border-neutral-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#5B6470] mb-1">Hospital / Organization</label>
            <input
              value={form.organizationName}
              onChange={(e) => setForm({ ...form, organizationName: e.target.value })}
              className="w-full h-10 px-3 text-sm border border-neutral-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#5B6470] mb-1">City</label>
            <input
              value={form.city}
              onChange={(e) => setForm({ ...form, city: e.target.value })}
              className="w-full h-10 px-3 text-sm border border-neutral-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#5B6470] mb-1">Emergency contact name</label>
            <input
              value={form.emergencyContactName}
              onChange={(e) => setForm({ ...form, emergencyContactName: e.target.value })}
              className="w-full h-10 px-3 text-sm border border-neutral-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#5B6470] mb-1">Emergency contact phone</label>
            <input
              value={form.emergencyContactPhone}
              onChange={(e) => setForm({ ...form, emergencyContactPhone: e.target.value })}
              className="w-full h-10 px-3 text-sm border border-neutral-200 rounded-lg"
            />
          </div>
        </div>
        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2.5 text-sm font-semibold text-white bg-[#9B1C1C] hover:bg-[#7F1D1D] rounded-lg"
          >
            {saving ? 'Saving...' : 'Save profile'}
          </button>
        </div>
      </form>
    </div>
  );
}

export function SeekerDashboard() {
  const { unreadNotifications } = useAuth();
  const navItems: SidebarItem[] = [
    { to: '/seeker', label: 'Overview', icon: LayoutDashboard, end: true },
    { to: '/seeker/find-donors', label: 'Find Donors', icon: Search },
    { to: '/seeker/new-request', label: 'New Request', icon: PlusCircle },
    { to: '/seeker/requests', label: 'My Requests', icon: ClipboardList },
    { to: '/seeker/profile', label: 'Profile', icon: UserCircle2 },
    { to: '/seeker/announcements', label: 'Announcements', icon: Megaphone },
    { to: '/seeker/notifications', label: 'Notifications', icon: Bell, badgeCount: unreadNotifications },
  ];

  return (
    <Routes>
      <Route
        index
        element={
          <DashboardLayout portalTitle="Seeker Portal" breadcrumb="Overview" navItems={navItems}>
            <SeekerOverview />
          </DashboardLayout>
        }
      />
      <Route
        path="find-donors"
        element={
          <DashboardLayout portalTitle="Seeker Portal" breadcrumb="Find Donors" navItems={navItems}>
            <div className="space-y-6">
              <div>
                <h1 className="text-2xl font-bold tracking-tight text-[#1A1D21]">Find Compatible Donors</h1>
                <p className="text-sm text-[#5B6470] mt-1">
                  Search verified, consenting donors by blood group and city using ABO/Rh compatibility rules.
                </p>
              </div>
              <DonorSearchPanel mode="authenticated" />
            </div>
          </DashboardLayout>
        }
      />
      <Route
        path="new-request"
        element={
          <DashboardLayout portalTitle="Seeker Portal" breadcrumb="New Request" navItems={navItems}>
            <SeekerNewRequestView />
          </DashboardLayout>
        }
      />
      <Route
        path="requests"
        element={
          <DashboardLayout portalTitle="Seeker Portal" breadcrumb="My Requests" navItems={navItems}>
            <SeekerRequestsView />
          </DashboardLayout>
        }
      />
      <Route
        path="profile"
        element={
          <DashboardLayout portalTitle="Seeker Portal" breadcrumb="Profile" navItems={navItems}>
            <SeekerProfileView />
          </DashboardLayout>
        }
      />
      <Route
        path="announcements"
        element={
          <DashboardLayout portalTitle="Seeker Portal" breadcrumb="Announcements" navItems={navItems}>
            <AnnouncementsView />
          </DashboardLayout>
        }
      />
      <Route
        path="notifications"
        element={
          <DashboardLayout portalTitle="Seeker Portal" breadcrumb="Notifications" navItems={navItems}>
            <NotificationsView />
          </DashboardLayout>
        }
      />
    </Routes>
  );
}
