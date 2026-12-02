import React, { useMemo } from "react";
import { OrbitLoader } from "./OrbitLoader";
import { CustomSelect } from "./CustomSelect";

interface SubmissionHeatmapProps {
  calendar: Record<string, number>;
  activeYears: number[];
  selectedYear: number | "current";
  onYearChange: (year: number | "current") => void;
  totalActiveDaysOverride?: number;
  maxStreakOverride?: number;
  loading?: boolean;
  title?: string;
  unitLabel?: string;
}

const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function toIsoDate(d: Date): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function computeStreak(datesIso: string[]): number {
  if (datesIso.length === 0) return 0;
  const sorted = [...new Set(datesIso)].sort();
  let longest = 1;
  let run = 1;
  for (let i = 1; i < sorted.length; i++) {
    const prev = Date.parse(sorted[i - 1] + "T00:00:00Z");
    const curr = Date.parse(sorted[i] + "T00:00:00Z");
    if (Math.round((curr - prev) / 86400000) === 1) {
      run++;
      if (run > longest) longest = run;
    } else {
      run = 1;
    }
  }
  return longest;
}

function getCellColor(count: number): string {
  if (count <= 0) return "bg-slate-200/90 dark:bg-[#1f273b]";
  if (count === 1) return "bg-[#9be9a8] dark:bg-[#0e4429]";
  if (count <= 3) return "bg-[#40c463] dark:bg-[#006d32]";
  if (count <= 6) return "bg-[#30a14e] dark:bg-[#26a641]";
  return "bg-[#216e39] dark:bg-[#39d353]";
}

export const SubmissionHeatmap: React.FC<SubmissionHeatmapProps> = ({
  calendar,
  activeYears,
  selectedYear,
  onYearChange,
  totalActiveDaysOverride,
  maxStreakOverride,
  loading = false,
  title,
  unitLabel = "submissions",
}) => {
  const { monthBlocks, totalSubmissions, activeDays, maxStreak } = useMemo(() => {
    const now = new Date();
    const todayUtc = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));

    let rangeStart: Date;
    let rangeEnd: Date;
    if (selectedYear === "current") {
      rangeEnd = todayUtc;
      rangeStart = new Date(Date.UTC(todayUtc.getUTCFullYear() - 1, todayUtc.getUTCMonth(), todayUtc.getUTCDate()));
      rangeStart.setUTCDate(rangeStart.getUTCDate() + 1);
    } else {
      rangeStart = new Date(Date.UTC(selectedYear, 0, 1));
      rangeEnd = new Date(Date.UTC(selectedYear, 11, 31));
    }

    // Build ordered list of (year, month) slices covering rangeStart..rangeEnd
    const blocks: { key: string; label: string; weeks: { date: string | null; count: number }[][] }[] = [];
    let cursor = new Date(Date.UTC(rangeStart.getUTCFullYear(), rangeStart.getUTCMonth(), 1));
    const endMonth = new Date(Date.UTC(rangeEnd.getUTCFullYear(), rangeEnd.getUTCMonth(), 1));

    let subSum = 0;
    const activeDatesInWindow: string[] = [];

    while (cursor <= endMonth) {
      const y = cursor.getUTCFullYear();
      const m = cursor.getUTCMonth();
      const firstOfMonth = new Date(Date.UTC(y, m, 1));
      const lastOfMonth = new Date(Date.UTC(y, m + 1, 0));

      const sliceStart = firstOfMonth < rangeStart ? rangeStart : firstOfMonth;
      const sliceEnd = lastOfMonth > rangeEnd ? rangeEnd : lastOfMonth;

      const startDow = sliceStart.getUTCDay(); // 0=Sun..6=Sat
      const gridDays: { date: string | null; count: number }[] = [];
      for (let i = 0; i < startDow; i++) {
        gridDays.push({ date: null, count: 0 });
      }

      const d = new Date(sliceStart);
      while (d <= sliceEnd) {
        const iso = toIsoDate(d);
        const cnt = calendar[iso] || 0;
        if (cnt > 0) {
          subSum += cnt;
          activeDatesInWindow.push(iso);
        }
        gridDays.push({ date: iso, count: cnt });
        d.setUTCDate(d.getUTCDate() + 1);
      }

      while (gridDays.length % 7 !== 0) {
        gridDays.push({ date: null, count: 0 });
      }

      const weeks: { date: string | null; count: number }[][] = [];
      for (let i = 0; i < gridDays.length; i += 7) {
        weeks.push(gridDays.slice(i, i + 7));
      }

      blocks.push({
        key: `${y}-${m}`,
        label: MONTH_NAMES[m],
        weeks,
      });

      cursor = new Date(Date.UTC(y, m + 1, 1));
    }

    return {
      monthBlocks: blocks,
      totalSubmissions: subSum,
      activeDays: totalActiveDaysOverride ?? activeDatesInWindow.length,
      maxStreak: maxStreakOverride ?? computeStreak(activeDatesInWindow),
    };
  }, [calendar, selectedYear, totalActiveDaysOverride, maxStreakOverride]);

  return (
    <div className="rounded-2xl bg-surface/85 p-6">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          {title && <div className="mb-1 text-xs font-semibold uppercase tracking-wider text-text-muted">{title}</div>}
          <div className="flex items-baseline gap-2">
            <span className="font-mono text-xl font-bold text-text-main">{totalSubmissions}</span>
            <span className="text-sm text-text-muted">
              {unitLabel} {selectedYear === "current" ? "in the past one year" : `in ${selectedYear}`}
            </span>
          </div>
          <div className="mt-1 flex flex-wrap gap-4 text-xs text-text-muted">
            <span>
              Total active days: <strong className="font-mono text-text-main">{activeDays}</strong>
            </span>
            <span>
              All-time max streak: <strong className="font-mono text-text-main">{maxStreak}</strong>
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {loading && <OrbitLoader size="sm" />}
          <CustomSelect
            ariaLabel="Select heatmap year"
            value={selectedYear === "current" ? "current" : String(selectedYear)}
            onChange={(v) => onYearChange(v === "current" ? "current" : Number(v))}
            options={[
              { value: "current", label: "Current" },
              ...activeYears.map((yr) => ({ value: String(yr), label: String(yr) })),
            ]}
            className="py-1.5"
          />
        </div>
      </div>

      <div className="flex justify-center overflow-x-auto pb-1">
        <div className="inline-flex items-start justify-center gap-2.5">
          {monthBlocks.map((mb) => (
            <div key={mb.key} className="flex flex-col items-center">
              <div className="flex gap-[3px]">
                {mb.weeks.map((week, wIdx) => (
                  <div key={wIdx} className="flex flex-col gap-[3px]">
                    {week.map((cell, dIdx) =>
                      cell.date ? (
                        <div
                          key={cell.date}
                          title={`${cell.count} ${unitLabel} on ${cell.date}`}
                          className={`h-[11px] w-[11px] rounded-[2px] ${getCellColor(cell.count)}`}
                        />
                      ) : (
                        <div key={`pad-${wIdx}-${dIdx}`} className="h-[11px] w-[11px] opacity-0" />
                      )
                    )}
                  </div>
                ))}
              </div>
              <span className="mt-2 text-[11px] font-medium text-text-muted">{mb.label}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="mt-3 flex items-center justify-end gap-1.5 text-[11px] text-text-muted">
        <span>Less</span>
        {[0, 1, 2, 4, 7].map((sample) => (
          <span
            key={sample}
            className={`inline-block h-[10px] w-[10px] rounded-[2px] ${getCellColor(sample)}`}
          />
        ))}
        <span>More</span>
      </div>
    </div>
  );
};
