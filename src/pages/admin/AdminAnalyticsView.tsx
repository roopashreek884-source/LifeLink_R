import { useCallback, useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  Line,
  LineChart,
} from 'recharts';
import { Download, FileText, Database, Trash2 } from 'lucide-react';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { api } from '../../services/api.ts';
import { useToast } from '../../context/ToastContext.tsx';
import { ConfirmDialog } from '../../components/ConfirmDialog.tsx';
import { extractApiError, formatLabel } from '../../types/lifelink.ts';

interface AnalyticsPayload {
  overview: {
    totalDonors: number;
    verifiedDonors: number;
    availableDonors: number;
    totalSeekers: number;
    activeRequests: number;
    fulfilledRequests: number;
    totalRequests: number;
    totalDonations: number;
    verifiedDonations: number;
    pendingDonations: number;
    verifiedUnitsDonated: number;
    upcomingCamps: number;
    availableInventoryUnits: number;
    expiringSoonUnits: number;
    lowStockGroups: string[];
    hasSampleData: boolean;
    sampleDonorCount: number;
  };
  bloodGroupDistribution: Array<{
    bloodGroup: string;
    donors: number;
    verifiedDonors: number;
    availableUnits: number;
    expiringSoonUnits: number;
  }>;
  requestStatusDistribution: Array<{ status: string; count: number }>;
  monthlyDonations: Array<{ month: string; donations: number; units: number }>;
}

export function AdminAnalyticsView() {
  const toast = useToast();
  const [data, setData] = useState<AnalyticsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sampleBusy, setSampleBusy] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get('/admin/analytics');
      setData(res.data);
    } catch (err) {
      setError(extractApiError(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const exportCsv = async (type: 'donors' | 'requests' | 'inventory' | 'donations') => {
    try {
      const res = await api.get(`/admin/reports/export?type=${type}`, {
        responseType: 'blob',
      });
      const url = URL.createObjectURL(res.data as Blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `lifelink-${type}-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast.success(`Exported ${type} CSV report.`);
    } catch (err) {
      toast.error(extractApiError(err));
    }
  };

  const exportPdfSummary = () => {
    if (!data) return;
    const doc = new jsPDF();
    doc.setFontSize(18);
    doc.setTextColor(155, 28, 28);
    doc.text('LifeLink — Operations Summary Report', 14, 20);
    doc.setFontSize(10);
    doc.setTextColor(91, 100, 112);
    doc.text(
      `Generated: ${new Date().toLocaleString()} | ${data.overview.hasSampleData ? 'Includes clearly marked sample data' : 'Operational records only'}`,
      14,
      27,
    );

    autoTable(doc, {
      startY: 34,
      head: [['Metric', 'Value']],
      body: [
        ['Total Registered Donors', String(data.overview.totalDonors)],
        ['Verified Donors', String(data.overview.verifiedDonors)],
        ['Registered Blood Seekers', String(data.overview.totalSeekers)],
        ['Active Blood Requests', String(data.overview.activeRequests)],
        ['Fulfilled Blood Requests', String(data.overview.fulfilledRequests)],
        ['Verified Donations', String(data.overview.verifiedDonations)],
        ['Verified Units Donated', String(data.overview.verifiedUnitsDonated)],
        ['Available Inventory Units', String(data.overview.availableInventoryUnits)],
        ['Expiring Within 14 Days (Units)', String(data.overview.expiringSoonUnits)],
        ['Upcoming Camps', String(data.overview.upcomingCamps)],
        ['Low-Stock Blood Groups', data.overview.lowStockGroups.join(', ') || 'None'],
      ],
      headStyles: { fillColor: [155, 28, 28] },
    });

    const nextY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 130;
    autoTable(doc, {
      startY: nextY + 10,
      head: [['Blood Group', 'Registered Donors', 'Verified Donors', 'Available Units', 'Expiring ≤ 14d']],
      body: data.bloodGroupDistribution.map((row) => [
        row.bloodGroup,
        String(row.donors),
        String(row.verifiedDonors),
        String(row.availableUnits),
        String(row.expiringSoonUnits),
      ]),
      headStyles: { fillColor: [26, 29, 33] },
    });

    doc.save(`lifelink-summary-${new Date().toISOString().slice(0, 10)}.pdf`);
    toast.success('PDF summary report downloaded.');
  };

  const loadSampleData = async () => {
    setSampleBusy(true);
    try {
      await api.post('/admin/sample-data/load');
      toast.success('Sample demonstration data loaded and flagged transparently.');
      await load();
    } catch (err) {
      toast.error(extractApiError(err));
    } finally {
      setSampleBusy(false);
    }
  };

  const clearSampleData = async () => {
    setSampleBusy(true);
    try {
      await api.delete('/admin/sample-data');
      toast.success('Sample data removed. Operational records remain intact.');
      setConfirmClear(false);
      await load();
    } catch (err) {
      toast.error(extractApiError(err));
    } finally {
      setSampleBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="bg-white border border-neutral-200 rounded-xl p-8 text-sm text-[#5B6470]">
        Loading live analytics from PostgreSQL...
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="bg-white border border-red-200 rounded-xl p-6 text-sm text-[#9B1C1C]">
        {error ?? 'Unable to load analytics.'}
      </div>
    );
  }

  const { overview } = data;

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#1A1D21]">
            Platform Analytics &amp; Reports
          </h1>
          <p className="text-sm text-[#5B6470] mt-1">
            Live SQL metrics across donors, blood requests, verified donations, camps, and inventory.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={exportPdfSummary}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#9B1C1C] hover:bg-[#7F1D1D] rounded-lg whitespace-nowrap"
          >
            <FileText className="w-3.5 h-3.5" />
            Export PDF
          </button>
          <button
            type="button"
            onClick={() => exportCsv('donors')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#1A1D21] bg-white border border-neutral-200 rounded-lg hover:bg-neutral-50 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Donors CSV
          </button>
          <button
            type="button"
            onClick={() => exportCsv('requests')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#1A1D21] bg-white border border-neutral-200 rounded-lg hover:bg-neutral-50 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Requests CSV
          </button>
          <button
            type="button"
            onClick={() => exportCsv('inventory')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#1A1D21] bg-white border border-neutral-200 rounded-lg hover:bg-neutral-50 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Inventory CSV
          </button>
        </div>
      </div>

      {/* Transparent Sample Data Control */}
      <div className="bg-white border border-neutral-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="text-sm text-[#5B6470]">
          {overview.hasSampleData ? (
            <span>
              <strong className="text-amber-800">Sample data active:</strong>{' '}
              {overview.sampleDonorCount} flagged demonstration donor record(s) are included alongside operational records.
            </span>
          ) : (
            <span>
              Showing <strong className="text-[#1A1D21]">operational records only</strong>. Optionally load clearly labeled sample data for academic demonstration.
            </span>
          )}
        </div>
        {overview.hasSampleData ? (
          <button
            type="button"
            disabled={sampleBusy}
            onClick={() => setConfirmClear(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#9B1C1C] border border-red-200 rounded-lg hover:bg-[#FDF2F2] whitespace-nowrap self-start"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Clear sample data
          </button>
        ) : (
          <button
            type="button"
            disabled={sampleBusy}
            onClick={loadSampleData}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#1A1D21] border border-neutral-200 rounded-lg hover:bg-neutral-50 whitespace-nowrap self-start disabled:opacity-60"
          >
            <Database className="w-3.5 h-3.5" />
            {sampleBusy ? 'Loading...' : 'Load sample demo data'}
          </button>
        )}
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-neutral-200 rounded-xl p-5">
          <div className="text-xs text-[#5B6470]">Registered Donors</div>
          <div className="mt-2 font-mono text-2xl font-semibold tabular-nums">{overview.totalDonors}</div>
          <div className="mt-1 text-xs text-emerald-700 tabular-nums">{overview.verifiedDonors} verified</div>
        </div>
        <div className="bg-white border border-neutral-200 rounded-xl p-5">
          <div className="text-xs text-[#5B6470]">Active Blood Requests</div>
          <div className="mt-2 font-mono text-2xl font-semibold text-[#9B1C1C] tabular-nums">{overview.activeRequests}</div>
          <div className="mt-1 text-xs text-[#5B6470] tabular-nums">{overview.fulfilledRequests} fulfilled</div>
        </div>
        <div className="bg-white border border-neutral-200 rounded-xl p-5">
          <div className="text-xs text-[#5B6470]">Available Blood Units</div>
          <div className="mt-2 font-mono text-2xl font-semibold tabular-nums">{overview.availableInventoryUnits}</div>
          <div className="mt-1 text-xs text-amber-700 tabular-nums">{overview.expiringSoonUnits} expiring ≤ 14 days</div>
        </div>
        <div className="bg-white border border-neutral-200 rounded-xl p-5">
          <div className="text-xs text-[#5B6470]">Verified Donations</div>
          <div className="mt-2 font-mono text-2xl font-semibold tabular-nums">{overview.verifiedDonations}</div>
          <div className="mt-1 text-xs text-[#5B6470] tabular-nums">{overview.pendingDonations} pending review</div>
        </div>
      </div>

      {overview.lowStockGroups.length > 0 && (
        <div className="bg-[#FDF2F2] border border-red-200 rounded-xl px-5 py-3 text-sm text-[#9B1C1C]">
          Low-stock alert (&lt; 10 units):{' '}
          <span className="font-mono font-semibold">{overview.lowStockGroups.join(', ')}</span>
        </div>
      )}

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-neutral-200 rounded-xl p-6">
          <h2 className="text-base font-semibold text-[#1A1D21]">Inventory &amp; Donors by Blood Group</h2>
          <p className="text-xs text-[#5B6470] mt-0.5">Available units vs. registered donors</p>
          <div className="mt-4 h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.bloodGroupDistribution}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" />
                <XAxis dataKey="bloodGroup" tick={{ fontSize: 12 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                <Tooltip />
                <Bar dataKey="availableUnits" name="Available Units" fill="#9B1C1C" radius={[4, 4, 0, 0]} />
                <Bar dataKey="donors" name="Registered Donors" fill="#64748B" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white border border-neutral-200 rounded-xl p-6">
          <h2 className="text-base font-semibold text-[#1A1D21]">Verified Donation Trend</h2>
          <p className="text-xs text-[#5B6470] mt-0.5">Monthly verified donation units</p>
          <div className="mt-4 h-72 w-full">
            {data.monthlyDonations.length === 0 ? (
              <div className="h-full flex items-center justify-center text-sm text-[#5B6470]">
                No verified donation history yet.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={data.monthlyDonations}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" />
                  <XAxis dataKey="month" tick={{ fontSize: 12 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                  <Tooltip />
                  <Line type="monotone" dataKey="units" name="Units Donated" stroke="#9B1C1C" strokeWidth={2} />
                </LineChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>

      {/* Request Status Breakdown */}
      <div className="bg-white border border-neutral-200 rounded-xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-[#1A1D21]">Blood Request Status Distribution</h2>
          <button
            type="button"
            onClick={() => exportCsv('donations')}
            className="text-xs font-medium text-[#9B1C1C] hover:underline"
          >
            Download Donations CSV →
          </button>
        </div>
        {data.requestStatusDistribution.length === 0 ? (
          <p className="mt-3 text-sm text-[#5B6470]">No blood requests logged yet.</p>
        ) : (
          <div className="mt-4 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {data.requestStatusDistribution.map((row) => (
              <div key={row.status} className="border border-neutral-200 rounded-lg p-3">
                <div className="text-xs text-[#5B6470]">{formatLabel(row.status)}</div>
                <div className="mt-1 font-mono text-xl font-semibold tabular-nums">{row.count}</div>
              </div>
            ))}
          </div>
        )}
      </div>

      <ConfirmDialog
        open={confirmClear}
        title="Remove sample demonstration data?"
        description="Only records marked as Sample Data will be deleted. All real operational user accounts, requests, donations, and inventory batches stay untouched."
        confirmLabel="Remove sample data"
        destructive
        busy={sampleBusy}
        onConfirm={clearSampleData}
        onCancel={() => setConfirmClear(false)}
      />
    </div>
  );
}
