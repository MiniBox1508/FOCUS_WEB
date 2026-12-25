import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  SOUND_ENABLED_STORAGE_KEY,
  computeWheelTickOffsetsMs,
  playPhaseTransitionSound,
  playSessionEndSound,
  playSessionStartSound,
  playWheelLoseSound,
  playWheelWinSound,
  readSoundEnabledFromStorage,
  resetSoundEngineForTesting,
  setAudioContextFactoryForTesting,
  startWheelSpinSound,
  stopAllSounds,
  writeSoundEnabledToStorage,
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
    cancelScheduledValues: ReturnType<typeof vi.fn>;
  };
  connect: ReturnType<typeof vi.fn>;
  disconnect: ReturnType<typeof vi.fn>;
}

function createMockAudioContext(initialState: AudioContextState = "running") {
  const oscillators: MockOscillator[] = [];
  const gains: MockGain[] = [];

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
          cancelScheduledValues: vi.fn(),
        },
        connect: vi.fn(),
        disconnect: vi.fn(),
      };
      gains.push(gain);
      return gain;
    }),
  };

  return {
    ctx: ctx as unknown as AudioContext,
    raw: ctx,
    oscillators,
    gains,
  };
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

  describe("localStorage helpers", () => {
    it("mặc định trả về true khi chưa lưu và đọc/ghi đúng trạng thái", () => {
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

      // Decelerating curve: gap near the end is larger than gap near the start
      const firstGap = offsets[1] - offsets[0];
      const lastGap =
        offsets[offsets.length - 1] - offsets[offsets.length - 2];
      expect(lastGap).toBeGreaterThan(firstGap);
    });
  });

  describe("AudioContext lifecycle & synthesized tones", () => {
    it("khởi tạo lười AudioContext và tự resume khi bị suspended", () => {
      const mock = createMockAudioContext("suspended");
      const factory = vi.fn(() => mock.ctx);
      setAudioContextFactoryForTesting(factory);

      expect(factory).not.toHaveBeenCalled();

      playSessionStartSound();
      expect(factory).toHaveBeenCalledTimes(1);
      expect(mock.raw.resume).toHaveBeenCalledTimes(1);

      // Subsequent calls reuse the same AudioContext instance
      playPhaseTransitionSound();
      expect(factory).toHaveBeenCalledTimes(1);
    });

    it("phát đủ các hiệu ứng start, phase transition, end (completed/early), win và lose", () => {
      const mock = createMockAudioContext("running");
      setAudioContextFactoryForTesting(() => mock.ctx);

      playSessionStartSound();
      expect(mock.oscillators).toHaveLength(2);

      playPhaseTransitionSound();
      expect(mock.oscillators).toHaveLength(4);

      playSessionEndSound("completed");
      expect(mock.oscillators).toHaveLength(8);

      playSessionEndSound("early");
      expect(mock.oscillators).toHaveLength(10);

      playWheelWinSound();
      expect(mock.oscillators).toHaveLength(14);

      playWheelLoseSound();
      expect(mock.oscillators).toHaveLength(16);

      for (const osc of mock.oscillators) {
        expect(osc.connect).toHaveBeenCalledTimes(1);
        expect(osc.start).toHaveBeenCalledTimes(1);
        expect(osc.stop).toHaveBeenCalledTimes(1);
      }
      for (const gain of mock.gains) {
        expect(gain.connect).toHaveBeenCalledWith(mock.raw.destination);
      }
    });

    it("fallback an toàn (no-op) khi không có Web Audio API", () => {
      setAudioContextFactoryForTesting(() => null);

      expect(() => {
        playSessionStartSound();
        playPhaseTransitionSound();
        playSessionEndSound("completed");
        playSessionEndSound("early");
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

      playSessionEndSound("completed");
      startWheelSpinSound({
        durationMs: 4000,
        totalRotationDeg: 1800,
        segmentCount: 6,
      });

      vi.advanceTimersByTime(200);
      const countBeforeStop = mock.oscillators.length;
      expect(countBeforeStop).toBeGreaterThanOrEqual(4);

      stopAllSounds();

      // Oscillators had stop() called again for immediate cut-off & disconnected
      for (const osc of mock.oscillators) {
        expect(osc.disconnect).toHaveBeenCalled();
      }
      for (const gain of mock.gains) {
        expect(gain.gain.cancelScheduledValues).toHaveBeenCalled();
        expect(gain.disconnect).toHaveBeenCalled();
      }

      // No further ticks fire after stopAllSounds()
      vi.advanceTimersByTime(4000);
      expect(mock.oscillators.length).toBe(countBeforeStop);
    });
  });
});
