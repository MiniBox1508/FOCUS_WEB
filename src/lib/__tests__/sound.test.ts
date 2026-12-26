import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_SOUND_VOLUME,
  PHASE_TRANSITION_DURATION_SEC,
  SESSION_END_BOTH_RELAX_DURATION_SEC,
  SESSION_END_EARLY_DURATION_SEC,
  SESSION_END_SINGLE_MODE_DURATION_SEC,
  SESSION_START_DURATION_SEC,
  SOUND_ENABLED_STORAGE_KEY,
  SOUND_VOLUME_STORAGE_KEY,
  clampSoundVolume,
  computeWheelTickOffsetsMs,
  getMasterVolume,
  playPhaseTransitionSound,
  playSessionEndSound,
  playSessionStartSound,
  playWheelLoseSound,
  playWheelWinSound,
  readSoundEnabledFromStorage,
  readSoundVolumeFromStorage,
  resetSoundEngineForTesting,
  setAudioContextFactoryForTesting,
  setMasterVolume,
  startWheelSpinSound,
  stopAllSounds,
  writeSoundEnabledToStorage,
  writeSoundVolumeToStorage,
} from "../sound";

interface MockOscillator {
  type: OscillatorType;
  frequency: {
    setValueAtTime: ReturnType<typeof vi.fn>;
    exponentialRampToValueAtTime: ReturnType<typeof vi.fn>;
  };
  connect: ReturnType<typeof vi.fn>;
  disconnect: ReturnType<typeof vi.fn>;
  start: ReturnType<typeof vi.fn>;
  stop: ReturnType<typeof vi.fn>;
  onended: (() => void) | null;
}

interface MockGain {
  gain: {
    setValueAtTime: ReturnType<typeof vi.fn>;
    linearRampToValueAtTime: ReturnType<typeof vi.fn>;
    exponentialRampToValueAtTime: ReturnType<typeof vi.fn>;
    setTargetAtTime: ReturnType<typeof vi.fn>;
    cancelScheduledValues: ReturnType<typeof vi.fn>;
  };
  connect: ReturnType<typeof vi.fn>;
  disconnect: ReturnType<typeof vi.fn>;
}

interface MockBiquadFilter {
  type: BiquadFilterType;
  frequency: {
    setValueAtTime: ReturnType<typeof vi.fn>;
  };
  connect: ReturnType<typeof vi.fn>;
  disconnect: ReturnType<typeof vi.fn>;
}

function createMockAudioContext(initialState: AudioContextState = "running") {
  const oscillators: MockOscillator[] = [];
  const gains: MockGain[] = [];
  const filters: MockBiquadFilter[] = [];

  const ctx = {
    state: initialState,
    currentTime: 0,
    destination: { id: "dest" },
    resume: vi.fn(async () => {
      ctx.state = "running";
    }),
    createOscillator: vi.fn(() => {
      const osc: MockOscillator = {
        type: "sine",
        frequency: {
          setValueAtTime: vi.fn(),
          exponentialRampToValueAtTime: vi.fn(),
        },
        connect: vi.fn(),
        disconnect: vi.fn(),
        start: vi.fn(),
        stop: vi.fn(),
        onended: null,
      };
      oscillators.push(osc);
      return osc;
    }),
    createGain: vi.fn(() => {
      const gain: MockGain = {
        gain: {
          setValueAtTime: vi.fn(),
          linearRampToValueAtTime: vi.fn(),
          exponentialRampToValueAtTime: vi.fn(),
          setTargetAtTime: vi.fn(),
          cancelScheduledValues: vi.fn(),
        },
        connect: vi.fn(),
        disconnect: vi.fn(),
      };
      gains.push(gain);
      return gain;
    }),
    createBiquadFilter: vi.fn(() => {
      const filter: MockBiquadFilter = {
        type: "lowpass",
        frequency: {
          setValueAtTime: vi.fn(),
        },
        connect: vi.fn(),
        disconnect: vi.fn(),
      };
      filters.push(filter);
      return filter;
    }),
  };

  return {
    ctx: ctx as unknown as AudioContext,
    raw: ctx,
    oscillators,
    gains,
    filters,
  };
}

function getMaxStopTime(oscillators: MockOscillator[]): number {
  const stopTimes = oscillators
    .map((osc) => osc.stop.mock.calls[0]?.[0])
    .filter((time): time is number => typeof time === "number");
  return stopTimes.length > 0 ? Math.max(...stopTimes) : 0;
}

describe("sound engine (Web Audio API)", () => {
  beforeEach(() => {
    window.localStorage.clear();
    resetSoundEngineForTesting();
  });

  afterEach(() => {
    vi.useRealTimers();
    resetSoundEngineForTesting();
    window.localStorage.clear();
  });

  describe("localStorage & volume helpers", () => {
    it("mặc định trả về true khi chưa lưu và đọc/ghi đúng trạng thái bật/tắt", () => {
      expect(readSoundEnabledFromStorage()).toBe(true);

      writeSoundEnabledToStorage(false);
      expect(window.localStorage.getItem(SOUND_ENABLED_STORAGE_KEY)).toBe(
        "false",
      );
      expect(readSoundEnabledFromStorage()).toBe(false);

      writeSoundEnabledToStorage(true);
      expect(window.localStorage.getItem(SOUND_ENABLED_STORAGE_KEY)).toBe(
        "true",
      );
      expect(readSoundEnabledFromStorage()).toBe(true);
    });

    it("mặc định âm lượng 80, clamp trong 0..100 và đọc/ghi đúng localStorage", () => {
      expect(readSoundVolumeFromStorage()).toBe(DEFAULT_SOUND_VOLUME);
      expect(clampSoundVolume(-15)).toBe(0);
      expect(clampSoundVolume(140)).toBe(100);
      expect(clampSoundVolume(42.6)).toBe(43);
      expect(clampSoundVolume(Number.NaN)).toBe(DEFAULT_SOUND_VOLUME);

      writeSoundVolumeToStorage(45);
      expect(window.localStorage.getItem(SOUND_VOLUME_STORAGE_KEY)).toBe("45");
      expect(readSoundVolumeFromStorage()).toBe(45);

      writeSoundVolumeToStorage(200);
      expect(window.localStorage.getItem(SOUND_VOLUME_STORAGE_KEY)).toBe("100");
      expect(readSoundVolumeFromStorage()).toBe(100);
    });

    it("masterGain được tạo duy nhất nối vào destination và cập nhật theo thời gian thực qua setMasterVolume", () => {
      const mock = createMockAudioContext("running");
      setAudioContextFactoryForTesting(() => mock.ctx);

      playSessionStartSound("BOTH");
      const masterGain = mock.gains[0];
      expect(masterGain.connect).toHaveBeenCalledWith(mock.raw.destination);
      expect(masterGain.gain.setValueAtTime).toHaveBeenCalledWith(0.8, 0);
      expect(getMasterVolume()).toBe(80);

      setMasterVolume(35);
      expect(getMasterVolume()).toBe(35);
      expect(masterGain.gain.setTargetAtTime).toHaveBeenLastCalledWith(
        0.35,
        0,
        0.015,
      );

      setMasterVolume(0);
      expect(getMasterVolume()).toBe(0);
      expect(masterGain.gain.setTargetAtTime).toHaveBeenLastCalledWith(
        0,
        0,
        0.015,
      );
    });
  });

  describe("session cue durations (5s / 10s / 1.2s) & anti-overlap", () => {
    it("bắt đầu phiên BOTH, FOCUS_ONLY và RELAX_ONLY đều kéo dài chính xác 5 giây", () => {
      const modes = ["BOTH", "FOCUS_ONLY", "RELAX_ONLY"] as const;

      for (const mode of modes) {
        resetSoundEngineForTesting();
        const mock = createMockAudioContext("running");
        setAudioContextFactoryForTesting(() => mock.ctx);

        playSessionStartSound(mode);
        expect(mock.oscillators.length).toBeGreaterThan(8);
        expect(mock.filters.length).toBeGreaterThan(0);
        expect(getMaxStopTime(mock.oscillators)).toBeCloseTo(
          SESSION_START_DURATION_SEC,
          2,
        );
      }
    });

    it("chuyển giai đoạn BOTH (kết thúc Tập trung / bắt đầu Thư giãn) kéo dài chính xác 10 giây", () => {
      const mock = createMockAudioContext("running");
      setAudioContextFactoryForTesting(() => mock.ctx);

      playPhaseTransitionSound();
      expect(mock.oscillators.length).toBeGreaterThan(15);
      expect(getMaxStopTime(mock.oscillators)).toBeCloseTo(
        PHASE_TRANSITION_DURATION_SEC,
        2,
      );
    });

    it("kết thúc hoàn thành: BOTH = 5s, FOCUS_ONLY = 10s, RELAX_ONLY = 10s, kết thúc sớm = 1.2s", () => {
      const cases = [
        {
          mode: "BOTH" as const,
          variant: "completed" as const,
          expected: SESSION_END_BOTH_RELAX_DURATION_SEC,
        },
        {
          mode: "FOCUS_ONLY" as const,
          variant: "completed" as const,
          expected: SESSION_END_SINGLE_MODE_DURATION_SEC,
        },
        {
          mode: "RELAX_ONLY" as const,
          variant: "completed" as const,
          expected: SESSION_END_SINGLE_MODE_DURATION_SEC,
        },
        {
          mode: "BOTH" as const,
          variant: "early" as const,
          expected: SESSION_END_EARLY_DURATION_SEC,
        },
      ];

      for (const item of cases) {
        resetSoundEngineForTesting();
        const mock = createMockAudioContext("running");
        setAudioContextFactoryForTesting(() => mock.ctx);

        playSessionEndSound(item.mode, item.variant);
        expect(getMaxStopTime(mock.oscillators)).toBeCloseTo(item.expected, 2);
      }
    });

    it("dừng toàn bộ âm phiên cũ khi phát cue phiên mới để chống chồng âm", () => {
      const mock = createMockAudioContext("running");
      setAudioContextFactoryForTesting(() => mock.ctx);

      playSessionStartSound("BOTH");
      const previousOscillators = [...mock.oscillators];
      expect(previousOscillators.length).toBeGreaterThan(0);

      playPhaseTransitionSound();
      for (const osc of previousOscillators) {
        expect(osc.disconnect).toHaveBeenCalled();
      }
    });
  });

  describe("computeWheelTickOffsetsMs", () => {
    it("tạo chuỗi mốc thời gian tăng dần, giảm tốc về cuối và cách nhau tối thiểu 35ms", () => {
      const offsets = computeWheelTickOffsetsMs({
        durationMs: 4000,
        totalRotationDeg: 1980,
        segmentCount: 6,
      });

      expect(offsets.length).toBeGreaterThanOrEqual(6);
      expect(offsets[0]).toBeGreaterThanOrEqual(0);
      expect(offsets[offsets.length - 1]).toBeLessThanOrEqual(3960);

      for (let i = 1; i < offsets.length; i += 1) {
        expect(offsets[i] - offsets[i - 1]).toBeGreaterThanOrEqual(35);
      }

      const firstGap = offsets[1] - offsets[0];
      const lastGap =
        offsets[offsets.length - 1] - offsets[offsets.length - 2];
      expect(lastGap).toBeGreaterThan(firstGap);
    });
  });

  describe("AudioContext lifecycle & wheel effects", () => {
    it("khởi tạo lười AudioContext và tự resume khi bị suspended", () => {
      const mock = createMockAudioContext("suspended");
      const factory = vi.fn(() => mock.ctx);
      setAudioContextFactoryForTesting(factory);

      expect(factory).not.toHaveBeenCalled();

      playSessionStartSound("FOCUS_ONLY");
      expect(factory).toHaveBeenCalledTimes(1);
      expect(mock.raw.resume).toHaveBeenCalledTimes(1);

      playPhaseTransitionSound();
      expect(factory).toHaveBeenCalledTimes(1);
    });

    it("phát đủ hiệu ứng thắng/thua vòng quay và nối qua masterGain", () => {
      const mock = createMockAudioContext("running");
      setAudioContextFactoryForTesting(() => mock.ctx);

      playWheelWinSound();
      expect(mock.oscillators).toHaveLength(4);

      playWheelLoseSound();
      expect(mock.oscillators).toHaveLength(6);

      const masterGain = mock.gains[0];
      expect(masterGain.connect).toHaveBeenCalledWith(mock.raw.destination);
      for (const osc of mock.oscillators) {
        expect(osc.connect).toHaveBeenCalledTimes(1);
        expect(osc.start).toHaveBeenCalledTimes(1);
        expect(osc.stop).toHaveBeenCalledTimes(1);
      }
      for (const gain of mock.gains.slice(1)) {
        expect(gain.connect).toHaveBeenCalledWith(masterGain);
      }
    });

    it("fallback an toàn (no-op) khi không có Web Audio API", () => {
      setAudioContextFactoryForTesting(() => null);

      expect(() => {
        playSessionStartSound("BOTH");
        playPhaseTransitionSound();
        playSessionEndSound("FOCUS_ONLY", "completed");
        playSessionEndSound("RELAX_ONLY", "early");
        playWheelWinSound();
        playWheelLoseSound();
        const handle = startWheelSpinSound({
          durationMs: 4000,
          totalRotationDeg: 1800,
          segmentCount: 6,
        });
        handle.stop();
        stopAllSounds();
      }).not.toThrow();
    });
  });

  describe("wheel spin tick scheduling & stopping", () => {
    it("phát tick theo thời gian và dừng hẳn khi gọi handle.stop()", () => {
      vi.useFakeTimers();
      const mock = createMockAudioContext("running");
      setAudioContextFactoryForTesting(() => mock.ctx);

      const handle = startWheelSpinSound({
        durationMs: 4000,
        totalRotationDeg: 1800,
        segmentCount: 6,
      });

      vi.advanceTimersByTime(500);
      const countAfter500ms = mock.oscillators.length;
      expect(countAfter500ms).toBeGreaterThan(0);

      handle.stop();
      vi.advanceTimersByTime(4000);
      expect(mock.oscillators.length).toBe(countAfter500ms);
    });

    it("stopAllSounds huỷ toàn bộ tick đang chờ và dừng oscillator đang phát", () => {
      vi.useFakeTimers();
      const mock = createMockAudioContext("running");
      setAudioContextFactoryForTesting(() => mock.ctx);

      playSessionEndSound("BOTH", "completed");
      startWheelSpinSound({
        durationMs: 4000,
        totalRotationDeg: 1800,
        segmentCount: 6,
      });

      vi.advanceTimersByTime(200);
      const countBeforeStop = mock.oscillators.length;
      expect(countBeforeStop).toBeGreaterThanOrEqual(4);

      stopAllSounds();

      for (const osc of mock.oscillators) {
        expect(osc.disconnect).toHaveBeenCalled();
      }
      // Skip masterGain at index 0
      for (const gain of mock.gains.slice(1)) {
        expect(gain.gain.cancelScheduledValues).toHaveBeenCalled();
        expect(gain.disconnect).toHaveBeenCalled();
      }

      vi.advanceTimersByTime(4000);
      expect(mock.oscillators.length).toBe(countBeforeStop);
    });
  });
});
