import {
  roundPct,
  type PhaseStatus,
  type SessionMode,
  type SessionStatus,
} from "./timer";

export type StatsPeriod = "day" | "week" | "month" | "year";

export const STATS_PERIODS = ["day", "week", "month", "year"] as const;

export interface StatsSessionRecord {
  id: string;
  mode: SessionMode;
  status: SessionStatus;
  focusDurationSec: number;
  focusElapsedSec: number;
  focusStatus: PhaseStatus;
  focusProgressPct: number;
  relaxDurationSec: number;
  relaxElapsedSec: number;
  relaxStatus: PhaseStatus;
  relaxProgressPct: number;
  startedAt: Date | string;
  endedAt: Date | string | null;
  batchId?: string | null;
  batchOrder?: number | null;
  batchSize?: number | null;
}

export interface PeriodRange {
  start: Date;
  end: Date;
  dateKey: string;
  label: string;
}

export interface StatsSummary {
  totalSessions: number;
  completedSessions: number;
  incompleteSessions: number;
  inProgressSessions: number;
  completionRatePct: number;
  totalFocusSeconds: number;
  totalRelaxSeconds: number;
  totalFocusMinutes: number;
  totalRelaxMinutes: number;
}

export interface StatsChartPoint {
  key: string;
  label: string;
  totalSessions: number;
  completedSessions: number;
  incompleteSessions: number;
  focusMinutes: number;
  relaxMinutes: number;
}

export interface StatsPayload {
  period: StatsPeriod;
  date: string;
  range: {
    start: string;
    end: string;
    label: string;
  };
  summary: StatsSummary;
  chart: StatsChartPoint[];
  sessions: StatsSessionRecord[];
}

const DATE_KEY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const WEEKDAY_LABELS = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"] as const;

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

function secondsToMinutes(seconds: number): number {
  return Math.round((seconds / 60) * 10) / 10;
}

export function isStatsPeriod(value: string): value is StatsPeriod {
  return (STATS_PERIODS as readonly string[]).includes(value);
}

export function formatDateKeyUTC(date: Date): string {
  return `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())}`;
}

export function parseDateParam(
  dateStr?: string | null,
  fallbackNow?: Date,
): Date | null {
  if (dateStr === undefined || dateStr === null || dateStr.trim() === "") {
    const now = fallbackNow ?? new Date();
    return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  }

  const trimmed = dateStr.trim();
  const match = DATE_KEY_PATTERN.exec(trimmed);
  if (!match) {
    return null;
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }

  const candidate = new Date(Date.UTC(year, month - 1, day));
  if (
    candidate.getUTCFullYear() !== year ||
    candidate.getUTCMonth() !== month - 1 ||
    candidate.getUTCDate() !== day
  ) {
    return null;
  }

  return candidate;
}

export function getPeriodRange(
  period: StatsPeriod,
  anchorDate: Date,
): PeriodRange {
  const year = anchorDate.getUTCFullYear();
  const month = anchorDate.getUTCMonth();
  const day = anchorDate.getUTCDate();
  const dateKey = formatDateKeyUTC(new Date(Date.UTC(year, month, day)));

  if (period === "day") {
    const start = new Date(Date.UTC(year, month, day));
    const end = new Date(Date.UTC(year, month, day + 1));
    return {
      start,
      end,
      dateKey,
      label: `${pad2(day)}/${pad2(month + 1)}/${year}`,
    };
  }

  if (period === "week") {
    const dayOfWeek = new Date(Date.UTC(year, month, day)).getUTCDay();
    const dayOffset = (dayOfWeek + 6) % 7; // Monday = 0, Sunday = 6
    const start = new Date(Date.UTC(year, month, day - dayOffset));
    const end = new Date(
      Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate() + 7),
    );
    const weekLastDay = new Date(
      Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate() + 6),
    );
    const startLabel = `${pad2(start.getUTCDate())}/${pad2(start.getUTCMonth() + 1)}`;
    const endLabel = `${pad2(weekLastDay.getUTCDate())}/${pad2(weekLastDay.getUTCMonth() + 1)}/${weekLastDay.getUTCFullYear()}`;
    return {
      start,
      end,
      dateKey,
      label: `${startLabel} - ${endLabel}`,
    };
  }

  if (period === "month") {
    const start = new Date(Date.UTC(year, month, 1));
    const end = new Date(Date.UTC(year, month + 1, 1));
    return {
      start,
      end,
      dateKey,
      label: `Tháng ${pad2(month + 1)}/${year}`,
    };
  }

  // year
  const start = new Date(Date.UTC(year, 0, 1));
  const end = new Date(Date.UTC(year + 1, 0, 1));
  return {
    start,
    end,
    dateKey,
    label: `Năm ${year}`,
  };
}

export function shiftAnchorDate(
  period: StatsPeriod,
  dateKey: string,
  offset: number,
): string {
  const anchor = parseDateParam(dateKey);
  if (!anchor) {
    throw new Error(`Invalid date key: ${dateKey}`);
  }

  const year = anchor.getUTCFullYear();
  const month = anchor.getUTCMonth();
  const day = anchor.getUTCDate();

  if (period === "day") {
    return formatDateKeyUTC(new Date(Date.UTC(year, month, day + offset)));
  }
  if (period === "week") {
    return formatDateKeyUTC(new Date(Date.UTC(year, month, day + offset * 7)));
  }
  if (period === "month") {
    const targetMonth = new Date(Date.UTC(year, month + offset, 1));
    const maxDay = new Date(
      Date.UTC(targetMonth.getUTCFullYear(), targetMonth.getUTCMonth() + 1, 0),
    ).getUTCDate();
    return formatDateKeyUTC(
      new Date(
        Date.UTC(
          targetMonth.getUTCFullYear(),
          targetMonth.getUTCMonth(),
          Math.min(day, maxDay),
        ),
      ),
    );
  }

  // year
  const targetYear = year + offset;
  const maxDay = new Date(Date.UTC(targetYear, month + 1, 0)).getUTCDate();
  return formatDateKeyUTC(new Date(Date.UTC(targetYear, month, Math.min(day, maxDay))));
}

interface InternalBucket {
  key: string;
  label: string;
  totalSessions: number;
  completedSessions: number;
  incompleteSessions: number;
  focusSeconds: number;
  relaxSeconds: number;
}

function createBuckets(period: StatsPeriod, range: PeriodRange): InternalBucket[] {
  const buckets: InternalBucket[] = [];

  if (period === "day") {
    for (let hour = 0; hour < 24; hour++) {
      const hh = pad2(hour);
      buckets.push({
        key: hh,
        label: `${hh}:00`,
        totalSessions: 0,
        completedSessions: 0,
        incompleteSessions: 0,
        focusSeconds: 0,
        relaxSeconds: 0,
      });
    }
    return buckets;
  }

  if (period === "week") {
    for (let idx = 0; idx < 7; idx++) {
      const d = new Date(
        Date.UTC(
          range.start.getUTCFullYear(),
          range.start.getUTCMonth(),
          range.start.getUTCDate() + idx,
        ),
      );
      buckets.push({
        key: formatDateKeyUTC(d),
        label: WEEKDAY_LABELS[idx],
        totalSessions: 0,
        completedSessions: 0,
        incompleteSessions: 0,
        focusSeconds: 0,
        relaxSeconds: 0,
      });
    }
    return buckets;
  }

  if (period === "month") {
    const year = range.start.getUTCFullYear();
    const month = range.start.getUTCMonth();
    const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    for (let dayNum = 1; dayNum <= daysInMonth; dayNum++) {
      const dd = pad2(dayNum);
      buckets.push({
        key: formatDateKeyUTC(new Date(Date.UTC(year, month, dayNum))),
        label: dd,
        totalSessions: 0,
        completedSessions: 0,
        incompleteSessions: 0,
        focusSeconds: 0,
        relaxSeconds: 0,
      });
    }
    return buckets;
  }

  // year
  const year = range.start.getUTCFullYear();
  for (let monthIdx = 0; monthIdx < 12; monthIdx++) {
    const monthNum = monthIdx + 1;
    buckets.push({
      key: `${year}-${pad2(monthNum)}`,
      label: `T${monthNum}`,
      totalSessions: 0,
      completedSessions: 0,
      incompleteSessions: 0,
      focusSeconds: 0,
      relaxSeconds: 0,
    });
  }
  return buckets;
}

function getBucketIndex(
  period: StatsPeriod,
  startedAt: Date,
  rangeStart: Date,
): number {
  if (period === "day") {
    return startedAt.getUTCHours();
  }
  if (period === "week") {
    const diffMs =
      Date.UTC(
        startedAt.getUTCFullYear(),
        startedAt.getUTCMonth(),
        startedAt.getUTCDate(),
      ) - rangeStart.getTime();
    return Math.floor(diffMs / 86_400_000);
  }
  if (period === "month") {
    return startedAt.getUTCDate() - 1;
  }
  return startedAt.getUTCMonth();
}

export function aggregateSessionStats(
  sessions: readonly StatsSessionRecord[],
  period: StatsPeriod,
  anchorDate: Date,
): StatsPayload {
  const range = getPeriodRange(period, anchorDate);
  const startMs = range.start.getTime();
  const endMs = range.end.getTime();

  const filtered = sessions
    .map((session) => ({
      session,
      startedAtDate:
        session.startedAt instanceof Date
          ? session.startedAt
          : new Date(session.startedAt),
    }))
    .filter(({ startedAtDate }) => {
      const ms = startedAtDate.getTime();
      return !Number.isNaN(ms) && ms >= startMs && ms < endMs;
    })
    .sort((a, b) => b.startedAtDate.getTime() - a.startedAtDate.getTime());

  const buckets = createBuckets(period, range);

  let completedSessions = 0;
  let incompleteSessions = 0;
  let inProgressSessions = 0;
  let totalFocusSeconds = 0;
  let totalRelaxSeconds = 0;

  for (const { session, startedAtDate } of filtered) {
    const focusSec = Math.max(0, session.focusElapsedSec);
    const relaxSec = Math.max(0, session.relaxElapsedSec);

    totalFocusSeconds += focusSec;
    totalRelaxSeconds += relaxSec;

    if (session.status === "COMPLETED") {
      completedSessions += 1;
    } else if (session.status === "INCOMPLETE") {
      incompleteSessions += 1;
    } else {
      inProgressSessions += 1;
    }

    const bucketIndex = getBucketIndex(period, startedAtDate, range.start);
    const bucket = buckets[bucketIndex];
    if (bucket) {
      bucket.totalSessions += 1;
      if (session.status === "COMPLETED") {
        bucket.completedSessions += 1;
      } else if (session.status === "INCOMPLETE") {
        bucket.incompleteSessions += 1;
      }
      bucket.focusSeconds += focusSec;
      bucket.relaxSeconds += relaxSec;
    }
  }

  const totalSessions = filtered.length;
  const completionRatePct =
    totalSessions === 0 ? 0 : roundPct((completedSessions / totalSessions) * 100);

  return {
    period,
    date: range.dateKey,
    range: {
      start: range.start.toISOString(),
      end: range.end.toISOString(),
      label: range.label,
    },
    summary: {
      totalSessions,
      completedSessions,
      incompleteSessions,
      inProgressSessions,
      completionRatePct,
      totalFocusSeconds,
      totalRelaxSeconds,
      totalFocusMinutes: secondsToMinutes(totalFocusSeconds),
      totalRelaxMinutes: secondsToMinutes(totalRelaxSeconds),
    },
    chart: buckets.map((bucket) => ({
      key: bucket.key,
      label: bucket.label,
      totalSessions: bucket.totalSessions,
      completedSessions: bucket.completedSessions,
      incompleteSessions: bucket.incompleteSessions,
      focusMinutes: secondsToMinutes(bucket.focusSeconds),
      relaxMinutes: secondsToMinutes(bucket.relaxSeconds),
    })),
    sessions: filtered.map(({ session }) => session),
  };
}
