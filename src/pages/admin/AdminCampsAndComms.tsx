import { useCallback, useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { api } from '../../services/api.ts';
import { useToast } from '../../context/ToastContext.tsx';
import {
  extractApiError,
  formatLabel,
  formatShortDate,
  type AnnouncementItem,
  type CampItem,
} from '../../types/lifelink.ts';

export function AdminCampsView() {
  const toast = useToast();
  const [camps, setCamps] = useState<CampItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [participantsCamp, setParticipantsCamp] = useState<CampItem | null>(null);
  const [participants, setParticipants] = useState<
    Array<{ id: number; donorName: string; donorEmail: string; bloodGroup: string; city: string; status: string }>
  >([]);
  const [form, setForm] = useState({
    title: '',
    description: '',
    organizer: 'LifeLink Community Health',
    venue: '',
    city: '',
    address: '',
    campDate: new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
    startTime: '09:00 AM',
    endTime: '04:00 PM',
    capacity: 60,
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get('/camps?includeArchived=true');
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

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/camps', form);
      toast.success('Donation camp created.');
      setShowCreate(false);
      setForm({ ...form, title: '', description: '', venue: '', city: '', address: '' });
      await load();
    } catch (err) {
      toast.error(extractApiError(err));
    }
  };

  const archiveCamp = async (id: number) => {
    try {
      await api.delete(`/camps/${id}`);
      toast.success('Camp archived.');
      await load();
    } catch (err) {
      toast.error(extractApiError(err));
    }
  };

  const openParticipants = async (camp: CampItem) => {
    setParticipantsCamp(camp);
    try {
      const { data } = await api.get(`/camps/${camp.id}/registrations`);
      setParticipants(data.registrations ?? []);
    } catch (err) {
      toast.error(extractApiError(err));
    }
  };

  const markAttendance = async (regId: number, status: 'attended' | 'cancelled') => {
    try {
      await api.patch(`/camps/registrations/${regId}`, { status });
      toast.success(`Participant marked ${status}.`);
      if (participantsCamp) await openParticipants(participantsCamp);
      await load();
    } catch (err) {
      toast.error(extractApiError(err));
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#1A1D21]">Manage Donation Camps</h1>
          <p className="text-sm text-[#5B6470] mt-1">
            Schedule drives, monitor seat capacity, and record donor attendance.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowCreate(!showCreate)}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#9B1C1C] hover:bg-[#7F1D1D] rounded-lg whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          Create camp
        </button>
      </div>

      {showCreate && (
        <form onSubmit={handleCreate} className="bg-white border border-neutral-200 rounded-xl p-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <input required placeholder="Camp title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="h-10 px-3 text-sm border border-neutral-200 rounded-lg" />
            <input required placeholder="Organizer" value={form.organizer} onChange={(e) => setForm({ ...form, organizer: e.target.value })} className="h-10 px-3 text-sm border border-neutral-200 rounded-lg" />
            <input required placeholder="Venue" value={form.venue} onChange={(e) => setForm({ ...form, venue: e.target.value })} className="h-10 px-3 text-sm border border-neutral-200 rounded-lg" />
            <input required placeholder="City" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} className="h-10 px-3 text-sm border border-neutral-200 rounded-lg" />
            <input required placeholder="Street address" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className="h-10 px-3 text-sm border border-neutral-200 rounded-lg" />
            <input type="number" min={1} required placeholder="Capacity" value={form.capacity} onChange={(e) => setForm({ ...form, capacity: Number(e.target.value) })} className="h-10 px-3 text-sm border border-neutral-200 rounded-lg tabular-nums" />
            <input type="date" required value={form.campDate} onChange={(e) => setForm({ ...form, campDate: e.target.value })} className="h-10 px-3 text-sm border border-neutral-200 rounded-lg" />
            <div className="grid grid-cols-2 gap-2">
              <input required placeholder="Start" value={form.startTime} onChange={(e) => setForm({ ...form, startTime: e.target.value })} className="h-10 px-3 text-sm border border-neutral-200 rounded-lg" />
              <input required placeholder="End" value={form.endTime} onChange={(e) => setForm({ ...form, endTime: e.target.value })} className="h-10 px-3 text-sm border border-neutral-200 rounded-lg" />
            </div>
          </div>
          <textarea required rows={3} placeholder="Description" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="w-full p-3 text-sm border border-neutral-200 rounded-lg" />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowCreate(false)} className="px-4 py-2 text-sm border border-neutral-200 rounded-lg">Cancel</button>
            <button type="submit" className="px-4 py-2 text-sm font-semibold text-white bg-[#9B1C1C] rounded-lg">Publish camp</button>
          </div>
        </form>
      )}

      <div className="bg-white border border-neutral-200 rounded-xl overflow-x-auto">
        <table className="w-full text-left border-collapse min-w-[700px]">
          <thead>
            <tr className="border-b border-neutral-200 bg-[#F8F9FA] text-xs font-medium text-[#5B6470]">
              <th className="py-3 px-4">Camp</th>
              <th className="py-3 px-4">Date</th>
              <th className="py-3 px-4">City</th>
              <th className="py-3 px-4">Registered</th>
              <th className="py-3 px-4">Status</th>
              <th className="py-3 px-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-200 text-sm">
            {loading && <tr><td colSpan={6} className="py-8 text-center text-[#5B6470]">Loading camps...</td></tr>}
            {!loading && camps.length === 0 && <tr><td colSpan={6} className="py-8 text-center text-[#5B6470]">No camps created yet.</td></tr>}
            {!loading && camps.map((c) => (
              <tr key={c.id}>
                <td className="py-3.5 px-4 font-medium text-[#1A1D21]">
                  {c.title}
                  {c.isSampleData && <span className="ml-2 text-xs font-normal text-amber-700">Sample</span>}
                </td>
                <td className="py-3.5 px-4 tabular-nums">{formatShortDate(c.campDate)}</td>
                <td className="py-3.5 px-4 text-[#5B6470]">{c.city}</td>
                <td className="py-3.5 px-4 font-mono tabular-nums">{c.registeredCount}/{c.capacity}</td>
                <td className="py-3.5 px-4">{formatLabel(c.status)}</td>
                <td className="py-3.5 px-4 text-right space-x-3 whitespace-nowrap">
                  <button type="button" onClick={() => openParticipants(c)} className="text-xs font-semibold text-[#9B1C1C] hover:underline">
                    Participants
                  </button>
                  {c.status !== 'archived' && (
                    <button type="button" onClick={() => archiveCamp(c.id)} className="text-xs text-[#5B6470] hover:underline">
                      Archive
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {participantsCamp && (
        <div className="bg-white border border-neutral-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-[#1A1D21]">Participants — {participantsCamp.title}</h2>
            <button type="button" onClick={() => setParticipantsCamp(null)} className="text-xs text-[#5B6470] hover:underline">Close</button>
          </div>
          {participants.length === 0 ? (
            <p className="text-sm text-[#5B6470]">No donors registered yet.</p>
          ) : (
            <div className="divide-y divide-neutral-200 text-sm">
              {participants.map((p) => (
                <div key={p.id} className="py-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-medium text-[#1A1D21]">{p.donorName}</span>{' '}
                    <span className="font-mono text-[#9B1C1C]">{p.bloodGroup}</span>{' '}
                    <span className="text-xs text-[#5B6470]">· {p.city} · {p.donorEmail}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-[#5B6470]">{formatLabel(p.status)}</span>
                    {p.status === 'registered' && (
                      <button
                        type="button"
                        onClick={() => markAttendance(p.id, 'attended')}
                        className="px-2.5 py-1 text-xs font-medium text-emerald-700 border border-emerald-200 rounded-lg"
                      >
                        Mark attended
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function AdminAnnouncementsView() {
  const toast = useToast();
  const [items, setItems] = useState<AnnouncementItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState({
    title: '',
    body: '',
    audience: 'all' as 'all' | 'donors' | 'seekers' | 'admins',
    status: 'published' as 'draft' | 'published',
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get('/communications/announcements');
      setItems(data.announcements ?? []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const submitAnnouncement = async (status: 'draft' | 'published') => {
    if (!form.title.trim() || form.body.trim().length < 10) {
      toast.error('Please enter a title and at least 10 characters of announcement text.');
      return;
    }
    try {
      await api.post('/communications/announcements', {
        title: form.title,
        body: form.body,
        audience: form.audience,
        status,
      });
      toast.success(status === 'published' ? 'Announcement published and users notified.' : 'Draft saved.');
      setForm({ title: '', body: '', audience: 'all', status: 'published' });
      await load();
    } catch (err) {
      toast.error(extractApiError(err));
    }
  };

  const archive = async (id: number) => {
    try {
      await api.delete(`/communications/announcements/${id}`);
      toast.success('Announcement archived.');
      await load();
    } catch (err) {
      toast.error(extractApiError(err));
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[#1A1D21]">Announcements</h1>
        <p className="text-sm text-[#5B6470] mt-1">
          Publish notices to donors, seekers, or everyone on the platform. Published items generate real notifications.
        </p>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submitAnnouncement('published');
        }}
        className="bg-white border border-neutral-200 rounded-xl p-6 space-y-4"
      >
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <input required placeholder="Announcement title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="sm:col-span-2 h-10 px-3 text-sm border border-neutral-200 rounded-lg" />
          <select value={form.audience} onChange={(e) => setForm({ ...form, audience: e.target.value as 'all' | 'donors' | 'seekers' | 'admins' })} className="h-10 px-3 text-sm border border-neutral-200 rounded-lg bg-white">
            <option value="all">Audience: Everyone</option>
            <option value="donors">Audience: Donors</option>
            <option value="seekers">Audience: Seekers</option>
            <option value="admins">Audience: Admins</option>
          </select>
        </div>
        <textarea required rows={3} placeholder="Write the announcement message..." value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} className="w-full p-3 text-sm border border-neutral-200 rounded-lg" />
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={() => void submitAnnouncement('draft')}
            className="px-4 py-2 text-sm border border-neutral-200 rounded-lg hover:bg-neutral-50"
          >
            Save draft
          </button>
          <button
            type="submit"
            className="px-4 py-2 text-sm font-semibold text-white bg-[#9B1C1C] hover:bg-[#7F1D1D] rounded-lg"
          >
            Publish &amp; notify
          </button>
        </div>
      </form>

      <div className="space-y-3">
        {loading && <div className="bg-white border border-neutral-200 rounded-xl p-6 text-sm text-[#5B6470]">Loading announcements...</div>}
        {!loading && items.map((a) => (
          <div key={a.id} className="bg-white border border-neutral-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
            <div>
              <div className="text-xs text-[#5B6470]">
                {formatLabel(a.audience)} · {formatLabel(a.status ?? 'draft')} · {formatShortDate(a.publishedAt ?? a.createdAt)}
                {a.isSampleData && <span className="ml-2 text-amber-700 font-medium">Sample Data</span>}
              </div>
              <h2 className="mt-1 text-base font-semibold text-[#1A1D21]">{a.title}</h2>
              <p className="mt-1 text-sm text-[#5B6470]">{a.body}</p>
            </div>
            {a.status !== 'archived' && (
              <button type="button" onClick={() => archive(a.id)} className="text-xs text-[#5B6470] hover:underline whitespace-nowrap self-start">
                Archive
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
