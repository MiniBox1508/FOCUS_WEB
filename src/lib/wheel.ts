export interface WheelSegment {
  id: string;
  label: string;
  color: string;
}

export interface SpinResult<T extends WheelSegment> {
  winner: T;
  winnerIndex: number;
  segmentCount: number;
  targetRotationDeg: number;
}

export interface PrimarySpinResult extends SpinResult<WheelSegment> {
  unlocksSecondWheel: boolean;
}

export interface SpinWheelOptions {
  currentRotationDeg?: number;
  extraSpins?: number;
  minSegments?: number;
  randomUint32?: () => number;
}

export const MIN_WHEEL_SEGMENTS = 6;
const UINT32_RANGE = 0x1_0000_0000;
const MAX_REJECTION_ATTEMPTS = 1024;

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

export function expandWheelSegments<T extends WheelSegment>(
  segments: readonly T[],
  minSegments = MIN_WHEEL_SEGMENTS,
): T[] {
  if (!Number.isInteger(minSegments) || minSegments < 1) {
    throw new RangeError("minSegments must be a positive integer");
  }
  if (segments.length === 0) {
    return [];
  }

  const repeatCount = Math.max(1, Math.ceil(minSegments / segments.length));
  const expanded: T[] = [];
  for (let round = 0; round < repeatCount; round++) {
    for (const segment of segments) {
      expanded.push(segment);
    }
  }
  return expanded;
}

export function defaultRandomUint32(): number {
  const cryptoApi = globalThis.crypto;
  if (!cryptoApi || typeof cryptoApi.getRandomValues !== "function") {
    throw new Error("Web Crypto API (crypto.getRandomValues) is not available");
  }

  const buffer = new Uint32Array(1);
  cryptoApi.getRandomValues(buffer);
  return buffer[0];
}

export function getUnbiasedRandomInt(
  maxExclusive: number,
  randomUint32: () => number = defaultRandomUint32,
): number {
  if (
    !Number.isInteger(maxExclusive) ||
    maxExclusive < 1 ||
    maxExclusive > UINT32_RANGE
  ) {
    throw new RangeError(
      `maxExclusive must be an integer between 1 and ${UINT32_RANGE}`,
    );
  }
  if (maxExclusive === 1) {
    return 0;
  }

  const limit = Math.floor(UINT32_RANGE / maxExclusive) * maxExclusive;

  for (let attempt = 0; attempt < MAX_REJECTION_ATTEMPTS; attempt++) {
    const raw = randomUint32();
    if (!Number.isFinite(raw)) {
      throw new RangeError("randomUint32 must return a finite number");
    }
    const value = raw >>> 0;
    if (value < limit) {
      return value % maxExclusive;
    }
  }

  throw new Error(
    `Rejection sampling exceeded ${MAX_REJECTION_ATTEMPTS} attempts`,
  );
}

export function getRandomUnitFloat(
  randomUint32: () => number = defaultRandomUint32,
): number {
  const raw = randomUint32();
  if (!Number.isFinite(raw)) {
    throw new RangeError("randomUint32 must return a finite number");
  }
  return (raw >>> 0) / UINT32_RANGE;
}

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
  options?: SpinWheelOptions,
): SpinResult<T> {
  if (segments.length === 0) {
    throw new Error("Cannot spin an empty wheel");
  }

  const expandedSegments = expandWheelSegments(
    segments,
    options?.minSegments ?? MIN_WHEEL_SEGMENTS,
  );
  const randomUint32 = options?.randomUint32 ?? defaultRandomUint32;

  const winnerIndex = getUnbiasedRandomInt(
    expandedSegments.length,
    randomUint32,
  );
  const offsetUnit = getRandomUnitFloat(randomUint32);
  const offsetRatio = 0.15 + offsetUnit * 0.7;

  const targetRotationDeg = calculateTargetRotation({
    currentRotationDeg: options?.currentRotationDeg ?? 0,
    targetIndex: winnerIndex,
    segmentCount: expandedSegments.length,
    extraSpins: options?.extraSpins ?? 5,
    offsetRatio,
  });

  return {
    winner: expandedSegments[winnerIndex],
    winnerIndex,
    segmentCount: expandedSegments.length,
    targetRotationDeg,
  };
}

export function spinPrimaryWheel(
  options?: SpinWheelOptions,
): PrimarySpinResult {
  const result = spinWheel(PRIMARY_WHEEL_SEGMENTS, options);
  return {
    ...result,
    unlocksSecondWheel: shouldUnlockSecondWheel(result.winner.label),
  };
}
