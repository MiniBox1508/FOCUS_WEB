export const SOUND_ENABLED_STORAGE_KEY = "focus_app_sound_enabled_v1";

export interface WheelSpinSoundOptions {
  durationMs?: number;
  totalRotationDeg?: number;
  segmentCount?: number;
}

export interface SoundPlaybackHandle {
  stop: () => void;
}

export type SessionEndSoundVariant = "completed" | "early";

export type AudioContextFactory = () => AudioContext | null;

type OscillatorKind = OscillatorType;

interface ToneConfig {
  frequency: number;
  endFrequency?: number;
  type: OscillatorKind;
  startOffsetSec: number;
  durationSec: number;
  peakGain: number;
  attackSec?: number;
}

const NOOP_HANDLE: SoundPlaybackHandle = {
  stop: () => {},
};

let sharedAudioContext: AudioContext | null = null;
let customAudioContextFactory: AudioContextFactory | null = null;
const activeStoppers = new Set<() => void>();

export function readSoundEnabledFromStorage(): boolean {
  if (typeof window === "undefined") {
    return true;
  }

  try {
    const raw = window.localStorage.getItem(SOUND_ENABLED_STORAGE_KEY);
    return raw !== "false";
  } catch {
    return true;
  }
}

export function writeSoundEnabledToStorage(enabled: boolean): void {
  if (typeof window === "undefined") {
    return;
  }

  try {
    window.localStorage.setItem(
      SOUND_ENABLED_STORAGE_KEY,
      enabled ? "true" : "false",
    );
  } catch {
    // Ignore storage quota or privacy-mode errors
  }
}

export function setAudioContextFactoryForTesting(
  factory: AudioContextFactory | null,
): void {
  customAudioContextFactory = factory;
}

export function resetSoundEngineForTesting(): void {
  stopAllSounds();
  sharedAudioContext = null;
  customAudioContextFactory = null;
}

function getAudioContext(): AudioContext | null {
  if (sharedAudioContext && sharedAudioContext.state !== "closed") {
    if (
      sharedAudioContext.state === "suspended" &&
      typeof sharedAudioContext.resume === "function"
    ) {
      Promise.resolve(sharedAudioContext.resume()).catch(() => {});
    }
    return sharedAudioContext;
  }

  let ctx: AudioContext | null = null;

  if (customAudioContextFactory !== null) {
    try {
      ctx = customAudioContextFactory();
    } catch {
      ctx = null;
    }
  } else if (typeof window !== "undefined") {
    const audioWindow = window as Window & {
      webkitAudioContext?: typeof AudioContext;
    };
    const AudioCtx = window.AudioContext ?? audioWindow.webkitAudioContext;
    if (typeof AudioCtx === "function") {
      try {
        ctx = new AudioCtx();
      } catch {
        ctx = null;
      }
    }
  }

  if (!ctx) {
    return null;
  }

  sharedAudioContext = ctx;

  if (ctx.state === "suspended" && typeof ctx.resume === "function") {
    Promise.resolve(ctx.resume()).catch(() => {});
  }

  return ctx;
}

function scheduleTone(ctx: AudioContext, config: ToneConfig): void {
  const startTime = ctx.currentTime + Math.max(0, config.startOffsetSec);
  const endTime = startTime + Math.max(0.01, config.durationSec);
  const attackSec = Math.min(
    Math.max(0.002, config.attackSec ?? 0.012),
    config.durationSec,
  );

  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = config.type;
  osc.frequency.setValueAtTime(Math.max(1, config.frequency), startTime);
  if (typeof config.endFrequency === "number") {
    osc.frequency.exponentialRampToValueAtTime(
      Math.max(1, config.endFrequency),
      endTime,
    );
  }

  gain.gain.setValueAtTime(0.0001, startTime);
  gain.gain.linearRampToValueAtTime(
    Math.max(0.0002, config.peakGain),
    startTime + attackSec,
  );
  gain.gain.exponentialRampToValueAtTime(0.0001, endTime);

  osc.connect(gain);
  gain.connect(ctx.destination);

  let stopped = false;
  const stopper = () => {
    if (stopped) {
      return;
    }
    stopped = true;
    activeStoppers.delete(stopper);

    try {
      if (typeof gain.gain.cancelScheduledValues === "function") {
        gain.gain.cancelScheduledValues(ctx.currentTime);
      }
      gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    } catch {
      // Ignore audio param cleanup errors
    }

    try {
      osc.stop();
    } catch {
      // Ignore if oscillator was already stopped or never started
    }

    try {
      osc.disconnect();
    } catch {
      // Ignore disconnect errors
    }

    try {
      gain.disconnect();
    } catch {
      // Ignore disconnect errors
    }
  };

  activeStoppers.add(stopper);

  osc.onended = () => {
    if (!stopped) {
      stopped = true;
      activeStoppers.delete(stopper);
      try {
        osc.disconnect();
      } catch {
        // Ignore
      }
      try {
        gain.disconnect();
      } catch {
        // Ignore
      }
    }
  };

  try {
    osc.start(startTime);
    osc.stop(endTime + 0.01);
  } catch {
    stopper();
  }
}

export function stopAllSounds(): void {
  const stoppers = [...activeStoppers];
  activeStoppers.clear();
  for (const stopper of stoppers) {
    try {
      stopper();
    } catch {
      // Ignore cleanup errors
    }
  }
}

export function playSessionStartSound(): void {
  const ctx = getAudioContext();
  if (!ctx) {
    return;
  }

  // Gentle rising 2-note chime
  scheduleTone(ctx, {
    frequency: 523.25, // C5
    type: "sine",
    startOffsetSec: 0,
    durationSec: 0.18,
    peakGain: 0.14,
  });
  scheduleTone(ctx, {
    frequency: 659.25, // E5
    type: "sine",
    startOffsetSec: 0.11,
    durationSec: 0.28,
    peakGain: 0.14,
  });
}

export function playPhaseTransitionSound(): void {
  const ctx = getAudioContext();
  if (!ctx) {
    return;
  }

  // Soft 2-note bell transition (Focus -> Relax)
  scheduleTone(ctx, {
    frequency: 659.25, // E5
    type: "sine",
    startOffsetSec: 0,
    durationSec: 0.22,
    peakGain: 0.13,
  });
  scheduleTone(ctx, {
    frequency: 783.99, // G5
    type: "sine",
    startOffsetSec: 0.14,
    durationSec: 0.34,
    peakGain: 0.13,
  });
}

export function playSessionEndSound(
  variant: SessionEndSoundVariant = "completed",
): void {
  const ctx = getAudioContext();
  if (!ctx) {
    return;
  }

  if (variant === "early") {
    scheduleTone(ctx, {
      frequency: 659.25, // E5
      type: "sine",
      startOffsetSec: 0,
      durationSec: 0.18,
      peakGain: 0.11,
    });
    scheduleTone(ctx, {
      frequency: 523.25, // C5
      type: "sine",
      startOffsetSec: 0.12,
      durationSec: 0.18,
      peakGain: 0.11,
    });
    return;
  }

  // Completed harmonic bell arpeggio (C5 - E5 - G5 - C6)
  const notes = [523.25, 659.25, 783.99, 1046.5];
  notes.forEach((frequency, index) => {
    scheduleTone(ctx, {
      frequency,
      type: "sine",
      startOffsetSec: index * 0.12,
      durationSec: 0.5,
      peakGain: 0.15,
    });
  });
}

/**
 * Computes wheel tick timestamps matching SpinWheel's CSS easing curve:
 * cubic-bezier(0.16, 1, 0.3, 1).
 * Because y(u) = 3(1-u)^2*u*1 + 3(1-u)*u^2*1 + u^3 = 1 - (1-u)^3,
 * solving y(u) = p yields u = 1 - cbrt(1 - p).
 */
export function computeWheelTickOffsetsMs(
  options?: WheelSpinSoundOptions,
): number[] {
  const durationMs = Math.max(200, options?.durationMs ?? 4000);
  const segmentCount = Math.max(1, options?.segmentCount ?? 6);
  const totalRotationDeg = Math.max(
    360,
    Math.abs(options?.totalRotationDeg ?? 1800),
  );

  const rawTicks = Math.min(
    48,
    Math.max(6, Math.round(totalRotationDeg / (360 / segmentCount))),
  );

  const maxOffsetMs = durationMs - 40;
  const offsets: number[] = [];

  for (let k = 1; k <= rawTicks; k += 1) {
    const p = k / (rawTicks + 0.5);
    const u = 1 - Math.cbrt(1 - p);
    const oneMinusU = 1 - u;
    const x =
      3 * oneMinusU * oneMinusU * u * 0.16 +
      3 * oneMinusU * u * u * 0.3 +
      u * u * u;
    const offsetMs = Math.round(x * durationMs);

    if (offsetMs < 0 || offsetMs > maxOffsetMs) {
      continue;
    }

    if (offsets.length === 0 || offsetMs - offsets[offsets.length - 1] >= 35) {
      offsets.push(offsetMs);
    }
  }

  return offsets;
}

export function startWheelSpinSound(
  options?: WheelSpinSoundOptions,
): SoundPlaybackHandle {
  const ctx = getAudioContext();
  if (!ctx) {
    return NOOP_HANDLE;
  }

  const offsets = computeWheelTickOffsetsMs(options);
  if (offsets.length === 0) {
    return NOOP_HANDLE;
  }

  const timerIds: ReturnType<typeof setTimeout>[] = [];
  let remaining = offsets.length;
  let stopped = false;

  const stop = () => {
    if (stopped) {
      return;
    }
    stopped = true;
    activeStoppers.delete(stop);

    while (timerIds.length > 0) {
      const id = timerIds.pop();
      if (id !== undefined) {
        clearTimeout(id);
      }
    }
  };

  activeStoppers.add(stop);

  offsets.forEach((offsetMs, index) => {
    const progress = offsets.length > 1 ? index / (offsets.length - 1) : 1;
    const peakGain = 0.09 - progress * 0.03;

    const timerId = setTimeout(() => {
      if (stopped) {
        return;
      }

      const activeCtx = getAudioContext();
      if (activeCtx) {
        scheduleTone(activeCtx, {
          frequency: 900,
          endFrequency: 260,
          type: "triangle",
          startOffsetSec: 0,
          durationSec: 0.035,
          peakGain,
          attackSec: 0.004,
        });
      }

      remaining -= 1;
      if (remaining <= 0) {
        stopped = true;
        activeStoppers.delete(stop);
      }
    }, offsetMs);

    timerIds.push(timerId);
  });

  return { stop };
}

export function playWheelWinSound(): void {
  const ctx = getAudioContext();
  if (!ctx) {
    return;
  }

  // Upbeat 4-note fanfare
  const notes = [523.25, 659.25, 783.99, 1046.5];
  notes.forEach((frequency, index) => {
    scheduleTone(ctx, {
      frequency,
      type: "triangle",
      startOffsetSec: index * 0.08,
      durationSec: 0.24 + (index === notes.length - 1 ? 0.14 : 0),
      peakGain: 0.15,
    });
  });
}

export function playWheelLoseSound(): void {
  const ctx = getAudioContext();
  if (!ctx) {
    return;
  }

  // Short gentle descending 2-note tone
  scheduleTone(ctx, {
    frequency: 293.66, // D4
    type: "triangle",
    startOffsetSec: 0,
    durationSec: 0.18,
    peakGain: 0.13,
  });
  scheduleTone(ctx, {
    frequency: 220, // A3
    type: "sine",
    startOffsetSec: 0.14,
    durationSec: 0.26,
    peakGain: 0.13,
  });
}
