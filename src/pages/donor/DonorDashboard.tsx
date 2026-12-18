import { useCallback, useEffect, useState } from 'react';
import { Route, Routes, Link } from 'react-router-dom';
import {
  Bell,
  CalendarDays,
  Droplets,
  HeartHandshake,
  LayoutDashboard,
  Megaphone,
  UserCheck,
} from 'lucide-react';
import { DashboardLayout, type SidebarItem } from '../../components/DashboardLayout.tsx';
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
  type CampItem,
  type DonationItem,
} from '../../types/lifelink.ts';

function DonorOverview() {
  const { donorProfile } = useAuth();
  const [matchingCount, setMatchingCount] = useState(0);
  const [donationStats, setDonationStats] = useState({ totalUnits: 0, verifiedCount: 0 });
  const [upcomingCamps, setUpcomingCamps] = useState<CampItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [reqRes, donRes, campRes] = await Promise.all([
          api.get('/donors/matching-requests'),
          api.get('/donors/my-donations'),
          api.get('/camps'),
        ]);
        if (!active) return;
        setMatchingCount((reqRes.data.requests ?? []).length);
        setDonationStats(donRes.data.stats ?? { totalUnits: 0, verifiedCount: 0 });
        setUpcomingCamps(
          (campRes.data.camps ?? []).filter(
            (c: CampItem) => c.status === 'upcoming' || c.status === 'ongoing',
          ),
        );
      } catch {
        // Leave default empty values
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#1A1D21]">Donor Overview</h1>
          <p className="text-sm text-[#5B6470] mt-1">
            Manage your donor availability, respond to compatible blood requests, and track verified donations.
          </p>
        </div>
        <Link
          to="/donor/profile"
          className="px-4 py-2 text-sm font-medium text-white bg-[#9B1C1C] hover:bg-[#7F1D1D] rounded-lg transition-colors whitespace-nowrap"
        >
          {donorProfile ? 'Update Profile' : 'Complete Donor Profile'}
        </Link>
      </div>

      {!donorProfile && !loading && (
        <div className="bg-[#FDF2F2] border border-red-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-[#9B1C1C]">Complete your donor profile</h2>
            <p className="text-sm text-[#5B6470] mt-1">
              Add your blood group, city, and consent preferences to receive compatible requests and register for camps.
            </p>
          </div>
          <Link
            to="/donor/profile"
            className="px-4 py-2 text-sm font-medium text-white bg-[#9B1C1C] hover:bg-[#7F1D1D] rounded-lg whitespace-nowrap self-start"
          >
            Set up profile
          </Link>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-neutral-200 rounded-xl p-5">
          <div className="text-xs font-medium text-[#5B6470]">Blood Group</div>
          <div className="mt-2 font-mono text-2xl font-semibold text-[#9B1C1C]">
            {donorProfile?.bloodGroup ?? 'Not set'}
          </div>
          <div className="mt-1 text-xs text-[#5B6470]">
            {donorProfile?.isVerified ? 'Verified profile' : 'Pending verification'}
          </div>
        </div>
        <div className="bg-white border border-neutral-200 rounded-xl p-5">
          <div className="text-xs font-medium text-[#5B6470]">Availability</div>
          <div className="mt-2 text-2xl font-semibold text-[#1A1D21]">
            {donorProfile ? formatLabel(donorProfile.availabilityStatus) : '—'}
          </div>
          <div className="mt-1 text-xs text-[#5B6470]">
            Public consent: {donorProfile?.visibilityConsent ? 'Enabled' : 'Hidden'}
          </div>
        </div>
        <div className="bg-white border border-neutral-200 rounded-xl p-5">
          <div className="text-xs font-medium text-[#5B6470]">Matching Requests</div>
          <div className="mt-2 font-mono text-2xl font-semibold text-[#1A1D21] tabular-nums">
            {loading ? '—' : matchingCount}
          </div>
          <Link to="/donor/requests" className="mt-1 inline-block text-xs font-medium text-[#9B1C1C] hover:underline">
            Review requests →
          </Link>
        </div>
        <div className="bg-white border border-neutral-200 rounded-xl p-5">
          <div className="text-xs font-medium text-[#5B6470]">Verified Donations</div>
          <div className="mt-2 font-mono text-2xl font-semibold text-[#1A1D21] tabular-nums">
            {loading ? '—' : donationStats.verifiedCount}
          </div>
          <div className="mt-1 text-xs text-[#5B6470] tabular-nums">
            {donationStats.totalUnits} unit(s) verified
          </div>
        </div>
      </div>

      <div className="bg-white border border-neutral-200 rounded-xl p-6">
        <div className="flex items-center justify-between gap-4">
          <h2 className="text-base font-semibold text-[#1A1D21]">Upcoming Donation Camps</h2>
          <Link to="/donor/camps" className="text-xs font-medium text-[#9B1C1C] hover:underline">
            View all →
          </Link>
        </div>
        {upcomingCamps.length === 0 ? (
          <p className="mt-3 text-sm text-[#5B6470]">No upcoming camps scheduled right now.</p>
        ) : (
          <div className="mt-4 divide-y divide-neutral-200">
            {upcomingCamps.slice(0, 3).map((camp) => (
              <div key={camp.id} className="py-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-sm font-semibold text-[#1A1D21]">{camp.title}</div>
                  <div className="text-xs text-[#5B6470]">
                    {formatShortDate(camp.campDate)} · {camp.venue}, {camp.city}
                  </div>
                </div>
                <span className="text-xs text-[#5B6470] tabular-nums">
                  {camp.myRegistration?.status === 'registered'
                    ? 'Registered'
                    : `${Math.max(0, camp.capacity - camp.registeredCount)} seats left`}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function DonorRequestsView() {
  const toast = useToast();
  const [requests, setRequests] = useState<BloodRequestItem[]>([]);
  const [donorGroup, setDonorGroup] = useState<string | null>(null);
  const [compatibleRecipients, setCompatibleRecipients] = useState<string[]>([]);
  const [needsProfile, setNeedsProfile] = useState(false);
  const [loading, setLoading] = useState(true);
  const [respondingId, setRespondingId] = useState<number | null>(null);
  const [notesMap, setNotesMap] = useState<Record<number, string>>({});

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get('/donors/matching-requests');
      setNeedsProfile(Boolean(data.needsProfile));
      setDonorGroup(data.donorBloodGroup ?? null);
      setCompatibleRecipients(data.compatibleRecipients ?? []);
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

  const respond = async (requestId: number, status: 'offered' | 'declined' | 'withdrawn') => {
    setRespondingId(requestId);
    try {
      const { data } = await api.post(`/blood-requests/${requestId}/respond`, {
        status,
        message: notesMap[requestId] ?? '',
      });
      toast.success(data.message ?? 'Response saved.');
      await load();
    } catch (err) {
      toast.error(extractApiError(err));
    } finally {
      setRespondingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[#1A1D21]">Matching Blood Requests</h1>
        <p className="text-sm text-[#5B6470] mt-1">
          {donorGroup
            ? `Showing active requests compatible with your ${donorGroup} blood group (${compatibleRecipients.join(', ')}). Offering to donate does not confirm a completed donation.`
            : 'Complete your donor profile to see blood requests matched by ABO/Rh compatibility.'}
        </p>
      </div>

      {loading && (
        <div className="bg-white border border-neutral-200 rounded-xl p-8 text-sm text-[#5B6470]">
          Loading compatible requests...
        </div>
      )}

      {!loading && needsProfile && (
        <div className="bg-white border border-neutral-200 rounded-xl p-8">
          <p className="text-sm text-[#5B6470]">
            Add your blood group and location first so LifeLink can match you accurately.
          </p>
          <Link
            to="/donor/profile"
            className="mt-4 inline-block px-4 py-2 text-sm font-medium text-white bg-[#9B1C1C] rounded-lg"
          >
            Complete Donor Profile
          </Link>
        </div>
      )}

      {!loading && !needsProfile && requests.length === 0 && (
        <div className="bg-white border border-neutral-200 rounded-xl p-10 text-center text-sm text-[#5B6470]">
          No active blood requests currently match your blood group.
        </div>
      )}

      {!loading && !needsProfile && requests.length > 0 && (
        <div className="space-y-4">
          {requests.map((req) => (
            <article key={req.id} className="bg-white border border-neutral-200 rounded-xl p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2 text-xs text-[#5B6470]">
                  <span className="font-mono font-semibold text-sm text-[#9B1C1C]">
                    {req.bloodGroup}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{req.unitsRequired} unit(s)</span>
                  <span aria-hidden="true">·</span>
                  <span
                    className={
                      req.urgency === 'critical'
                        ? 'font-semibold text-[#9B1C1C]'
                        : 'font-medium text-[#1A1D21]'
                    }
                  >
                    {formatLabel(req.urgency)} urgency
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">Needed by {formatShortDate(req.neededByDate)}</span>
                  {req.isSampleData && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-amber-700 font-medium">Sample Data</span>
                    </>
                  )}
                </div>
                <span className="text-xs font-medium text-[#5B6470]">
                  Status: {formatLabel(req.status)}
                </span>
              </div>

              <h2 className="mt-2 text-base font-semibold text-[#1A1D21]">
                {req.hospitalName}, {req.hospitalCity}
              </h2>
              <p className="mt-1 text-sm text-[#5B6470]">
                Patient ref: {req.patientReference}
                {req.notes ? ` — ${req.notes}` : ''}
              </p>

              <div className="mt-4 pt-4 border-t border-neutral-100 flex flex-col sm:flex-row sm:items-center gap-3">
                {req.myResponseStatus ? (
                  <div className="flex-1 flex flex-wrap items-center justify-between gap-3">
                    <span className="text-sm font-medium text-[#1A1D21]">
                      Your response:{' '}
                      <span className="text-[#9B1C1C]">{formatLabel(req.myResponseStatus)}</span>
                    </span>
                    {req.myResponseStatus === 'offered' && (
                      <button
                        type="button"
                        disabled={respondingId === req.id}
                        onClick={() => respond(req.id, 'withdrawn')}
                        className="px-3 py-1.5 text-xs font-medium text-[#5B6470] border border-neutral-200 rounded-lg hover:bg-neutral-50"
                      >
                        Withdraw offer
                      </button>
                    )}
                  </div>
                ) : (
                  <>
                    <input
                      type="text"
                      placeholder="Optional note (e.g. earliest arrival window)"
                      value={notesMap[req.id] ?? ''}
                      onChange={(e) =>
                        setNotesMap((prev) => ({ ...prev, [req.id]: e.target.value }))
                      }
                      className="flex-1 h-9 px-3 text-sm border border-neutral-200 rounded-lg"
                    />
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={respondingId === req.id}
                        onClick={() => respond(req.id, 'offered')}
                        className="px-4 py-2 text-xs font-semibold text-white bg-[#9B1C1C] hover:bg-[#7F1D1D] rounded-lg whitespace-nowrap disabled:opacity-60"
                      >
                        Offer to donate
                      </button>
                      <button
                        type="button"
                        disabled={respondingId === req.id}
                        onClick={() => respond(req.id, 'declined')}
                        className="px-3 py-2 text-xs font-medium text-[#5B6470] border border-neutral-200 rounded-lg hover:bg-neutral-50 whitespace-nowrap"
                      >
                        Decline
                      </button>
                    </div>
                  </>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

function DonorDonationsView() {
  const [donations, setDonations] = useState<DonationItem[]>([]);
  const [stats, setStats] = useState({ totalUnits: 0, verifiedCount: 0, totalRecords: 0 });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const { data } = await api.get('/donors/my-donations');
        if (!active) return;
        setDonations(data.donations ?? []);
        setStats(data.stats ?? { totalUnits: 0, verifiedCount: 0, totalRecords: 0 });
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[#1A1D21]">Donation History</h1>
        <p className="text-sm text-[#5B6470] mt-1">
          Verified donations recorded by administrators. Future medical eligibility is always determined by qualified clinical staff.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-neutral-200 rounded-xl p-5">
          <div className="text-xs text-[#5B6470]">Total Records</div>
          <div className="mt-1 font-mono text-2xl font-semibold tabular-nums">{stats.totalRecords}</div>
        </div>
        <div className="bg-white border border-neutral-200 rounded-xl p-5">
          <div className="text-xs text-[#5B6470]">Verified Donations</div>
          <div className="mt-1 font-mono text-2xl font-semibold text-emerald-700 tabular-nums">
            {stats.verifiedCount}
          </div>
        </div>
        <div className="bg-white border border-neutral-200 rounded-xl p-5">
          <div className="text-xs text-[#5B6470]">Verified Units</div>
          <div className="mt-1 font-mono text-2xl font-semibold text-[#9B1C1C] tabular-nums">
            {stats.totalUnits}
          </div>
        </div>
      </div>

      <div className="bg-white border border-neutral-200 rounded-xl overflow-x-auto">
        <table className="w-full text-left border-collapse min-w-[560px]">
          <thead>
            <tr className="border-b border-neutral-200 bg-[#F8F9FA] text-xs font-medium text-[#5B6470]">
              <th className="py-3 px-4">Date</th>
              <th className="py-3 px-4">Blood Group</th>
              <th className="py-3 px-4">Units</th>
              <th className="py-3 px-4">Location</th>
              <th className="py-3 px-4">Verification</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-200 text-sm">
            {loading && (
              <tr>
                <td colSpan={5} className="py-8 px-4 text-center text-[#5B6470]">
                  Loading donation history...
                </td>
              </tr>
            )}
            {!loading && donations.length === 0 && (
              <tr>
                <td colSpan={5} className="py-8 px-4 text-center text-[#5B6470]">
                  No donation records logged yet.
                </td>
              </tr>
            )}
            {!loading &&
              donations.map((d) => (
                <tr key={d.id}>
                  <td className="py-3.5 px-4 tabular-nums">{formatShortDate(d.donationDate)}</td>
                  <td className="py-3.5 px-4 font-mono font-semibold text-[#9B1C1C]">
                    {d.bloodGroup}
                  </td>
                  <td className="py-3.5 px-4 tabular-nums">{d.unitsDonated}</td>
                  <td className="py-3.5 px-4 text-[#5B6470]">
                    {d.location}
                    {d.isSampleData && (
                      <span className="ml-2 text-xs text-amber-700">Sample</span>
                    )}
                  </td>
                  <td className="py-3.5 px-4 font-medium">
                    <span
                      className={
                        d.verificationStatus === 'verified'
                          ? 'text-emerald-700'
                          : d.verificationStatus === 'rejected'
                            ? 'text-[#9B1C1C]'
                            : 'text-amber-700'
                      }
                    >
                      {formatLabel(d.verificationStatus)}
                    </span>
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function DonorCampsView() {
  const toast = useToast();
  const [camps, setCamps] = useState<CampItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [cancelTarget, setCancelTarget] = useState<CampItem | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get('/camps');
      setCamps(data.camps ?? []);
    } catch (err) {
      toast.error(extractApiError(err));
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    void load();
  }, [load]);

  const registerCamp = async (campId: number) => {
    setBusyId(campId);
    try {
      const { data } = await api.post(`/camps/${campId}/register`);
      toast.success(data.message ?? 'Registered for camp.');
      await load();
    } catch (err) {
      toast.error(extractApiError(err));
    } finally {
      setBusyId(null);
    }
  };

  const confirmCancel = async () => {
    if (!cancelTarget?.myRegistration) return;
    setBusyId(cancelTarget.id);
    try {
      await api.patch(`/camps/registrations/${cancelTarget.myRegistration.id}`, {
        status: 'cancelled',
      });
      toast.success('Camp registration cancelled.');
      setCancelTarget(null);
      await load();
    } catch (err) {
      toast.error(extractApiError(err));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[#1A1D21]">Donation Camps</h1>
        <p className="text-sm text-[#5B6470] mt-1">
          Browse upcoming drives and reserve your seat. Duplicate registrations and over-capacity bookings are blocked automatically.
        </p>
      </div>

      {loading && (
        <div className="bg-white border border-neutral-200 rounded-xl p-8 text-sm text-[#5B6470]">
          Loading camps...
        </div>
      )}

      {!loading && camps.length === 0 && (
        <div className="bg-white border border-neutral-200 rounded-xl p-10 text-center text-sm text-[#5B6470]">
          No donation camps are currently open.
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {!loading &&
          camps.map((camp) => {
            const seatsLeft = Math.max(0, camp.capacity - camp.registeredCount);
            const isRegistered = camp.myRegistration?.status === 'registered';
            const isAttended = camp.myRegistration?.status === 'attended';
            const isFull = seatsLeft <= 0 && !isRegistered;
            return (
              <article
                key={camp.id}
                className="bg-white border border-neutral-200 rounded-xl p-6 flex flex-col justify-between"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[#5B6470]">
                    <span className="font-medium text-[#1A1D21] tabular-nums">
                      {formatShortDate(camp.campDate)}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {camp.startTime} – {camp.endTime}
                    </span>
                    {camp.isSampleData && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-amber-700 font-medium">Sample Data</span>
                      </>
                    )}
                  </div>
                  <h2 className="mt-2 text-lg font-semibold text-[#1A1D21]">{camp.title}</h2>
                  <p className="mt-1 text-sm text-[#5B6470]">{camp.description}</p>
                  <div className="mt-3 text-xs text-[#5B6470]">
                    {camp.venue}, {camp.address}, {camp.city} · Organized by {camp.organizer}
                  </div>
                </div>
                <div className="mt-5 pt-4 border-t border-neutral-100 flex items-center justify-between gap-3">
                  <span className="text-xs text-[#5B6470] tabular-nums">
                    {camp.registeredCount}/{camp.capacity} registered
                  </span>
                  {isAttended ? (
                    <span className="text-xs font-semibold text-emerald-700">Attended</span>
                  ) : isRegistered ? (
                    <button
                      type="button"
                      onClick={() => setCancelTarget(camp)}
                      disabled={busyId === camp.id}
                      className="px-3 py-1.5 text-xs font-medium text-[#5B6470] border border-neutral-200 rounded-lg hover:bg-neutral-50"
                    >
                      Cancel seat
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => registerCamp(camp.id)}
                      disabled={isFull || camp.status === 'completed' || busyId === camp.id}
                      className="px-4 py-1.5 text-xs font-semibold text-white bg-[#9B1C1C] hover:bg-[#7F1D1D] rounded-lg disabled:opacity-50"
                    >
                      {isFull ? 'Camp full' : camp.status === 'completed' ? 'Completed' : 'Register'}
                    </button>
                  )}
                </div>
              </article>
            );
          })}
      </div>

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        title="Cancel camp registration?"
        description={`Release your reserved seat for "${cancelTarget?.title ?? ''}"? Another donor will be able to register.`}
        confirmLabel="Cancel seat"
        destructive
        busy={busyId !== null}
        onConfirm={confirmCancel}
        onCancel={() => setCancelTarget(null)}
      />
    </div>
  );
}

function DonorProfileView() {
  const { user, donorProfile, refreshSession } = useAuth();
  const toast = useToast();
  const [form, setForm] = useState({
    fullName: user?.fullName ?? '',
    phone: user?.phone ?? '',
    bloodGroupCode: (donorProfile?.bloodGroup ?? 'O+') as string,
    dateOfBirth: donorProfile?.dateOfBirth ?? '',
    gender: donorProfile?.gender ?? '',
    city: donorProfile?.city ?? '',
    state: donorProfile?.state ?? '',
    address: donorProfile?.address ?? '',
    availabilityStatus: donorProfile?.availabilityStatus ?? 'available',
    visibilityConsent: donorProfile?.visibilityConsent ?? false,
    lastDonationDate: donorProfile?.lastDonationDate ?? '',
    medicalNotes: donorProfile?.medicalNotes ?? '',
  });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setForm({
      fullName: user?.fullName ?? '',
      phone: user?.phone ?? '',
      bloodGroupCode: donorProfile?.bloodGroup ?? 'O+',
      dateOfBirth: donorProfile?.dateOfBirth ?? '',
      gender: donorProfile?.gender ?? '',
      city: donorProfile?.city ?? '',
      state: donorProfile?.state ?? '',
      address: donorProfile?.address ?? '',
      availabilityStatus: donorProfile?.availabilityStatus ?? 'available',
      visibilityConsent: donorProfile?.visibilityConsent ?? false,
      lastDonationDate: donorProfile?.lastDonationDate ?? '',
      medicalNotes: donorProfile?.medicalNotes ?? '',
    });
  }, [user, donorProfile]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.put('/donors/me', form);
      await refreshSession();
      toast.success('Donor profile saved.');
    } catch (err) {
      toast.error(extractApiError(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[#1A1D21]">Donor Profile &amp; Consent</h1>
        <p className="text-sm text-[#5B6470] mt-1">
          Verification status:{' '}
          <strong className={donorProfile?.isVerified ? 'text-emerald-700' : 'text-amber-700'}>
            {donorProfile?.isVerified ? 'Verified by administrator' : 'Pending administrator verification'}
          </strong>
          . Changing your blood group requires re-verification.
        </p>
      </div>

      <form
        onSubmit={handleSave}
        className="bg-white border border-neutral-200 rounded-xl p-6 space-y-5"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="dp-name" className="block text-xs font-medium text-[#5B6470] mb-1">Full name</label>
            <input
              id="dp-name"
              required
              value={form.fullName}
              onChange={(e) => setForm({ ...form, fullName: e.target.value })}
              className="w-full h-10 px-3 text-sm border border-neutral-200 rounded-lg"
            />
          </div>
          <div>
            <label htmlFor="dp-phone" className="block text-xs font-medium text-[#5B6470] mb-1">Phone number</label>
            <input
              id="dp-phone"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              className="w-full h-10 px-3 text-sm border border-neutral-200 rounded-lg"
            />
          </div>
          <div>
            <label htmlFor="dp-bg" className="block text-xs font-medium text-[#5B6470] mb-1">Blood group</label>
            <select
              id="dp-bg"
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
            <label htmlFor="dp-avail" className="block text-xs font-medium text-[#5B6470] mb-1">Availability status</label>
            <select
              id="dp-avail"
              value={form.availabilityStatus}
              onChange={(e) =>
                setForm({ ...form, availabilityStatus: e.target.value as 'available' | 'unavailable' | 'deferred' })
              }
              className="w-full h-10 px-3 text-sm border border-neutral-200 rounded-lg bg-white"
            >
              <option value="available">Available</option>
              <option value="unavailable">Temporarily unavailable</option>
              <option value="deferred">Deferred (pending clinical clearance)</option>
            </select>
          </div>
          <div>
            <label htmlFor="dp-city" className="block text-xs font-medium text-[#5B6470] mb-1">City</label>
            <input
              id="dp-city"
              required
              value={form.city}
              onChange={(e) => setForm({ ...form, city: e.target.value })}
              className="w-full h-10 px-3 text-sm border border-neutral-200 rounded-lg"
            />
          </div>
          <div>
            <label htmlFor="dp-state" className="block text-xs font-medium text-[#5B6470] mb-1">State / Region</label>
            <input
              id="dp-state"
              value={form.state}
              onChange={(e) => setForm({ ...form, state: e.target.value })}
              className="w-full h-10 px-3 text-sm border border-neutral-200 rounded-lg"
            />
          </div>
          <div>
            <label htmlFor="dp-dob" className="block text-xs font-medium text-[#5B6470] mb-1">Date of birth</label>
            <input
              id="dp-dob"
              type="date"
              value={form.dateOfBirth}
              onChange={(e) => setForm({ ...form, dateOfBirth: e.target.value })}
              className="w-full h-10 px-3 text-sm border border-neutral-200 rounded-lg"
            />
          </div>
          <div>
            <label htmlFor="dp-last" className="block text-xs font-medium text-[#5B6470] mb-1">Last donation date</label>
            <input
              id="dp-last"
              type="date"
              value={form.lastDonationDate}
              onChange={(e) => setForm({ ...form, lastDonationDate: e.target.value })}
              className="w-full h-10 px-3 text-sm border border-neutral-200 rounded-lg"
            />
          </div>
        </div>

        <div>
          <label htmlFor="dp-address" className="block text-xs font-medium text-[#5B6470] mb-1">Street address (private — never shown publicly)</label>
          <input
            id="dp-address"
            value={form.address}
            onChange={(e) => setForm({ ...form, address: e.target.value })}
            className="w-full h-10 px-3 text-sm border border-neutral-200 rounded-lg"
          />
        </div>

        <div>
          <label htmlFor="dp-notes" className="block text-xs font-medium text-[#5B6470] mb-1">Notes for coordinators (optional)</label>
          <textarea
            id="dp-notes"
            rows={3}
            value={form.medicalNotes}
            onChange={(e) => setForm({ ...form, medicalNotes: e.target.value })}
            className="w-full p-3 text-sm border border-neutral-200 rounded-lg"
          />
        </div>

        <label className="flex items-start gap-3 p-4 rounded-lg border border-neutral-200 bg-[#F8F9FA] cursor-pointer">
          <input
            type="checkbox"
            checked={form.visibilityConsent}
            onChange={(e) => setForm({ ...form, visibilityConsent: e.target.checked })}
            className="mt-0.5 w-4 h-4 accent-[#9B1C1C]"
          />
          <span className="text-sm text-[#1A1D21]">
            I consent to showing my anonymized listing (first name + last initial, blood group, city, and verification status) in donor searches once verified. My phone number and address stay private.
          </span>
        </label>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2.5 text-sm font-semibold text-white bg-[#9B1C1C] hover:bg-[#7F1D1D] rounded-lg disabled:opacity-60"
          >
            {saving ? 'Saving...' : 'Save donor profile'}
          </button>
        </div>
      </form>
    </div>
  );
}

export function DonorDashboard() {
  const { unreadNotifications } = useAuth();
  const navItems: SidebarItem[] = [
    { to: '/donor', label: 'Overview', icon: LayoutDashboard, end: true },
    { to: '/donor/requests', label: 'Matching Requests', icon: HeartHandshake },
    { to: '/donor/donations', label: 'Donation History', icon: Droplets },
    { to: '/donor/camps', label: 'Donation Camps', icon: CalendarDays },
    { to: '/donor/profile', label: 'Profile & Consent', icon: UserCheck },
    { to: '/donor/announcements', label: 'Announcements', icon: Megaphone },
    { to: '/donor/notifications', label: 'Notifications', icon: Bell, badgeCount: unreadNotifications },
  ];

  return (
    <Routes>
      <Route
        index
        element={
          <DashboardLayout portalTitle="Donor Portal" breadcrumb="Overview" navItems={navItems}>
            <DonorOverview />
          </DashboardLayout>
        }
      />
      <Route
        path="requests"
        element={
          <DashboardLayout portalTitle="Donor Portal" breadcrumb="Matching Requests" navItems={navItems}>
            <DonorRequestsView />
          </DashboardLayout>
        }
      />
      <Route
        path="donations"
        element={
          <DashboardLayout portalTitle="Donor Portal" breadcrumb="Donation History" navItems={navItems}>
            <DonorDonationsView />
          </DashboardLayout>
        }
      />
      <Route
        path="camps"
        element={
          <DashboardLayout portalTitle="Donor Portal" breadcrumb="Donation Camps" navItems={navItems}>
            <DonorCampsView />
          </DashboardLayout>
        }
      />
      <Route
        path="profile"
        element={
          <DashboardLayout portalTitle="Donor Portal" breadcrumb="Profile & Consent" navItems={navItems}>
            <DonorProfileView />
          </DashboardLayout>
        }
      />
      <Route
        path="announcements"
        element={
          <DashboardLayout portalTitle="Donor Portal" breadcrumb="Announcements" navItems={navItems}>
            <AnnouncementsView />
          </DashboardLayout>
        }
      />
      <Route
        path="notifications"
        element={
          <DashboardLayout portalTitle="Donor Portal" breadcrumb="Notifications" navItems={navItems}>
            <NotificationsView />
          </DashboardLayout>
        }
      />
    </Routes>
  );
}
