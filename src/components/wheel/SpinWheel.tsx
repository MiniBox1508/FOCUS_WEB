"use client";

import { expandWheelSegments, type WheelSegment } from "@/lib/wheel";

export const DEFAULT_SPIN_DURATION_MS = 4000;

export type SpinWheelTone = "emerald" | "rose" | "indigo";

export interface SpinWheelProps {
  title: string;
  badge?: string;
  description?: string;
  segments: readonly WheelSegment[];
  rotationDeg: number;
  isSpinning: boolean;
  disabled?: boolean;
  spinDurationMs?: number;
  spinButtonLabel: string;
  spinningButtonLabel?: string;
  resultLabel?: string | null;
  resultDescription?: string | null;
  resultTone?: SpinWheelTone;
  emptyMessage?: string;
  testId?: string;
  onSpin: () => void;
}

const CX = 160;
const CY = 160;
const RADIUS = 142;
const HUB_RADIUS = 24;

function polarToCartesian(degFromTop: number, radius: number) {
  const rad = ((degFromTop - 90) * Math.PI) / 180;
  return {
    x: CX + radius * Math.cos(rad),
    y: CY + radius * Math.sin(rad),
  };
}

function describeSlicePath(startDeg: number, endDeg: number): string {
  const start = polarToCartesian(startDeg, RADIUS);
  const end = polarToCartesian(endDeg, RADIUS);
  const largeArcFlag = endDeg - startDeg > 180 ? 1 : 0;

  return [
    `M ${CX} ${CY}`,
    `L ${start.x.toFixed(3)} ${start.y.toFixed(3)}`,
    `A ${RADIUS} ${RADIUS} 0 ${largeArcFlag} 1 ${end.x.toFixed(3)} ${end.y.toFixed(3)}`,
    "Z",
  ].join(" ");
}

function formatSliceLabel(label: string): string {
  if (label.length > 22) {
    return `${label.slice(0, 21)}…`;
  }
  return label;
}

function getSliceFontSize(segmentCount: number, labelLength: number): number {
  let baseSize: number;
  if (segmentCount <= 2) {
    baseSize = 15;
  } else if (segmentCount <= 6) {
    baseSize = 12;
  } else if (segmentCount <= 8) {
    baseSize = 11;
  } else {
    baseSize = 10;
  }

  if (labelLength > 15) {
    return Math.max(9, baseSize - 1.5);
  }
  return baseSize;
}

function getResultToneClasses(tone: SpinWheelTone): string {
  switch (tone) {
    case "emerald":
      return "border-emerald-200 bg-emerald-50 text-emerald-900";
    case "rose":
      return "border-rose-200 bg-rose-50 text-rose-900";
    default:
      return "border-indigo-200 bg-indigo-50 text-indigo-900";
  }
}

export function SpinWheel({
  title,
  badge,
  description,
  segments,
  rotationDeg,
  isSpinning,
  disabled = false,
  spinDurationMs = DEFAULT_SPIN_DURATION_MS,
  spinButtonLabel,
  spinningButtonLabel = "Đang quay...",
  resultLabel = null,
  resultDescription = null,
  resultTone = "indigo",
  emptyMessage = "Chưa có lựa chọn nào cho vòng quay này.",
  testId,
  onSpin,
}: SpinWheelProps) {
  const displaySegments = expandWheelSegments(segments);
  const segmentCount = displaySegments.length;
  const segmentAngle = segmentCount > 0 ? 360 / segmentCount : 0;

  return (
    <div
      data-testid={testId}
      className="flex flex-col items-center justify-between space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-7"
    >
      {/* Header */}
      <div className="w-full space-y-1.5 text-center">
        {badge && (
          <span className="inline-flex items-center rounded-full border border-indigo-200 bg-indigo-50 px-3 py-0.5 text-xs font-semibold text-indigo-700">
            {badge}
          </span>
        )}
        <h2 className="text-xl font-bold tracking-tight text-slate-900">
          {title}
        </h2>
        {description && (
          <p className="text-sm text-slate-600">{description}</p>
        )}
      </div>

      {/* Wheel visual */}
      {segmentCount === 0 ? (
        <div className="flex h-64 w-64 items-center justify-center rounded-full border-2 border-dashed border-slate-300 bg-slate-50 px-6 text-center text-sm text-slate-500">
          {emptyMessage}
        </div>
      ) : (
        <div className="relative mx-auto flex h-72 w-72 items-center justify-center sm:h-80 sm:w-80">
          {/* Fixed top pointer (12 o'clock) */}
          <svg
            viewBox="0 0 36 32"
            aria-hidden="true"
            className="pointer-events-none absolute -top-2 left-1/2 z-20 h-9 w-9 -translate-x-1/2 drop-shadow-md"
          >
            <path
              d="M 18 30 L 4 6 Q 18 2 32 6 Z"
              fill="#0f172a"
              stroke="#ffffff"
              strokeWidth="2.5"
              strokeLinejoin="round"
            />
          </svg>

          {/* Outer ring backdrop */}
          <div className="relative h-full w-full rounded-full bg-slate-100 p-1 shadow-inner">
            <div
              data-testid={testId ? `${testId}-rotor` : undefined}
              className="h-full w-full will-change-transform"
              style={{
                transform: `rotate(${rotationDeg}deg)`,
                transition: `transform ${spinDurationMs}ms cubic-bezier(0.16, 1, 0.3, 1)`,
              }}
            >
              <svg
                viewBox="0 0 320 320"
                className="h-full w-full"
                role="img"
                aria-label={`${title}: ${segments.map((s) => s.label).join(", ")}`}
              >
                {/* Outer border ring */}
                <circle
                  cx={CX}
                  cy={CY}
                  r={RADIUS + 5}
                  fill="#ffffff"
                  stroke="#e2e8f0"
                  strokeWidth="3"
                />

                {segmentCount === 1 ? (
                  <g>
                    <title>{displaySegments[0].label}</title>
                    <circle
                      cx={CX}
                      cy={CY}
                      r={RADIUS}
                      fill={displaySegments[0].color}
                      stroke="#ffffff"
                      strokeWidth="2"
                    />
                    <text
                      x={CX}
                      y={88}
                      fill="#ffffff"
                      fontSize="15"
                      fontWeight="700"
                      textAnchor="middle"
                      dominantBaseline="middle"
                    >
                      {formatSliceLabel(displaySegments[0].label)}
                    </text>
                  </g>
                ) : (
                  displaySegments.map((segment, index) => {
                    const startDeg = index * segmentAngle;
                    const endDeg = (index + 1) * segmentAngle;
                    const midDeg = (index + 0.5) * segmentAngle;
                    const labelRadius = segmentCount <= 2 ? 82 : 90;
                    const labelPos = polarToCartesian(midDeg, labelRadius);
                    const textRotation =
                      midDeg > 180 ? midDeg + 90 : midDeg - 90;
                    const fontSize = getSliceFontSize(
                      segmentCount,
                      segment.label.length,
                    );

                    return (
                      <g key={`${segment.id}-${index}`}>
                        <title>{segment.label}</title>
                        <path
                          d={describeSlicePath(startDeg, endDeg)}
                          fill={segment.color}
                          stroke="#ffffff"
                          strokeWidth="2"
                        />
                        <text
                          x={labelPos.x.toFixed(3)}
                          y={labelPos.y.toFixed(3)}
                          fill="#ffffff"
                          fontSize={fontSize}
                          fontWeight="700"
                          textAnchor="middle"
                          dominantBaseline="middle"
                          transform={`rotate(${textRotation.toFixed(2)} ${labelPos.x.toFixed(3)} ${labelPos.y.toFixed(3)})`}
                          style={{
                            textShadow: "0 1px 2px rgba(15, 23, 42, 0.35)",
                          }}
                        >
                          {formatSliceLabel(segment.label)}
                        </text>
                      </g>
                    );
                  })
                )}

                {/* Center hub */}
                <circle
                  cx={CX}
                  cy={CY}
                  r={HUB_RADIUS}
                  fill="#0f172a"
                  stroke="#ffffff"
                  strokeWidth="4"
                />
                <circle cx={CX} cy={CY} r={8} fill="#f8fafc" />
              </svg>
            </div>
          </div>
        </div>
      )}

      {/* Spin button */}
      <button
        type="button"
        onClick={onSpin}
        disabled={disabled || isSpinning || segmentCount === 0}
        className="inline-flex w-full max-w-xs items-center justify-center gap-2 rounded-xl bg-indigo-600 px-6 py-3 text-base font-semibold text-white shadow-sm transition-colors hover:bg-indigo-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {isSpinning ? spinningButtonLabel : spinButtonLabel}
      </button>

      {/* Result announcement */}
      {resultLabel && !isSpinning && (
        <div
          data-testid={testId ? `${testId}-result` : undefined}
          className={`w-full rounded-xl border px-4 py-3 text-center ${getResultToneClasses(resultTone)}`}
        >
          <p className="text-xs font-medium uppercase tracking-wide opacity-80">
            Kết quả
          </p>
          <p className="mt-0.5 text-lg font-bold">{resultLabel}</p>
          {resultDescription && (
            <p className="mt-1 text-sm opacity-90">{resultDescription}</p>
          )}
        </div>
      )}
    </div>
  );
}
