import React, { useMemo } from 'react';
import { Award, Banknote, CalendarCheck2, CheckCircle2 } from 'lucide-react';
import { CampusEvent, EventTracking } from '../types/evegallery';
import { computeCampusStats } from '../utils/statsAndBackup';

interface CampusStatsStripProps {
  events: CampusEvent[];
  trackingMap: Record<string, EventTracking>;
  title?: string;
}

export const CampusStatsStrip: React.FC<CampusStatsStripProps> = ({
  events,
  trackingMap,
  title = 'Personal Campus Stats',
}) => {
  const stats = useMemo(
    () => computeCampusStats(events, trackingMap),
    [events, trackingMap]
  );

  const items = [
    {
      label: 'Events Attended',
      value: String(stats.attendedCount),
      accent: 'text-[#F59E0B]',
      Icon: CheckCircle2,
    },
    {
      label: 'Events Registered',
      value: String(stats.registeredCount),
      accent: 'text-[#10B981]',
      Icon: CalendarCheck2,
    },
    {
      label: 'Total Fees Spent (NRs)',
      value: `NRs. ${stats.totalFeesNRs.toLocaleString()}`,
      accent: 'text-[#F43F5E]',
      Icon: Banknote,
    },
    {
      label: 'Top Club',
      value: stats.topClub ? `${stats.topClub}` : 'None yet',
      sub: stats.topClub ? `${stats.topClubCount} event${stats.topClubCount === 1 ? '' : 's'}` : undefined,
      accent: 'text-[#F4F4F6]',
      Icon: Award,
    },
  ];

  return (
    <section
      aria-label={title}
      className="bg-[#131318] border border-[#262630] rounded-2xl p-4 sm:p-5 space-y-3"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-mona text-base sm:text-lg font-bold tracking-[-0.02em] text-[#F4F4F6]">
          {title}
        </h2>
        <span className="text-[11px] text-[#71717A]">
          Free &amp; --- entries excluded from NRs total
        </span>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {items.map((item) => {
          const Icon = item.Icon;
          return (
            <div
              key={item.label}
              className="bg-[#0A0A0C] border border-[#262630] rounded-2xl p-3.5 space-y-1 min-w-0"
            >
              <div className="flex items-center gap-1.5 text-xs text-[#A1A1AA]">
                <Icon className={`w-3.5 h-3.5 shrink-0 ${item.accent}`} />
                <span className="truncate">{item.label}</span>
              </div>
              <div
                className={`font-mona text-xl sm:text-2xl font-bold tracking-[-0.02em] tabular-nums truncate ${item.accent}`}
                title={item.value}
              >
                {item.value}
              </div>
              {item.sub && (
                <div className="text-[11px] text-[#71717A] tabular-nums">{item.sub}</div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
};
