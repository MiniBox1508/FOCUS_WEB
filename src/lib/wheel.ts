export interface WheelSegment {
  id: string;
  label: string;
  color: string;
}

export interface SpinResult<T extends WheelSegment> {
  winner: T;
  winnerIndex: number;
  targetRotationDeg: number;
}

export interface PrimarySpinResult extends SpinResult<WheelSegment> {
  unlocksSecondWheel: boolean;
}

export const PRIMARY_WHEEL_WIN_LABEL = "Thắng lớn";
export const PRIMARY_WHEEL_LOSE_LABEL = "Xung";

export const PRIMARY_WHEEL_SEGMENTS: readonly WheelSegment[] = [
  { id: "win", label: PRIMARY_WHEEL_WIN_LABEL, color: "#10b981" },
  { id: "lose", label: PRIMARY_WHEEL_LOSE_LABEL, color: "#f43f5e" },
] as const;

export const WHEEL_OPTION_COLOR_PALETTE: readonly string[] = [
  "#f59e0b",
  "#10b981",
  "#6366f1",
  "#ec4899",
  "#0ea5e9",
  "#8b5cf6",
  "#ef4444",
  "#14b8a6",
] as const;

export function pickNextWheelColor(existingColors: readonly string[]): string {
  const used = new Set(existingColors.map((color) => color.trim().toLowerCase()));
  for (const candidate of WHEEL_OPTION_COLOR_PALETTE) {
    if (!used.has(candidate.toLowerCase())) {
      return candidate;
    }
  }
  return WHEEL_OPTION_COLOR_PALETTE[
    existingColors.length % WHEEL_OPTION_COLOR_PALETTE.length
  ];
}

export function shouldUnlockSecondWheel(primaryResultLabel: string): boolean {
  return primaryResultLabel === PRIMARY_WHEEL_WIN_LABEL;
}

export function getSegmentIndexAtRotation(
  rotationDeg: number,
  segmentCount: number,
): number {
  if (!Number.isInteger(segmentCount) || segmentCount <= 0) {
    throw new RangeError("segmentCount must be a positive integer");
  }

  const pointerAngle = (((360 - (rotationDeg % 360)) % 360) + 360) % 360;
  const segmentAngle = 360 / segmentCount;
  return Math.floor(pointerAngle / segmentAngle) % segmentCount;
}

export function calculateTargetRotation(params: {
  currentRotationDeg?: number;
  targetIndex: number;
  segmentCount: number;
  extraSpins?: number;
  offsetRatio?: number;
}): number {
  const {
    currentRotationDeg = 0,
    targetIndex,
    segmentCount,
    extraSpins = 5,
    offsetRatio = 0.5,
  } = params;

  if (!Number.isInteger(segmentCount) || segmentCount < 1) {
    throw new RangeError("segmentCount must be a positive integer");
  }
  if (!Number.isInteger(targetIndex) || targetIndex < 0 || targetIndex >= segmentCount) {
    throw new RangeError(
      `targetIndex must be between 0 and ${segmentCount - 1}`,
    );
  }

  const clampedOffset = Math.min(Math.max(offsetRatio, 0.15), 0.85);
  const segmentAngle = 360 / segmentCount;
  const targetWheelAngle = (targetIndex + clampedOffset) * segmentAngle;
  const desiredMod = (360 - (targetWheelAngle % 360)) % 360;
  const currentMod = ((currentRotationDeg % 360) + 360) % 360;
  const deltaMod = (desiredMod - currentMod + 360) % 360;
  const spins = Math.max(1, Math.floor(extraSpins));

  return currentRotationDeg + spins * 360 + deltaMod;
}

export function spinWheel<T extends WheelSegment>(
  segments: readonly T[],
  options?: {
    currentRotationDeg?: number;
    extraSpins?: number;
    rng?: () => number;
  },
): SpinResult<T> {
  if (segments.length === 0) {
    throw new Error("Cannot spin an empty wheel");
  }

  const rng = options?.rng ?? Math.random;
  const raw = rng();
  const normalized = Number.isFinite(raw) ? Math.min(Math.max(raw, 0), 0.9999999999) : 0;
  const winnerIndex = Math.floor(normalized * segments.length);
  const offsetRatio = 0.15 + normalized * 0.7;

  const targetRotationDeg = calculateTargetRotation({
    currentRotationDeg: options?.currentRotationDeg ?? 0,
    targetIndex: winnerIndex,
    segmentCount: segments.length,
    extraSpins: options?.extraSpins ?? 5,
    offsetRatio,
  });

  return {
    winner: segments[winnerIndex],
    winnerIndex,
    targetRotationDeg,
  };
}

export function spinPrimaryWheel(options?: {
  currentRotationDeg?: number;
  extraSpins?: number;
  rng?: () => number;
}): PrimarySpinResult {
  const result = spinWheel(PRIMARY_WHEEL_SEGMENTS, options);
  return {
    ...result,
    unlocksSecondWheel: shouldUnlockSecondWheel(result.winner.label),
  };
}
