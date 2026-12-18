import { useEffect, useState } from 'react';
import { Megaphone } from 'lucide-react';
import { api } from '../services/api.ts';
import {
  extractApiError,
  formatLabel,
  formatShortDate,
  type AnnouncementItem,
} from '../types/lifelink.ts';

export function AnnouncementsView() {
  const [items, setItems] = useState<AnnouncementItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const { data } = await api.get('/communications/announcements');
        if (active) setItems(data.announcements ?? []);
      } catch (err) {
        if (active) setError(extractApiError(err));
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
        <h1 className="text-2xl font-bold tracking-tight text-[#1A1D21]">Announcements</h1>
        <p className="text-sm text-[#5B6470] mt-1">
          Official updates, reserve advisories, and camp notices published by LifeLink administrators.
        </p>
      </div>

      {loading && (
        <div className="bg-white border border-neutral-200 rounded-xl p-8 text-sm text-[#5B6470]">
          Loading announcements...
        </div>
      )}

      {!loading && error && (
        <div className="bg-white border border-red-200 rounded-xl p-6 text-sm text-[#9B1C1C]">
          {error}
        </div>
      )}

      {!loading && !error && items.length === 0 && (
        <div className="bg-white border border-neutral-200 rounded-xl p-10 text-center">
          <Megaphone className="w-6 h-6 text-neutral-400 mx-auto" />
          <h2 className="mt-3 text-base font-semibold text-[#1A1D21]">No active announcements</h2>
          <p className="mt-1 text-sm text-[#5B6470]">
            Published network advisories and donation drive notices will appear here.
          </p>
        </div>
      )}

      {!loading && !error && items.length > 0 && (
        <div className="space-y-4">
          {items.map((item) => (
            <article key={item.id} className="bg-white border border-neutral-200 rounded-xl p-6">
              <div className="flex flex-wrap items-center gap-2 text-xs text-[#5B6470]">
                <span>Audience: {formatLabel(item.audience)}</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{formatShortDate(item.publishedAt)}</span>
                {item.isSampleData && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-medium text-amber-700">Sample Data</span>
                  </>
                )}
              </div>
              <h2 className="mt-2 text-lg font-semibold text-[#1A1D21]">{item.title}</h2>
              <p className="mt-2 text-sm leading-relaxed text-[#5B6470] whitespace-pre-line">
                {item.body}
              </p>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
