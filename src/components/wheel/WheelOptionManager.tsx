"use client";

import { useState, type FormEvent } from "react";
import { Plus, RefreshCw, Trash2 } from "lucide-react";
import { pickNextWheelColor, WHEEL_OPTION_COLOR_PALETTE } from "@/lib/wheel";

export interface WheelOptionItem {
  id: string;
  label: string;
  color: string;
  isDefault: boolean;
  createdAt: string;
}

interface WheelOptionManagerProps {
  options: readonly WheelOptionItem[];
  isLoading: boolean;
  loadError: string | null;
  isSpinning: boolean;
  isGuestMode?: boolean;
  onRetryLoad: () => void;
  onOptionCreated: (option: WheelOptionItem) => void;
  onOptionDeleted: (deletedId: string) => void;
}

export function WheelOptionManager({
  options,
  isLoading,
  loadError,
  isSpinning,
  isGuestMode = false,
  onRetryLoad,
  onOptionCreated,
  onOptionDeleted,
}: WheelOptionManagerProps) {
  const [labelInput, setLabelInput] = useState("");
  const [selectedColor, setSelectedColor] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const isLastOption = options.length <= 1;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const trimmed = labelInput.trim();
    if (!trimmed) {
      setActionError("Tên lựa chọn không được để trống");
      return;
    }

    setActionError(null);

    if (isGuestMode) {
      const normalized = trimmed.toLowerCase();
      if (options.some((item) => item.label.trim().toLowerCase() === normalized)) {
        setActionError("Lựa chọn này đã tồn tại");
        return;
      }

      const color =
        selectedColor ?? pickNextWheelColor(options.map((item) => item.color));
      const newOption: WheelOptionItem = {
        id: `guest-opt-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        label: trimmed,
        color,
        isDefault: false,
        createdAt: new Date().toISOString(),
      };
      onOptionCreated(newOption);
      setLabelInput("");
      setSelectedColor(null);
      return;
    }

    setIsSubmitting(true);

    try {
      const payload = selectedColor
        ? { label: trimmed, color: selectedColor }
        : { label: trimmed };

      const response = await fetch("/api/wheel-options", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = (await response.json().catch(() => null)) as
        | { option?: WheelOptionItem; error?: string }
        | null;

      if (!response.ok || !data?.option) {
        setActionError(
          data?.error ?? "Không thể thêm lựa chọn mới. Vui lòng thử lại.",
        );
        return;
      }

      onOptionCreated(data.option);
      setLabelInput("");
      setSelectedColor(null);
      setActionError(null);
    } catch {
      setActionError("Không thể kết nối máy chủ để thêm lựa chọn.");
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleDelete(option: WheelOptionItem) {
    if (isLastOption || deletingId !== null || isSpinning) {
      return;
    }

    setActionError(null);

    if (isGuestMode) {
      onOptionDeleted(option.id);
      return;
    }

    setDeletingId(option.id);

    try {
      const response = await fetch(`/api/wheel-options/${option.id}`, {
        method: "DELETE",
      });

      const data = (await response.json().catch(() => null)) as
        | { error?: string }
        | null;

      if (!response.ok) {
        setActionError(
          data?.error ?? "Không thể xoá lựa chọn. Vui lòng thử lại.",
        );
        return;
      }

      onOptionDeleted(option.id);
      setActionError(null);
    } catch {
      setActionError("Không thể kết nối máy chủ để xoá lựa chọn.");
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <section
      aria-labelledby="wheel-options-heading"
      className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
    >
      <div className="space-y-1">
        <h2
          id="wheel-options-heading"
          className="text-lg font-bold tracking-tight text-slate-900"
        >
          Quản lý lựa chọn Vòng quay 2
        </h2>
        <p className="text-sm text-slate-600">
          {isGuestMode
            ? "Thêm hoặc xoá phần thưởng cho vòng quay thứ 2. Ở chế độ khách, thay đổi chỉ lưu tạm trên trình duyệt này (không lưu vào cơ sở dữ liệu)."
            : "Thêm hoặc xoá phần thưởng cho vòng quay thứ 2. Thay đổi được lưu tự động vào tài khoản của bạn."}
        </p>
      </div>

      {/* Add option form */}
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="flex-1 space-y-1.5">
            <label
              htmlFor="new-wheel-option-label"
              className="block text-sm font-medium text-slate-700"
            >
              Tên lựa chọn mới
            </label>
            <input
              id="new-wheel-option-label"
              type="text"
              maxLength={100}
              value={labelInput}
              onChange={(event) => {
                setLabelInput(event.target.value);
                if (actionError) setActionError(null);
              }}
              placeholder="Ví dụ: Đọc 10 trang sách..."
              disabled={isSubmitting || isSpinning}
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-100 disabled:cursor-not-allowed disabled:bg-slate-50"
            />
          </div>

          <button
            type="submit"
            disabled={isSubmitting || isSpinning}
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-indigo-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>{isSubmitting ? "Đang thêm..." : "Thêm lựa chọn"}</span>
          </button>
        </div>

        {/* Optional color picker */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-slate-600">Màu sắc:</span>
          <button
            type="button"
            onClick={() => setSelectedColor(null)}
            disabled={isSubmitting || isSpinning}
            aria-pressed={selectedColor === null}
            className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
              selectedColor === null
                ? "border-indigo-600 bg-indigo-50 text-indigo-700"
                : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
            }`}
          >
            Tự động
          </button>
          {WHEEL_OPTION_COLOR_PALETTE.map((color) => {
            const isSelected = selectedColor === color;
            return (
              <button
                key={color}
                type="button"
                onClick={() => setSelectedColor(color)}
                disabled={isSubmitting || isSpinning}
                aria-label={`Chọn màu ${color}`}
                aria-pressed={isSelected}
                className={`h-6 w-6 rounded-full border-2 transition-transform hover:scale-110 ${
                  isSelected
                    ? "scale-110 border-slate-900 ring-2 ring-indigo-200"
                    : "border-white shadow-sm"
                }`}
                style={{ backgroundColor: color }}
              />
            );
          })}
        </div>
      </form>

      {actionError && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm font-medium text-rose-800"
        >
          {actionError}
        </div>
      )}

      {/* List state */}
      {isLoading ? (
        <p className="py-4 text-center text-sm text-slate-500">
          Đang tải danh sách lựa chọn...
        </p>
      ) : loadError ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
        >
          <span>{loadError}</span>
          <button
            type="button"
            onClick={onRetryLoad}
            className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-white px-3 py-1.5 text-xs font-semibold text-rose-700 transition-colors hover:bg-rose-100"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Thử lại
          </button>
        </div>
      ) : options.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-6 text-center text-sm text-slate-500">
          Chưa có lựa chọn nào. Hãy thêm ít nhất 1 phần thưởng ở trên.
        </p>
      ) : (
        <div className="space-y-3">
          <ul
            aria-label="Danh sách lựa chọn vòng quay 2"
            className="grid grid-cols-1 gap-2.5 sm:grid-cols-2"
          >
            {options.map((option) => (
              <li
                key={option.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span
                    className="h-3.5 w-3.5 shrink-0 rounded-full border border-white shadow-sm"
                    style={{ backgroundColor: option.color }}
                    aria-hidden="true"
                  />
                  <span className="truncate text-sm font-medium text-slate-900">
                    {option.label}
                  </span>
                  {option.isDefault && (
                    <span className="shrink-0 rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-500">
                      Mặc định
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => handleDelete(option)}
                  disabled={
                    isLastOption || deletingId === option.id || isSpinning
                  }
                  aria-label={`Xoá ${option.label}`}
                  className="shrink-0 rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-rose-50 hover:text-rose-600 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-slate-400"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>

          {isLastOption && (
            <p className="text-xs text-amber-700">
              Cần giữ lại ít nhất 1 lựa chọn cho vòng quay.
            </p>
          )}
        </div>
      )}
    </section>
  );
}
