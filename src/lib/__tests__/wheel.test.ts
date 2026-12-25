// @vitest-environment node

import { describe, expect, it, vi } from "vitest";
import {
  calculateTargetRotation,
  expandWheelSegments,
  getRandomUnitFloat,
  getSegmentIndexAtRotation,
  getUnbiasedRandomInt,
  MIN_WHEEL_SEGMENTS,
  pickNextWheelColor,
  PRIMARY_WHEEL_LOSE_LABEL,
  PRIMARY_WHEEL_SEGMENTS,
  PRIMARY_WHEEL_WIN_LABEL,
  shouldUnlockSecondWheel,
  spinPrimaryWheel,
  spinWheel,
  WHEEL_OPTION_COLOR_PALETTE,
  type WheelSegment,
} from "@/lib/wheel";

function makeSegments(count: number): WheelSegment[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `seg-${index + 1}`,
    label: `Mục ${index + 1}`,
    color: WHEEL_OPTION_COLOR_PALETTE[index % WHEEL_OPTION_COLOR_PALETTE.length],
  }));
}

function createSequenceRng(values: number[]): () => number {
  let index = 0;
  return () => {
    if (index >= values.length) {
      throw new Error("Sequence RNG exhausted");
    }
    return values[index++];
  };
}

describe("wheel core logic", () => {
  it("defines primary wheel with only Thắng lớn and Xung", () => {
    expect(PRIMARY_WHEEL_SEGMENTS.map((segment) => segment.label)).toEqual([
      PRIMARY_WHEEL_WIN_LABEL,
      PRIMARY_WHEEL_LOSE_LABEL,
    ]);
    expect(PRIMARY_WHEEL_SEGMENTS).toHaveLength(2);
    expect(MIN_WHEEL_SEGMENTS).toBe(6);
  });

  it("expands wheels with fewer than 6 segments equally and interleaved", () => {
    const expectedCounts: Array<[number, number]> = [
      [0, 0],
      [1, 6],
      [2, 6],
      [3, 6],
      [4, 8],
      [5, 10],
      [6, 6],
      [7, 7],
    ];

    for (const [inputCount, expectedTotal] of expectedCounts) {
      const originals = makeSegments(inputCount);
      const expanded = expandWheelSegments(originals);

      expect(expanded).toHaveLength(expectedTotal);
      if (inputCount === 0) continue;

      expect(expanded.length % inputCount).toBe(0);
      const expectedRepeat = expectedTotal / inputCount;

      for (const original of originals) {
        const matches = expanded.filter((item) => item.id === original.id);
        expect(matches).toHaveLength(expectedRepeat);
        for (const match of matches) {
          expect(match).toBe(original);
        }
      }

      if (inputCount >= 2) {
        for (let i = 1; i < expanded.length; i++) {
          expect(expanded[i].id).not.toBe(expanded[i - 1].id);
        }
      }
    }

    expect(() => expandWheelSegments(makeSegments(2), 0)).toThrow(RangeError);
    expect(() => expandWheelSegments(makeSegments(2), -3)).toThrow(RangeError);
    expect(() => expandWheelSegments(makeSegments(2), 2.5)).toThrow(RangeError);
  });

  it("uses rejection sampling to eliminate modulo bias", () => {
    // For maxExclusive = 6, limit = floor(2^32 / 6) * 6 = 4294967292
    const rng = vi.fn(createSequenceRng([4294967292, 4294967295, 4294967293, 7]));
    const result = getUnbiasedRandomInt(6, rng);

    expect(result).toBe(1);
    expect(rng).toHaveBeenCalledTimes(4);

    expect(getUnbiasedRandomInt(1, rng)).toBe(0);
    expect(() => getUnbiasedRandomInt(0, rng)).toThrow(RangeError);
    expect(() => getUnbiasedRandomInt(-1, rng)).toThrow(RangeError);
    expect(() => getUnbiasedRandomInt(1.5, rng)).toThrow(RangeError);
    expect(() => getUnbiasedRandomInt(6, () => Number.NaN)).toThrow(RangeError);
    expect(() => getRandomUnitFloat(() => Number.POSITIVE_INFINITY)).toThrow(
      RangeError,
    );
  });

  it("unlocks the second wheel only on Thắng lớn", () => {
    expect(shouldUnlockSecondWheel("Thắng lớn")).toBe(true);
    expect(shouldUnlockSecondWheel("Xung")).toBe(false);
    expect(shouldUnlockSecondWheel("thắng lớn")).toBe(false);
    expect(shouldUnlockSecondWheel("")).toBe(false);
  });

  it("lands expanded primary wheel accurately for win and lose outcomes", () => {
    let previousRotation = 0;
    for (let targetIndex = 0; targetIndex < 6; targetIndex++) {
      const spin = spinPrimaryWheel({
        currentRotationDeg: previousRotation,
        randomUint32: createSequenceRng([targetIndex, 0x8000_0000]),
      });
      const expectedWin = targetIndex % 2 === 0;

      expect(spin.segmentCount).toBe(6);
      expect(spin.winnerIndex).toBe(targetIndex);
      expect(spin.winner.label).toBe(expectedWin ? "Thắng lớn" : "Xung");
      expect(spin.unlocksSecondWheel).toBe(expectedWin);
      expect(
        getSegmentIndexAtRotation(spin.targetRotationDeg, spin.segmentCount),
      ).toBe(targetIndex);
      expect(spin.targetRotationDeg).toBeGreaterThan(previousRotation);
      previousRotation = spin.targetRotationDeg;
    }
  });

  it("draws an independent offsetRatio within [0.15, 0.85] for the same winnerIndex", () => {
    const nearStart = spinPrimaryWheel({
      currentRotationDeg: 0,
      extraSpins: 5,
      randomUint32: createSequenceRng([0, 0]),
    });
    const nearEnd = spinPrimaryWheel({
      currentRotationDeg: 0,
      extraSpins: 5,
      randomUint32: createSequenceRng([0, 0xffff_ffff]),
    });

    expect(nearStart.winnerIndex).toBe(0);
    expect(nearEnd.winnerIndex).toBe(0);
    expect(
      getSegmentIndexAtRotation(
        nearStart.targetRotationDeg,
        nearStart.segmentCount,
      ),
    ).toBe(0);
    expect(
      getSegmentIndexAtRotation(nearEnd.targetRotationDeg, nearEnd.segmentCount),
    ).toBe(0);

    // 0.7 * (360 / 6) = 42 degrees difference inside the same 60-degree slice
    const diff = Math.abs(nearStart.targetRotationDeg - nearEnd.targetRotationDeg);
    expect(diff).toBeGreaterThan(40);
    expect(diff).toBeLessThan(43);
  });

  it("uses real crypto.getRandomValues cleanly across repeated spins", () => {
    let winCount = 0;
    let loseCount = 0;
    let rotation = 0;

    for (let i = 0; i < 200; i++) {
      const spin = spinPrimaryWheel({ currentRotationDeg: rotation });
      expect(spin.segmentCount).toBe(6);
      expect(
        getSegmentIndexAtRotation(spin.targetRotationDeg, spin.segmentCount),
      ).toBe(spin.winnerIndex);
      if (spin.unlocksSecondWheel) winCount++;
      else loseCount++;
      rotation = spin.targetRotationDeg;
    }

    expect(winCount).toBeGreaterThan(0);
    expect(loseCount).toBeGreaterThan(0);

    const rewardSegments = makeSegments(3);
    const counts = new Map<string, number>();
    rotation = 0;

    for (let i = 0; i < 300; i++) {
      const spin = spinWheel(rewardSegments, { currentRotationDeg: rotation });
      expect(spin.segmentCount).toBe(6);
      expect(
        getSegmentIndexAtRotation(spin.targetRotationDeg, spin.segmentCount),
      ).toBe(spin.winnerIndex);
      counts.set(spin.winner.id, (counts.get(spin.winner.id) ?? 0) + 1);
      rotation = spin.targetRotationDeg;
    }

    for (const seg of rewardSegments) {
      expect(counts.get(seg.id) ?? 0).toBeGreaterThan(0);
    }
  });

  it("round-trips target rotation and segment lookup across counts and starting angles", () => {
    const startAngles = [0, 37, 180, 725.5, 1940];
    for (const segmentCount of [2, 3, 4, 5, 6, 8]) {
      for (let targetIndex = 0; targetIndex < segmentCount; targetIndex++) {
        for (const currentRotationDeg of startAngles) {
          const targetRotationDeg = calculateTargetRotation({
            currentRotationDeg,
            targetIndex,
            segmentCount,
            extraSpins: 4,
            offsetRatio: 0.5,
          });
          expect(targetRotationDeg).toBeGreaterThanOrEqual(
            currentRotationDeg + 4 * 360,
          );
          expect(
            getSegmentIndexAtRotation(targetRotationDeg, segmentCount),
          ).toBe(targetIndex);
        }
      }
    }
  });

  it("throws when spinning an empty wheel or querying invalid counts", () => {
    expect(() => spinWheel([])).toThrow("Cannot spin an empty wheel");
    expect(() => getSegmentIndexAtRotation(0, 0)).toThrow(RangeError);
    expect(() =>
      calculateTargetRotation({ targetIndex: 3, segmentCount: 3 }),
    ).toThrow(RangeError);
  });

  it("picks unused palette colors and wraps when exhausted", () => {
    expect(pickNextWheelColor([])).toBe(WHEEL_OPTION_COLOR_PALETTE[0]);
    expect(pickNextWheelColor(["#f59e0b", "#10B981"])).toBe(
      WHEEL_OPTION_COLOR_PALETTE[2],
    );
    expect(pickNextWheelColor(WHEEL_OPTION_COLOR_PALETTE)).toBe(
      WHEEL_OPTION_COLOR_PALETTE[0],
    );
  });
});
