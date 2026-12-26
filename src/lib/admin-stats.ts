import { roundPct, type SessionStatus } from "./timer";

export interface AdminSessionInput {
  status: SessionStatus;
  focusElapsedSec: number;
  relaxElapsedSec: number;
}

export interface AdminUserInput {
  id: string;
  username: string;
  email: string | null;
  emailVerifiedAt: Date | string | null;
  createdAt: Date | string;
  sessions: readonly AdminSessionInput[];
}

export interface AdminUserMetrics {
  id: string;
  username: string;
  email: string | null;
  emailVerified: boolean;
  createdAt: string;
  totalSessions: number;
  completedSessions: number;
  incompleteSessions: number;
  inProgressSessions: number;
  completionRatePct: number;
  totalFocusSeconds: number;
  totalRelaxSeconds: number;
  totalSeconds: number;
  totalMinutes: number;
  focusMinutes: number;
  relaxMinutes: number;
}

export interface AdminSummaryMetrics {
  totalUsers: number;
  activeUsers: number;
  totalSessions: number;
  completedSessions: number;
  incompleteSessions: number;
  inProgressSessions: number;
  totalMinutes: number;
  totalFocusMinutes: number;
  totalRelaxMinutes: number;
  gte80UsersCount: number;
  gte80PctOfActive: number;
  gte80PctOfAll: number;
}

export interface CompletionChartSegment {
  key: "gte80" | "lt80" | "no_sessions";
  name: string;
  count: number;
  pctOfAll: number;
  pctOfActive: number;
  color: string;
}

export interface AdminCompletionDistribution {
  gte80Count: number;
  lt80Count: number;
  noSessionCount: number;
  totalUsers: number;
  activeUsers: number;
  gte80PctOfActive: number;
  gte80PctOfAll: number;
  chartData: CompletionChartSegment[];
}

export interface AdminOverviewPayload {
  summary: AdminSummaryMetrics;
  completionDistribution: AdminCompletionDistribution;
  topByTotalMinutes: AdminUserMetrics[];
  topByFocusMinutes: AdminUserMetrics[];
  topByRelaxMinutes: AdminUserMetrics[];
  users: AdminUserMetrics[];
}

function secondsToMinutes(seconds: number): number {
  return Math.round((seconds / 60) * 10) / 10;
}

function toIsoString(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function sortByMetric(
  users: readonly AdminUserMetrics[],
  selector: (user: AdminUserMetrics) => number,
): AdminUserMetrics[] {
  return [...users]
    .sort((a, b) => {
      const diff = selector(b) - selector(a);
      if (diff !== 0) {
        return diff;
      }
      const completedDiff = b.completedSessions - a.completedSessions;
      if (completedDiff !== 0) {
        return completedDiff;
      }
      return a.username.localeCompare(b.username);
    })
    .slice(0, 10);
}

export function aggregateAdminOverview(
  usersInput: readonly AdminUserInput[],
): AdminOverviewPayload {
  let totalSessionsAll = 0;
  let completedSessionsAll = 0;
  let incompleteSessionsAll = 0;
  let inProgressSessionsAll = 0;
  let totalFocusSecondsAll = 0;
  let totalRelaxSecondsAll = 0;

  let gte80Count = 0;
  let lt80Count = 0;
  let noSessionCount = 0;

  const users: AdminUserMetrics[] = usersInput.map((user) => {
    let completedSessions = 0;
    let incompleteSessions = 0;
    let inProgressSessions = 0;
    let totalFocusSeconds = 0;
    let totalRelaxSeconds = 0;

    for (const session of user.sessions) {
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
    }

    const totalSessions = user.sessions.length;
    const totalSeconds = totalFocusSeconds + totalRelaxSeconds;
    const completionRatePct =
      totalSessions === 0 ? 0 : roundPct((completedSessions / totalSessions) * 100);

    totalSessionsAll += totalSessions;
    completedSessionsAll += completedSessions;
    incompleteSessionsAll += incompleteSessions;
    inProgressSessionsAll += inProgressSessions;
    totalFocusSecondsAll += totalFocusSeconds;
    totalRelaxSecondsAll += totalRelaxSeconds;

    if (totalSessions === 0) {
      noSessionCount += 1;
    } else if (completionRatePct >= 80) {
      gte80Count += 1;
    } else {
      lt80Count += 1;
    }

    return {
      id: user.id,
      username: user.username,
      email: user.email,
      emailVerified: Boolean(user.emailVerifiedAt),
      createdAt: toIsoString(user.createdAt),
      totalSessions,
      completedSessions,
      incompleteSessions,
      inProgressSessions,
      completionRatePct,
      totalFocusSeconds,
      totalRelaxSeconds,
      totalSeconds,
      totalMinutes: secondsToMinutes(totalSeconds),
      focusMinutes: secondsToMinutes(totalFocusSeconds),
      relaxMinutes: secondsToMinutes(totalRelaxSeconds),
    };
  });

  users.sort((a, b) => {
    const minDiff = b.totalSeconds - a.totalSeconds;
    if (minDiff !== 0) {
      return minDiff;
    }
    return a.username.localeCompare(b.username);
  });

  const totalUsers = users.length;
  const activeUsers = gte80Count + lt80Count;
  const gte80PctOfAll =
    totalUsers === 0 ? 0 : roundPct((gte80Count / totalUsers) * 100);
  const gte80PctOfActive =
    activeUsers === 0 ? 0 : roundPct((gte80Count / activeUsers) * 100);
  const lt80PctOfAll =
    totalUsers === 0 ? 0 : roundPct((lt80Count / totalUsers) * 100);
  const lt80PctOfActive =
    activeUsers === 0 ? 0 : roundPct((lt80Count / activeUsers) * 100);
  const noSessionPctOfAll =
    totalUsers === 0 ? 0 : roundPct((noSessionCount / totalUsers) * 100);

  const chartData: CompletionChartSegment[] = [
    {
      key: "gte80",
      name: "Đạt ≥ 80%",
      count: gte80Count,
      pctOfAll: gte80PctOfAll,
      pctOfActive: gte80PctOfActive,
      color: "#10b981",
    },
    {
      key: "lt80",
      name: "Dưới 80%",
      count: lt80Count,
      pctOfAll: lt80PctOfAll,
      pctOfActive: lt80PctOfActive,
      color: "#f59e0b",
    },
    {
      key: "no_sessions",
      name: "Chưa có phiên",
      count: noSessionCount,
      pctOfAll: noSessionPctOfAll,
      pctOfActive: 0,
      color: "#94a3b8",
    },
  ];

  const totalSecondsAll = totalFocusSecondsAll + totalRelaxSecondsAll;

  return {
    summary: {
      totalUsers,
      activeUsers,
      totalSessions: totalSessionsAll,
      completedSessions: completedSessionsAll,
      incompleteSessions: incompleteSessionsAll,
      inProgressSessions: inProgressSessionsAll,
      totalMinutes: secondsToMinutes(totalSecondsAll),
      totalFocusMinutes: secondsToMinutes(totalFocusSecondsAll),
      totalRelaxMinutes: secondsToMinutes(totalRelaxSecondsAll),
      gte80UsersCount: gte80Count,
      gte80PctOfActive,
      gte80PctOfAll,
    },
    completionDistribution: {
      gte80Count,
      lt80Count,
      noSessionCount,
      totalUsers,
      activeUsers,
      gte80PctOfActive,
      gte80PctOfAll,
      chartData,
    },
    topByTotalMinutes: sortByMetric(users, (user) => user.totalSeconds),
    topByFocusMinutes: sortByMetric(users, (user) => user.totalFocusSeconds),
    topByRelaxMinutes: sortByMetric(users, (user) => user.totalRelaxSeconds),
    users,
  };
}
