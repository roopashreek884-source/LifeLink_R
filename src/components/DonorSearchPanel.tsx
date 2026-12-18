import { useCallback, useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import { api } from '../services/api.ts';
import {
  BLOOD_GROUPS,
  getCompatibleDonorGroups,
  isBloodGroupCode,
} from '../shared/bloodCompatibility.ts';
import {
  extractApiError,
  formatLabel,
  formatShortDate,
  type DonorSearchItem,
} from '../types/lifelink.ts';

interface DonorSearchPanelProps {
  mode: 'public' | 'authenticated';
  compact?: boolean;
}

export function DonorSearchPanel({ mode, compact = false }: DonorSearchPanelProps) {
  const [bloodGroup, setBloodGroup] = useState<string>('');
  const [city, setCity] = useState<string>('');
  const [compatible, setCompatible] = useState<boolean>(true);
  const [donors, setDonors] = useState<DonorSearchItem[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [searched, setSearched] = useState<boolean>(false);

  const runSearch = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const endpoint = mode === 'public' ? '/public/donors' : '/donors/search';
      const { data } = await api.get(endpoint, {
        params: {
          ...(bloodGroup ? { bloodGroup } : {}),
          ...(city.trim() ? { city: city.trim() } : {}),
          compatible: compatible ? 'true' : 'false',
        },
      });
      setDonors(data.donors ?? []);
      setSearched(true);
    } catch (err) {
      setError(extractApiError(err));
    } finally {
      setLoading(false);
    }
  }, [bloodGroup, city, compatible, mode]);

  useEffect(() => {
    void runSearch();
  }, [runSearch]);

  const compatibleList =
    bloodGroup && compatible && isBloodGroupCode(bloodGroup)
      ? getCompatibleDonorGroups(bloodGroup)
      : null;

  return (
    <div className="space-y-5">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void runSearch();
        }}
        className="bg-white border border-neutral-200 rounded-xl p-5 grid grid-cols-1 md:grid-cols-12 gap-4 items-end"
      >
        <div className="md:col-span-3">
          <label htmlFor={`bg-${mode}`} className="block text-xs font-medium text-[#5B6470] mb-1.5">
            Required blood group
          </label>
          <select
            id={`bg-${mode}`}
            value={bloodGroup}
            onChange={(e) => setBloodGroup(e.target.value)}
            className="w-full h-10 px-3 text-sm bg-white border border-neutral-200 rounded-lg text-[#1A1D21]"
          >
            <option value="">All blood groups</option>
            {BLOOD_GROUPS.map((bg) => (
              <option key={bg.code} value={bg.code}>
                {bg.code}
              </option>
            ))}
          </select>
        </div>

        <div className="md:col-span-4">
          <label htmlFor={`city-${mode}`} className="block text-xs font-medium text-[#5B6470] mb-1.5">
            City or state
          </label>
          <input
            id={`city-${mode}`}
            type="text"
            value={city}
            onChange={(e) => setCity(e.target.value)}
            placeholder="e.g. Bengaluru, Chennai"
            className="w-full h-10 px-3 text-sm bg-white border border-neutral-200 rounded-lg text-[#1A1D21]"
          />
        </div>

        <div className="md:col-span-3 flex items-center h-10">
          <label className="inline-flex items-center gap-2 text-sm text-[#1A1D21] cursor-pointer">
            <input
              type="checkbox"
              checked={compatible}
              onChange={(e) => setCompatible(e.target.checked)}
              className="w-4 h-4 accent-[#9B1C1C] rounded"
            />
            <span>Include RBC-compatible</span>
          </label>
        </div>

        <div className="md:col-span-2">
          <button
            type="submit"
            className="w-full h-10 inline-flex items-center justify-center gap-2 px-4 text-sm font-medium text-white bg-[#9B1C1C] hover:bg-[#7F1D1D] rounded-lg transition-colors whitespace-nowrap"
          >
            <Search className="w-4 h-4" />
            Search
          </button>
        </div>
      </form>

      {compatibleList && (
        <p className="text-xs text-[#5B6470]">
          Showing donors RBC-compatible with <strong className="text-[#1A1D21]">{bloodGroup}</strong>:{' '}
          <span className="font-mono text-[#1A1D21]">{compatibleList.join(', ')}</span>. Only verified, available, consenting donors are listed; contact details remain protected.
        </p>
      )}

      {!compatibleList && (
        <p className="text-xs text-[#5B6470]">
          Privacy protection: Only verified, available donors who opted in to visibility consent appear here. Private phone numbers and addresses are never exposed publicly.
        </p>
      )}

      {error && (
        <div className="bg-white border border-red-200 rounded-xl p-4 text-sm text-[#9B1C1C]">
          {error}
        </div>
      )}

      <div className="bg-white border border-neutral-200 rounded-xl overflow-x-auto">
        <table className="w-full text-left border-collapse min-w-[600px]">
          <thead>
            <tr className="border-b border-neutral-200 text-xs font-medium text-[#5B6470] bg-[#F8F9FA]">
              <th className="py-3 px-4">Donor</th>
              <th className="py-3 px-4">Blood Group</th>
              <th className="py-3 px-4">Location</th>
              <th className="py-3 px-4">Availability</th>
              <th className="py-3 px-4">Verification</th>
              <th className="py-3 px-4 text-right">Last Donation</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-200 text-sm">
            {loading && (
              <tr>
                <td colSpan={6} className="py-8 px-4 text-center text-[#5B6470]">
                  Searching verified donor directory...
                </td>
              </tr>
            )}
            {!loading && searched && donors.length === 0 && (
              <tr>
                <td colSpan={6} className="py-8 px-4 text-center text-[#5B6470]">
                  No verified, consenting donors match those filters yet. Submit a blood request to alert compatible donors as they join.
                </td>
              </tr>
            )}
            {!loading &&
              donors.slice(0, compact ? 6 : 100).map((donor) => (
                <tr key={donor.id} className="hover:bg-neutral-50/70 transition-colors">
                  <td className="py-3.5 px-4 font-medium text-[#1A1D21]">
                    {donor.displayName}
                    {donor.isSampleData && (
                      <span className="ml-2 text-xs font-normal text-amber-700">Sample</span>
                    )}
                  </td>
                  <td className="py-3.5 px-4 font-mono font-semibold text-[#9B1C1C]">
                    {donor.bloodGroup}
                  </td>
                  <td className="py-3.5 px-4 text-[#5B6470]">
                    {donor.city}
                    {donor.state ? `, ${donor.state}` : ''}
                  </td>
                  <td className="py-3.5 px-4 text-[#1A1D21]">
                    {formatLabel(donor.availabilityStatus)}
                  </td>
                  <td className="py-3.5 px-4 text-emerald-700 font-medium">
                    {donor.isVerified ? 'Verified' : 'Pending'}
                  </td>
                  <td className="py-3.5 px-4 text-right text-[#5B6470] tabular-nums">
                    {formatShortDate(donor.lastDonationDate)}
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
