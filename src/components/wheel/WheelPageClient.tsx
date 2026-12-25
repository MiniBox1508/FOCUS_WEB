"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, Info, X } from "lucide-react";
import {
  PRIMARY_WHEEL_SEGMENTS,
  spinPrimaryWheel,
  spinWheel,
  type WheelSegment,
} from "@/lib/wheel";
import type { SoundPlaybackHandle } from "@/lib/sound";
import { useSound } from "@/hooks/useSound";
import { DEFAULT_SPIN_DURATION_MS, SpinWheel } from "./SpinWheel";
import {
  WheelOptionManager,
  type WheelOptionItem,
} from "./WheelOptionManager";

interface WheelNotice {
  type: "success" | "warning" | "info";
  title: string;
  message: string;
}

function getNoticeStyles(type: WheelNotice["type"]) {
  switch (type) {
    case "success":
      return {
        container: "border-emerald-200 bg-emerald-50 text-emerald-900",
        icon: CheckCircle2,
        iconClass: "text-emerald-600",
      };
    case "warning":
      return {
        container: "border-amber-200 bg-amber-50 text-amber-900",
        icon: AlertTriangle,
        iconClass: "text-amber-600",
      };
    default:
      return {
        container: "border-indigo-200 bg-indigo-50 text-indigo-900",
        icon: Info,
        iconClass: "text-indigo-600",
      };
  }
}

export function WheelPageClient() {
  const [options, setOptions] = useState<WheelOptionItem[]>([]);
  const [isLoadingOptions, setIsLoadingOptions] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [primaryRotation, setPrimaryRotation] = useState(0);
  const [isPrimarySpinning, setIsPrimarySpinning] = useState(false);
  const [primaryResult, setPrimaryResult] = useState<WheelSegment | null>(null);

  const [isSecondWheelUnlocked, setIsSecondWheelUnlocked] = useState(false);

  const [secondaryRotation, setSecondaryRotation] = useState(0);
  const [isSecondarySpinning, setIsSecondarySpinning] = useState(false);
  const [secondaryResult, setSecondaryResult] =
    useState<WheelOptionItem | null>(null);

  const [notice, setNotice] = useState<WheelNotice | null>(null);

  const sound = useSound();
  const soundRef = useRef(sound);

  useEffect(() => {
    soundRef.current = sound;
  }, [sound]);

  const primaryTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const secondaryTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );
  const spinSoundRef = useRef<SoundPlaybackHandle | null>(null);
  const isMountedRef = useRef(true);

  const stopSpinSound = useCallback(() => {
    spinSoundRef.current?.stop();
    spinSoundRef.current = null;
  }, []);

  const clearSecondaryTimeout = useCallback(() => {
    if (secondaryTimeoutRef.current !== null) {
      clearTimeout(secondaryTimeoutRef.current);
      secondaryTimeoutRef.current = null;
    }
  }, []);

  const loadOptions = useCallback(async () => {
    setIsLoadingOptions(true);
    setLoadError(null);

    try {
      const response = await fetch("/api/wheel-options", {
        cache: "no-store",
      });
      const data = (await response.json().catch(() => null)) as
        | { options?: WheelOptionItem[]; error?: string }
        | null;

      if (!isMountedRef.current) return;

      if (!response.ok || !Array.isArray(data?.options)) {
        setLoadError(
          data?.error ?? "Không thể tải danh sách lựa chọn Vòng quay 2.",
        );
        return;
      }

      setOptions(data.options);
    } catch {
      if (!isMountedRef.current) return;
      setLoadError("Không thể kết nối máy chủ để tải danh sách lựa chọn.");
    } finally {
      if (isMountedRef.current) {
        setIsLoadingOptions(false);
      }
    }
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    void loadOptions();

    return () => {
      isMountedRef.current = false;
      stopSpinSound();
      if (primaryTimeoutRef.current !== null) {
        clearTimeout(primaryTimeoutRef.current);
        primaryTimeoutRef.current = null;
      }
      if (secondaryTimeoutRef.current !== null) {
        clearTimeout(secondaryTimeoutRef.current);
        secondaryTimeoutRef.current = null;
      }
    };
  }, [loadOptions, stopSpinSound]);

  const handleSpinPrimary = () => {
    if (isPrimarySpinning) return;

    clearSecondaryTimeout();
    stopSpinSound();
    setIsSecondarySpinning(false);
    setSecondaryResult(null);
    setIsSecondWheelUnlocked(false);
    setPrimaryResult(null);
    setNotice(null);

    const spin = spinPrimaryWheel({ currentRotationDeg: primaryRotation });
    setPrimaryRotation(spin.targetRotationDeg);
    setIsPrimarySpinning(true);
    spinSoundRef.current = soundRef.current.startWheelSpin({
      durationMs: DEFAULT_SPIN_DURATION_MS,
      totalRotationDeg: Math.abs(spin.targetRotationDeg - primaryRotation),
      segmentCount: spin.segmentCount,
    });

    if (primaryTimeoutRef.current !== null) {
      clearTimeout(primaryTimeoutRef.current);
    }

    primaryTimeoutRef.current = setTimeout(() => {
      primaryTimeoutRef.current = null;
      stopSpinSound();
      if (!isMountedRef.current) return;

      setIsPrimarySpinning(false);
      setPrimaryResult(spin.winner);

      if (spin.unlocksSecondWheel) {
        soundRef.current.playWheelWin();
        setIsSecondWheelUnlocked(true);
        setNotice({
          type: "success",
          title: "Chúc mừng! Thắng lớn!",
          message:
            "Vòng quay 2 (Phần thưởng) đã được mở khoá. Hãy quay để nhận phần thưởng của bạn.",
        });
      } else {
        soundRef.current.playWheelLose();
        setIsSecondWheelUnlocked(false);
        setNotice({
          type: "warning",
          title: "Kết quả Vòng 1: Xung",
          message:
            "Vòng quay phần thưởng đang bị ẩn. Hãy quay lại Vòng 1 để thử vận may nhé!",
        });
      }
    }, DEFAULT_SPIN_DURATION_MS);
  };

  const handleSpinSecondary = () => {
    if (
      !isSecondWheelUnlocked ||
      isSecondarySpinning ||
      isPrimarySpinning ||
      options.length === 0
    ) {
      return;
    }

    setSecondaryResult(null);
    stopSpinSound();

    const spin = spinWheel(options, { currentRotationDeg: secondaryRotation });
    setSecondaryRotation(spin.targetRotationDeg);
    setIsSecondarySpinning(true);
    spinSoundRef.current = soundRef.current.startWheelSpin({
      durationMs: DEFAULT_SPIN_DURATION_MS,
      totalRotationDeg: Math.abs(spin.targetRotationDeg - secondaryRotation),
      segmentCount: spin.segmentCount,
    });

    clearSecondaryTimeout();

    secondaryTimeoutRef.current = setTimeout(() => {
      secondaryTimeoutRef.current = null;
      stopSpinSound();
      if (!isMountedRef.current) return;

      setIsSecondarySpinning(false);
      setSecondaryResult(spin.winner);
      soundRef.current.playWheelWin();
      setNotice({
        type: "info",
        title: "Kết quả Vòng quay phần thưởng",
        message: `Phần thưởng của bạn là: ${spin.winner.label}`,
      });
    }, DEFAULT_SPIN_DURATION_MS);
  };

  const handleOptionCreated = (option: WheelOptionItem) => {
    setOptions((prev) => [...prev, option]);
  };

  const handleOptionDeleted = (deletedId: string) => {
    setOptions((prev) => prev.filter((item) => item.id !== deletedId));
    setSecondaryResult((prev) => (prev?.id === deletedId ? null : prev));
  };

  const noticeStyles = notice ? getNoticeStyles(notice.type) : null;
  const NoticeIcon = noticeStyles?.icon ?? null;

  return (
    <div className="space-y-6">
      {notice && noticeStyles && NoticeIcon && (
        <div
          role="status"
          className={`flex items-start justify-between gap-3 rounded-2xl border px-4 py-3.5 shadow-sm ${noticeStyles.container}`}
        >
          <div className="flex items-start gap-3">
            <NoticeIcon
              className={`mt-0.5 h-5 w-5 shrink-0 ${noticeStyles.iconClass}`}
              aria-hidden="true"
            />
            <div className="space-y-0.5">
              <p className="text-sm font-semibold">{notice.title}</p>
              <p className="text-sm opacity-90">{notice.message}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="Đóng thông báo"
            className="rounded-lg p-1 opacity-70 transition-opacity hover:opacity-100"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Wheels area */}
      <div
        className={
          isSecondWheelUnlocked
            ? "grid grid-cols-1 gap-6 lg:grid-cols-2"
            : "mx-auto w-full max-w-lg"
        }
      >
        <SpinWheel
          testId="primary-wheel-section"
          badge="Bước 1"
          title="Vòng quay 1: Điều kiện"
          description="Quay vào Thắng lớn để mở khoá vòng quay phần thưởng."
          segments={PRIMARY_WHEEL_SEGMENTS}
          rotationDeg={primaryRotation}
          isSpinning={isPrimarySpinning}
          spinDurationMs={DEFAULT_SPIN_DURATION_MS}
          spinButtonLabel="Quay Vòng 1"
          resultLabel={primaryResult?.label ?? null}
          resultDescription={
            primaryResult
              ? isSecondWheelUnlocked
                ? "Bạn đã mở khoá Vòng quay 2!"
                : "Chưa trúng Thắng lớn, hãy thử quay lại nhé."
              : null
          }
          resultTone={isSecondWheelUnlocked ? "emerald" : "rose"}
          onSpin={handleSpinPrimary}
        />

        {isSecondWheelUnlocked && (
          <SpinWheel
            testId="secondary-wheel-section"
            badge="Bước 2"
            title="Vòng quay 2: Phần thưởng"
            description="Quay ngẫu nhiên một phần thưởng từ danh sách của bạn."
            segments={options}
            rotationDeg={secondaryRotation}
            isSpinning={isSecondarySpinning}
            disabled={isPrimarySpinning}
            spinDurationMs={DEFAULT_SPIN_DURATION_MS}
            spinButtonLabel="Quay Vòng 2"
            resultLabel={secondaryResult?.label ?? null}
            resultDescription={
              secondaryResult ? "Tận hưởng phần thưởng xứng đáng của bạn!" : null
            }
            resultTone="indigo"
            emptyMessage="Chưa có lựa chọn nào. Hãy thêm phần thưởng ở bên dưới."
            onSpin={handleSpinSecondary}
          />
        )}
      </div>

      {/* Reward options manager */}
      <WheelOptionManager
        options={options}
        isLoading={isLoadingOptions}
        loadError={loadError}
        isSpinning={isSecondarySpinning}
        onRetryLoad={() => void loadOptions()}
        onOptionCreated={handleOptionCreated}
        onOptionDeleted={handleOptionDeleted}
      />
    </div>
  );
}
