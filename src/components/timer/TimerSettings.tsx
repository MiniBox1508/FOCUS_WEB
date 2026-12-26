"use client";

import { useRef, useState, type DragEvent } from "react";
import { Lock, Plus } from "lucide-react";
import {
  MAX_BATCH_SESSIONS,
  findPreviousConfiguredSameMode,
  type SessionDraftItem,
  type SessionMode,
} from "@/lib/timer";
import { MAX_DURATION_MINUTES } from "@/hooks/useTimerSession";
import { MODE_OPTIONS, SessionDraftCard } from "./SessionDraftCard";

interface TimerSettingsProps {
  draftSessions: SessionDraftItem[];
  expandedSessionId: string | null;
  settingsError: string | null;
  disabled: boolean;
  onAddSession: (mode: SessionMode) => void;
  onRemoveSession: (id: string) => void;
  onToggleExpand: (id: string) => void;
  onConfirmSession: (id: string) => void;
  onModeChange: (id: string, mode: SessionMode) => void;
  onSelectFocusPreset: (id: string, minutes: number) => void;
  onEnableFocusCustom: (id: string) => void;
  onCustomFocusInputChange: (id: string, value: string) => void;
  onSelectRelaxPreset: (id: string, minutes: number) => void;
  onEnableRelaxCustom: (id: string) => void;
  onCustomRelaxInputChange: (id: string, value: string) => void;
  onToggleCopyFromPrevious: (id: string, checked: boolean) => void;
  onReorderSessions: (fromIndex: number, toIndex: number) => void;
}

function formatTotalMinutesLabel(draftSessions: readonly SessionDraftItem[]): string {
  const totalMinutes = draftSessions.reduce((sum, item) => {
    const focus = item.mode === "RELAX_ONLY" ? 0 : item.focusMinutes;
    const relax = item.mode === "FOCUS_ONLY" ? 0 : item.relaxMinutes;
    return sum + focus + relax;
  }, 0);

  if (totalMinutes < 60) {
    return `${totalMinutes} phút`;
  }
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  return mins === 0 ? `${hours} giờ` : `${hours} giờ ${mins}p`;
}

export function TimerSettings({
  draftSessions,
  expandedSessionId,
  settingsError,
  disabled,
  onAddSession,
  onRemoveSession,
  onToggleExpand,
  onConfirmSession,
  onModeChange,
  onSelectFocusPreset,
  onEnableFocusCustom,
  onCustomFocusInputChange,
  onSelectRelaxPreset,
  onEnableRelaxCustom,
  onCustomRelaxInputChange,
  onToggleCopyFromPrevious,
  onReorderSessions,
}: TimerSettingsProps) {
  const [draggingIndex, setDraggingIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  const draggingIndexRef = useRef<number | null>(null);

  const isMaxReached = draftSessions.length >= MAX_BATCH_SESSIONS;

  const handleDragStart = (index: number, e: DragEvent<HTMLDivElement>) => {
    if (disabled) {
      e.preventDefault();
      return;
    }
    draggingIndexRef.current = index;
    setDraggingIndex(index);
    if (e.dataTransfer) {
      e.dataTransfer.effectAllowed = "move";
      try {
        e.dataTransfer.setData("text/plain", String(index));
      } catch {
        // Ignore jsdom / restricted dataTransfer errors
      }
    }
  };

  const handleDragOver = (index: number, e: DragEvent<HTMLDivElement>) => {
    if (disabled) {
      return;
    }
    e.preventDefault();
    if (e.dataTransfer) {
      e.dataTransfer.dropEffect = "move";
    }
    if (draggingIndexRef.current !== null && draggingIndexRef.current !== index) {
      setDragOverIndex(index);
    }
  };

  const handleDrop = (targetIndex: number, e: DragEvent<HTMLDivElement>) => {
    if (disabled) {
      return;
    }
    e.preventDefault();

    let sourceIndex = draggingIndexRef.current;
    if (sourceIndex === null && e.dataTransfer) {
      const raw = e.dataTransfer.getData("text/plain");
      if (raw !== "") {
        const parsed = Number(raw);
        if (Number.isInteger(parsed)) {
          sourceIndex = parsed;
        }
      }
    }

    if (sourceIndex !== null && sourceIndex !== targetIndex) {
      onReorderSessions(sourceIndex, targetIndex);
    }

    draggingIndexRef.current = null;
    setDraggingIndex(null);
    setDragOverIndex(null);
  };

  const handleDragEnd = () => {
    draggingIndexRef.current = null;
    setDraggingIndex(null);
    setDragOverIndex(null);
  };

  return (
    <div className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            Thiết lập phiên
          </h2>
          <p className="mt-0.5 text-sm text-slate-500">
            {draftSessions.length} phiên · Tổng dự kiến{" "}
            <span className="font-semibold text-slate-700">
              {formatTotalMinutesLabel(draftSessions)}
            </span>
          </p>
        </div>
        {disabled && (
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600">
            <Lock className="h-3.5 w-3.5" aria-hidden="true" />
            Đã khoá
          </span>
        )}
      </div>

      {disabled && (
        <p className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
          Đang trong phiên — kết thúc phiên để thay đổi cài đặt
        </p>
      )}

      {/* Thanh thêm phiên nhanh */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Thêm phiên (tối đa {MAX_BATCH_SESSIONS})
          </span>
          {draftSessions.length > 1 && (
            <span className="text-[11px] text-slate-400">
              Kéo thả để đổi thứ tự
            </span>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {MODE_OPTIONS.map((option) => (
            <button
              key={option.value}
              type="button"
              disabled={disabled || isMaxReached}
              onClick={() => onAddSession(option.value)}
              className="inline-flex items-center gap-1 rounded-lg border border-dashed border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:border-indigo-400 hover:bg-indigo-50 hover:text-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{option.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Danh sách dọc các phiên kéo thả */}
      <div
        data-testid="session-draft-list"
        className="space-y-2.5"
        aria-label="Danh sách thứ tự các phiên"
      >
        {draftSessions.map((item, index) => {
          const previousSameMode = findPreviousConfiguredSameMode(
            draftSessions,
            index,
            MAX_DURATION_MINUTES,
          );
          return (
            <SessionDraftCard
              key={item.id}
              item={item}
              index={index}
              totalCount={draftSessions.length}
              isExpanded={expandedSessionId === item.id}
              disabled={disabled}
              previousSameMode={previousSameMode}
              isDragging={draggingIndex === index}
              isDragOver={dragOverIndex === index}
              onDragStart={(e) => handleDragStart(index, e)}
              onDragOver={(e) => handleDragOver(index, e)}
              onDragLeave={() => {
                setDragOverIndex((current) =>
                  current === index ? null : current,
                );
              }}
              onDrop={(e) => handleDrop(index, e)}
              onDragEnd={handleDragEnd}
              onToggleExpand={() => onToggleExpand(item.id)}
              onMoveUp={() => onReorderSessions(index, index - 1)}
              onMoveDown={() => onReorderSessions(index, index + 1)}
              onRemove={() => onRemoveSession(item.id)}
              onModeChange={(mode) => onModeChange(item.id, mode)}
              onSelectFocusPreset={(minutes) =>
                onSelectFocusPreset(item.id, minutes)
              }
              onEnableFocusCustom={() => onEnableFocusCustom(item.id)}
              onCustomFocusInputChange={(value) =>
                onCustomFocusInputChange(item.id, value)
              }
              onSelectRelaxPreset={(minutes) =>
                onSelectRelaxPreset(item.id, minutes)
              }
              onEnableRelaxCustom={() => onEnableRelaxCustom(item.id)}
              onCustomRelaxInputChange={(value) =>
                onCustomRelaxInputChange(item.id, value)
              }
              onToggleCopyFromPrevious={(checked) =>
                onToggleCopyFromPrevious(item.id, checked)
              }
              onConfirm={() => onConfirmSession(item.id)}
            />
          );
        })}
      </div>

      {settingsError && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm font-medium text-rose-700"
        >
          {settingsError}
        </div>
      )}
    </div>
  );
}
