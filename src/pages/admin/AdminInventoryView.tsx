import { useCallback, useEffect, useState } from 'react';
import { History, Plus } from 'lucide-react';
import { api } from '../../services/api.ts';
import { useToast } from '../../context/ToastContext.tsx';
import { BLOOD_GROUPS } from '../../shared/bloodCompatibility.ts';
import {
  extractApiError,
  formatLabel,
  formatShortDate,
  type InventoryBatchItem,
  type InventorySummaryItem,
} from '../../types/lifelink.ts';

interface TxRow {
  id: number;
  transactionType: string;
  unitsDelta: number;
  balanceAfter: number;
  reason: string;
  performedByName: string;
  createdAt: string;
}

export function AdminInventoryView() {
  const toast = useToast();
  const [summary, setSummary] = useState<InventorySummaryItem[]>([]);
  const [batches, setBatches] = useState<InventoryBatchItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({
    bloodGroupCode: 'O+',
    componentType: 'packed_rbc',
    unitsAvailable: 5,
    collectionDate: new Date().toISOString().slice(0, 10),
    expiryDate: new Date(Date.now() + 35 * 86400000).toISOString().slice(0, 10),
    storageLocation: 'Cold Storage Unit A-01',
    reason: 'Verified intake batch',
  });
  const [adjustTarget, setAdjustTarget] = useState<InventoryBatchItem | null>(null);
  const [adjustForm, setAdjustForm] = useState({
    transactionType: 'out' as 'in' | 'out' | 'adjustment' | 'expired',
    units: 1,
    reason: '',
  });
  const [txBatchId, setTxBatchId] = useState<number | null>(null);
  const [txRows, setTxRows] = useState<TxRow[]>([]);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get('/inventory');
      setSummary(data.summary ?? []);
      setBatches(data.batches ?? []);
    } catch (err) {
      toast.error(extractApiError(err));
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleAddBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api.post('/inventory', form);
      toast.success('Inventory batch added with audit trail entry.');
      setShowAdd(false);
      await load();
    } catch (err) {
      toast.error(extractApiError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustTarget) return;
    setBusy(true);
    try {
      await api.post(`/inventory/${adjustTarget.id}/adjust`, adjustForm);
      toast.success('Inventory balance updated.');
      setAdjustTarget(null);
      setAdjustForm({ transactionType: 'out', units: 1, reason: '' });
      await load();
    } catch (err) {
      toast.error(extractApiError(err));
    } finally {
      setBusy(false);
    }
  };

  const viewTransactions = async (batchId: number) => {
    setTxBatchId(batchId);
    try {
      const { data } = await api.get(`/inventory/${batchId}/transactions`);
      setTxRows(data.transactions ?? []);
    } catch (err) {
      toast.error(extractApiError(err));
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#1A1D21]">Blood Inventory</h1>
          <p className="text-sm text-[#5B6470] mt-1">
            Validated stock batches prevent negative deductions and log every mutation to an audit trail.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowAdd(!showAdd)}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#9B1C1C] hover:bg-[#7F1D1D] rounded-lg whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          Add stock batch
        </button>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3">
        {summary.map((item) => (
          <div
            key={item.bloodGroup}
            className={`border rounded-xl p-3 text-center bg-white ${
              item.isLowStock ? 'border-red-200' : 'border-neutral-200'
            }`}
          >
            <div className="font-mono text-sm font-semibold text-[#9B1C1C]">{item.bloodGroup}</div>
            <div className="mt-1 font-mono text-xl font-semibold tabular-nums">{item.availableUnits}</div>
            <div className={`text-[11px] ${item.isLowStock ? 'text-[#9B1C1C] font-medium' : 'text-[#5B6470]'}`}>
              {item.isLowStock ? 'Low stock' : `${item.expiringSoonUnits} exp ≤14d`}
            </div>
          </div>
        ))}
      </div>

      {showAdd && (
        <form onSubmit={handleAddBatch} className="bg-white border border-neutral-200 rounded-xl p-6 space-y-4">
          <h2 className="text-base font-semibold text-[#1A1D21]">Add Verified Inventory Batch</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#5B6470] mb-1">Blood group</label>
              <select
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
              <label className="block text-xs font-medium text-[#5B6470] mb-1">Component</label>
              <select
                value={form.componentType}
                onChange={(e) => setForm({ ...form, componentType: e.target.value })}
                className="w-full h-10 px-3 text-sm border border-neutral-200 rounded-lg bg-white"
              >
                <option value="whole_blood">Whole Blood</option>
                <option value="packed_rbc">Packed RBC</option>
                <option value="platelets">Platelets</option>
                <option value="plasma">Plasma</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5B6470] mb-1">Units</label>
              <input
                type="number"
                min={1}
                required
                value={form.unitsAvailable}
                onChange={(e) => setForm({ ...form, unitsAvailable: Number(e.target.value) })}
                className="w-full h-10 px-3 text-sm border border-neutral-200 rounded-lg tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5B6470] mb-1">Collection date</label>
              <input
                type="date"
                required
                value={form.collectionDate}
                onChange={(e) => setForm({ ...form, collectionDate: e.target.value })}
                className="w-full h-10 px-3 text-sm border border-neutral-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5B6470] mb-1">Expiry date</label>
              <input
                type="date"
                required
                value={form.expiryDate}
                onChange={(e) => setForm({ ...form, expiryDate: e.target.value })}
                className="w-full h-10 px-3 text-sm border border-neutral-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5B6470] mb-1">Storage location</label>
              <input
                required
                value={form.storageLocation}
                onChange={(e) => setForm({ ...form, storageLocation: e.target.value })}
                className="w-full h-10 px-3 text-sm border border-neutral-200 rounded-lg"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#5B6470] mb-1">Audit reason</label>
            <input
              required
              value={form.reason}
              onChange={(e) => setForm({ ...form, reason: e.target.value })}
              className="w-full h-10 px-3 text-sm border border-neutral-200 rounded-lg"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowAdd(false)} className="px-4 py-2 text-sm border border-neutral-200 rounded-lg">
              Cancel
            </button>
            <button type="submit" disabled={busy} className="px-4 py-2 text-sm font-semibold text-white bg-[#9B1C1C] rounded-lg">
              Save batch
            </button>
          </div>
        </form>
      )}

      {adjustTarget && (
        <form onSubmit={handleAdjust} className="bg-white border border-red-200 rounded-xl p-6 space-y-4">
          <h2 className="text-base font-semibold text-[#1A1D21]">
            Adjust Batch #{adjustTarget.id} ({adjustTarget.bloodGroup} · {adjustTarget.unitsAvailable} units available)
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <select
              value={adjustForm.transactionType}
              onChange={(e) =>
                setAdjustForm({ ...adjustForm, transactionType: e.target.value as 'in' | 'out' | 'adjustment' | 'expired' })
              }
              className="h-10 px-3 text-sm border border-neutral-200 rounded-lg bg-white"
            >
              <option value="out">Deduct / Dispatch (out)</option>
              <option value="in">Add Stock (in)</option>
              <option value="expired">Mark Expired (out)</option>
              <option value="adjustment">Set Exact Count (adjustment)</option>
            </select>
            <input
              type="number"
              min={1}
              required
              value={adjustForm.units}
              onChange={(e) => setAdjustForm({ ...adjustForm, units: Number(e.target.value) })}
              className="h-10 px-3 text-sm border border-neutral-200 rounded-lg tabular-nums"
            />
            <input
              required
              placeholder="Required reason for audit trail"
              value={adjustForm.reason}
              onChange={(e) => setAdjustForm({ ...adjustForm, reason: e.target.value })}
              className="h-10 px-3 text-sm border border-neutral-200 rounded-lg"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setAdjustTarget(null)} className="px-4 py-2 text-sm border border-neutral-200 rounded-lg">
              Cancel
            </button>
            <button type="submit" disabled={busy} className="px-4 py-2 text-sm font-semibold text-white bg-[#9B1C1C] rounded-lg">
              Apply adjustment
            </button>
          </div>
        </form>
      )}

      <div className="bg-white border border-neutral-200 rounded-xl overflow-x-auto">
        <table className="w-full text-left border-collapse min-w-[740px]">
          <thead>
            <tr className="border-b border-neutral-200 bg-[#F8F9FA] text-xs font-medium text-[#5B6470]">
              <th className="py-3 px-4">Batch</th>
              <th className="py-3 px-4">Group</th>
              <th className="py-3 px-4">Component</th>
              <th className="py-3 px-4">Units</th>
              <th className="py-3 px-4">Expiry</th>
              <th className="py-3 px-4">Storage</th>
              <th className="py-3 px-4">Status</th>
              <th className="py-3 px-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-200 text-sm">
            {loading && (
              <tr>
                <td colSpan={8} className="py-8 text-center text-[#5B6470]">Loading inventory...</td>
              </tr>
            )}
            {!loading && batches.length === 0 && (
              <tr>
                <td colSpan={8} className="py-8 text-center text-[#5B6470]">No inventory batches recorded yet.</td>
              </tr>
            )}
            {!loading &&
              batches.map((b) => (
                <tr key={b.id}>
                  <td className="py-3.5 px-4 font-mono text-[#5B6470]">
                    #{b.id}
                    {b.isSampleData && <span className="ml-1.5 text-[11px] font-sans text-amber-700">Sample</span>}
                  </td>
                  <td className="py-3.5 px-4 font-mono font-semibold text-[#9B1C1C]">{b.bloodGroup}</td>
                  <td className="py-3.5 px-4">{formatLabel(b.componentType)}</td>
                  <td className="py-3.5 px-4 font-mono font-semibold tabular-nums">{b.unitsAvailable}</td>
                  <td className="py-3.5 px-4 tabular-nums">{formatShortDate(b.expiryDate)}</td>
                  <td className="py-3.5 px-4 text-[#5B6470]">{b.storageLocation}</td>
                  <td className="py-3.5 px-4 font-medium">{formatLabel(b.status)}</td>
                  <td className="py-3.5 px-4 text-right space-x-3 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => setAdjustTarget(b)}
                      className="text-xs font-semibold text-[#9B1C1C] hover:underline"
                    >
                      Adjust
                    </button>
                    <button
                      type="button"
                      onClick={() => viewTransactions(b.id)}
                      className="inline-flex items-center gap-1 text-xs text-[#5B6470] hover:underline"
                    >
                      <History className="w-3.5 h-3.5" />
                      Log
                    </button>
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>

      {txBatchId && (
        <div className="bg-white border border-neutral-200 rounded-xl p-6 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-[#1A1D21]">Audit Trail — Batch #{txBatchId}</h2>
            <button type="button" onClick={() => setTxBatchId(null)} className="text-xs font-medium text-[#5B6470] hover:underline">
              Close
            </button>
          </div>
          {txRows.length === 0 ? (
            <p className="text-sm text-[#5B6470]">No transactions logged for this batch.</p>
          ) : (
            <div className="divide-y divide-neutral-200 text-sm">
              {txRows.map((tx) => (
                <div key={tx.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-medium text-[#1A1D21]">{formatLabel(tx.transactionType)}</span>{' '}
                    <span className={`font-mono font-semibold ${tx.unitsDelta >= 0 ? 'text-emerald-700' : 'text-[#9B1C1C]'}`}>
                      {tx.unitsDelta >= 0 ? `+${tx.unitsDelta}` : tx.unitsDelta}
                    </span>{' '}
                    <span className="text-[#5B6470]">→ balance {tx.balanceAfter}</span>
                    <div className="text-xs text-[#5B6470]">{tx.reason}</div>
                  </div>
                  <div className="text-xs text-[#5B6470] tabular-nums">
                    {tx.performedByName} · {formatShortDate(tx.createdAt)}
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
