"use client";

import { useMemo, useState } from "react";
import { ArrowUpDown, ChevronLeft, ChevronRight, Search, Users } from "lucide-react";
import type { AdminUserMetrics } from "@/lib/admin-stats";

type SortKey =
  | "username"
  | "totalSessions"
  | "completedSessions"
  | "incompleteSessions"
  | "completionRatePct"
  | "totalMinutes"
  | "focusMinutes"
  | "relaxMinutes";

export interface AdminUsersTableProps {
  users: AdminUserMetrics[];
  isLoading?: boolean;
}

const PAGE_SIZE = 10;

export function AdminUsersTable({
  users,
  isLoading = false,
}: AdminUsersTableProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("totalMinutes");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [page, setPage] = useState(1);

  const toggleSort = (nextKey: SortKey) => {
    if (sortKey === nextKey) {
      setSortDir((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(nextKey);
      setSortDir(nextKey === "username" ? "asc" : "desc");
    }
    setPage(1);
  };

  const filteredAndSorted = useMemo(() => {
    const keyword = searchQuery.trim().toLowerCase();
    const filtered = keyword
      ? users.filter((user) => user.username.toLowerCase().includes(keyword))
      : users;

    return [...filtered].sort((a, b) => {
      const multiplier = sortDir === "asc" ? 1 : -1;
      if (sortKey === "username") {
        return a.username.localeCompare(b.username) * multiplier;
      }
      return (a[sortKey] - b[sortKey]) * multiplier;
    });
  }, [users, searchQuery, sortKey, sortDir]);

  const totalPages = Math.max(1, Math.ceil(filteredAndSorted.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageItems = filteredAndSorted.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE,
  );

  const headers: Array<{ key: SortKey; label: string; align: "left" | "right" }> = [
    { key: "username", label: "Tên tài khoản user", align: "left" },
    { key: "totalSessions", label: "Tổng số phiên", align: "right" },
    { key: "completedSessions", label: "Phiên đã hoàn thành", align: "right" },
    { key: "incompleteSessions", label: "Phiên chưa hoàn thành", align: "right" },
    { key: "completionRatePct", label: "Tỷ lệ", align: "right" },
    { key: "totalMinutes", label: "Tổng phút (TT+TG)", align: "right" },
    { key: "focusMinutes", label: "Chỉ tập trung", align: "right" },
    { key: "relaxMinutes", label: "Chỉ thư giãn", align: "right" },
  ];

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <Users className="h-5 w-5 text-indigo-600" aria-hidden="true" />
            <h2 className="text-lg font-bold text-slate-900">
              Danh sách thống kê theo người dùng
            </h2>
          </div>
          <p className="text-sm text-slate-500">
            Hiển thị {filteredAndSorted.length} / {users.length} tài khoản user.
          </p>
        </div>

        <div className="relative w-full sm:w-64">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(event) => {
              setSearchQuery(event.target.value);
              setPage(1);
            }}
            placeholder="Tìm theo email user..."
            aria-label="Tìm kiếm người dùng"
            className="w-full rounded-xl border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
          />
        </div>
      </div>

      {isLoading ? (
        <div className="rounded-xl bg-slate-50 p-8 text-center text-sm text-slate-500">
          Đang tải danh sách người dùng...
        </div>
      ) : pageItems.length === 0 ? (
        <div className="rounded-xl bg-slate-50 p-8 text-center text-sm text-slate-500">
          Không tìm thấy người dùng phù hợp.
        </div>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-semibold text-slate-600">
                  {headers.map((header) => (
                    <th
                      key={header.key}
                      className={`py-2.5 ${header.align === "right" ? "pl-3 text-right" : "pr-3 text-left"}`}
                    >
                      <button
                        type="button"
                        onClick={() => toggleSort(header.key)}
                        className={`inline-flex items-center gap-1 hover:text-indigo-600 ${
                          header.align === "right" ? "flex-row-reverse" : ""
                        } ${sortKey === header.key ? "text-indigo-700" : ""}`}
                      >
                        <span>{header.label}</span>
                        <ArrowUpDown className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pageItems.map((user) => (
                  <tr key={user.id} className="hover:bg-slate-50/70">
                    <td className="py-3 pr-3 font-medium text-slate-900">
                      <div>{user.username}</div>
                      {!user.emailVerified && (
                        <span className="mt-0.5 inline-block rounded bg-amber-50 px-1.5 py-0.5 text-[11px] font-medium text-amber-700">
                          Chưa xác thực email
                        </span>
                      )}
                    </td>
                    <td className="pl-3 py-3 text-right tabular-nums text-slate-900">
                      {user.totalSessions}
                    </td>
                    <td className="pl-3 py-3 text-right tabular-nums font-medium text-emerald-700">
                      {user.completedSessions}
                    </td>
                    <td className="pl-3 py-3 text-right tabular-nums font-medium text-amber-700">
                      {user.incompleteSessions}
                    </td>
                    <td className="pl-3 py-3 text-right tabular-nums">
                      <span
                        className={`rounded-md px-2 py-0.5 text-xs font-semibold ${
                          user.totalSessions === 0
                            ? "bg-slate-100 text-slate-500"
                            : user.completionRatePct >= 80
                              ? "bg-emerald-50 text-emerald-700"
                              : "bg-amber-50 text-amber-700"
                        }`}
                      >
                        {user.completionRatePct}%
                      </span>
                    </td>
                    <td className="pl-3 py-3 text-right tabular-nums font-semibold text-slate-900">
                      {user.totalMinutes} phút
                    </td>
                    <td className="pl-3 py-3 text-right tabular-nums text-indigo-700">
                      {user.focusMinutes} phút
                    </td>
                    <td className="pl-3 py-3 text-right tabular-nums text-emerald-700">
                      {user.relaxMinutes} phút
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {totalPages > 1 && (
            <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-4 text-xs text-slate-600">
              <span>
                Trang {safePage} / {totalPages}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setPage((prev) => Math.max(1, prev - 1))}
                  disabled={safePage <= 1}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  Trước
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setPage((prev) => Math.min(totalPages, prev + 1))
                  }
                  disabled={safePage >= totalPages}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  Sau
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}
