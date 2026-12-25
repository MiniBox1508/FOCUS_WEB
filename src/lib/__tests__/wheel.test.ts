// @vitest-environment node

import { describe, expect, it } from "vitest";
import {
  calculateTargetRotation,
  getSegmentIndexAtRotation,
  pickNextWheelColor,
  PRIMARY_WHEEL_LOSE_LABEL,
  PRIMARY_WHEEL_SEGMENTS,
  PRIMARY_WHEEL_WIN_LABEL,
  shouldUnlockSecondWheel,
  spinPrimaryWheel,
  spinWheel,
  WHEEL_OPTION_COLOR_PALETTE,
} from "@/lib/wheel";

describe("wheel core logic", () => {
  it("defines primary wheel with only Thắng lớn and Xung", () => {
    expect(PRIMARY_WHEEL_SEGMENTS.map((segment) => segment.label)).toEqual([
      PRIMARY_WHEEL_WIN_LABEL,
      PRIMARY_WHEEL_LOSE_LABEL,
    ]);
    expect(PRIMARY_WHEEL_SEGMENTS).toHaveLength(2);
  });

  it("unlocks the second wheel only on Thắng lớn", () => {
    expect(shouldUnlockSecondWheel("Thắng lớn")).toBe(true);
    expect(shouldUnlockSecondWheel("Xung")).toBe(false);
    expect(shouldUnlockSecondWheel("thắng lớn")).toBe(false);
    expect(shouldUnlockSecondWheel("")).toBe(false);
  });

  it("lands primary wheel accurately for win and lose outcomes", () => {
    const winSpin = spinPrimaryWheel({ currentRotationDeg: 0, rng: () => 0.1 });
    expect(winSpin.winner.label).toBe("Thắng lớn");
    expect(winSpin.unlocksSecondWheel).toBe(true);
    expect(getSegmentIndexAtRotation(winSpin.targetRotationDeg, 2)).toBe(0);

    const loseSpin = spinPrimaryWheel({
      currentRotationDeg: winSpin.targetRotationDeg,
      rng: () => 0.8,
    });
    expect(loseSpin.winner.label).toBe("Xung");
    expect(loseSpin.unlocksSecondWheel).toBe(false);
    expect(getSegmentIndexAtRotation(loseSpin.targetRotationDeg, 2)).toBe(1);
    expect(loseSpin.targetRotationDeg).toBeGreaterThan(winSpin.targetRotationDeg);
  });

  it("round-trips target rotation and segment lookup across counts and starting angles", () => {
    const startAngles = [0, 37, 180, 725.5, 1940];
    for (const segmentCount of [2, 3, 4, 5, 8]) {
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
