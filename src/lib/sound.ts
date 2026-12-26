import type { SessionMode } from "./timer";

export const SOUND_ENABLED_STORAGE_KEY = "focus_app_sound_enabled_v1";
export const SOUND_VOLUME_STORAGE_KEY = "focus_app_sound_volume_v1";
export const DEFAULT_SOUND_VOLUME = 80;

export const SESSION_START_DURATION_SEC = 5;
export const PHASE_TRANSITION_DURATION_SEC = 10;
export const SESSION_END_SINGLE_MODE_DURATION_SEC = 10;
export const SESSION_END_BOTH_RELAX_DURATION_SEC = 5;
export const SESSION_END_EARLY_DURATION_SEC = 1.2;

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
type StopperBucket = "session" | "effect";

interface ToneConfig {
  frequency: number;
  endFrequency?: number;
  type: OscillatorKind;
  startOffsetSec: number;
  durationSec: number;
  peakGain: number;
  attackSec?: number;
  lowpassHz?: number;
}

interface BellNoteConfig {
  frequency: number;
  startOffsetSec: number;
  durationSec: number;
  peakGain: number;
  overtoneRatio?: number;
  overtoneGainFactor?: number;
  overtoneLowpassHz?: number;
}

interface WarmPadConfig {
  frequencies: readonly number[];
  startOffsetSec: number;
  durationSec: number;
  peakGain: number;
  lowpassHz?: number;
  attackSec?: number;
  releaseSec?: number;
  type?: OscillatorKind;
}

const NOOP_HANDLE: SoundPlaybackHandle = {
  stop: () => {},
};

let sharedAudioContext: AudioContext | null = null;
let sharedMasterGain: GainNode | null = null;
let currentMasterVolume = DEFAULT_SOUND_VOLUME;
let customAudioContextFactory: AudioContextFactory | null = null;
const sessionStoppers = new Set<() => void>();
const effectStoppers = new Set<() => void>();

export function clampSoundVolume(value: number): number {
  if (!Number.isFinite(value)) {
    return DEFAULT_SOUND_VOLUME;
  }
  return Math.round(Math.min(100, Math.max(0, value)));
}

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

export function readSoundVolumeFromStorage(): number {
  if (typeof window === "undefined") {
    return DEFAULT_SOUND_VOLUME;
  }

  try {
    const raw = window.localStorage.getItem(SOUND_VOLUME_STORAGE_KEY);
    if (raw === null || raw.trim() === "") {
      return DEFAULT_SOUND_VOLUME;
    }
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) {
      return DEFAULT_SOUND_VOLUME;
    }
    return clampSoundVolume(parsed);
  } catch {
    return DEFAULT_SOUND_VOLUME;
  }
}

export function writeSoundVolumeToStorage(volume: number): void {
  if (typeof window === "undefined") {
    return;
  }

  try {
    window.localStorage.setItem(
      SOUND_VOLUME_STORAGE_KEY,
      String(clampSoundVolume(volume)),
    );
  } catch {
    // Ignore storage quota or privacy-mode errors
  }
}

export function getMasterVolume(): number {
  return currentMasterVolume;
}

export function setMasterVolume(volumePercent: number): void {
  currentMasterVolume = clampSoundVolume(volumePercent);
  const gainValue = currentMasterVolume / 100;

  if (
    sharedAudioContext &&
    sharedMasterGain &&
    sharedAudioContext.state !== "closed"
  ) {
    try {
      const now = sharedAudioContext.currentTime;
      if (typeof sharedMasterGain.gain.setTargetAtTime === "function") {
        sharedMasterGain.gain.setTargetAtTime(gainValue, now, 0.015);
      } else {
        sharedMasterGain.gain.setValueAtTime(gainValue, now);
      }
    } catch {
      // Ignore gain update errors
    }
  }
}

export function setAudioContextFactoryForTesting(
  factory: AudioContextFactory | null,
): void {
  customAudioContextFactory = factory;
}

export function resetSoundEngineForTesting(): void {
  stopAllSounds();
  sharedMasterGain = null;
  sharedAudioContext = null;
  currentMasterVolume = DEFAULT_SOUND_VOLUME;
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

  sharedMasterGain = null;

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

function getMasterGain(ctx: AudioContext): AudioNode {
  if (sharedMasterGain) {
    return sharedMasterGain;
  }

  const master = ctx.createGain();
  try {
    master.gain.setValueAtTime(currentMasterVolume / 100, ctx.currentTime);
  } catch {
    // Ignore initialization errors on minimal mocks
  }
  master.connect(ctx.destination);
  sharedMasterGain = master;
  return master;
}

function getStopperSet(bucket: StopperBucket): Set<() => void> {
  return bucket === "session" ? sessionStoppers : effectStoppers;
}

function scheduleTone(
  ctx: AudioContext,
  config: ToneConfig,
  bucket: StopperBucket = "effect",
): void {
  const startTime = ctx.currentTime + Math.max(0, config.startOffsetSec);
  const durationSec = Math.max(0.01, config.durationSec);
  const endTime = startTime + durationSec;
  const attackSec = Math.min(
    Math.max(0.002, config.attackSec ?? 0.012),
    durationSec * 0.5,
  );

  const outputNode = getMasterGain(ctx);
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  let filter: BiquadFilterNode | null = null;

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

  if (
    typeof config.lowpassHz === "number" &&
    typeof ctx.createBiquadFilter === "function"
  ) {
    try {
      filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(Math.max(60, config.lowpassHz), startTime);
      osc.connect(filter);
      filter.connect(gain);
    } catch {
      filter = null;
      osc.connect(gain);
    }
  } else {
    osc.connect(gain);
  }

  gain.connect(outputNode);

  const stoppers = getStopperSet(bucket);
  let stopped = false;

  const disconnectAll = () => {
    try {
      osc.disconnect();
    } catch {
      // Ignore disconnect errors
    }
    if (filter) {
      try {
        filter.disconnect();
      } catch {
        // Ignore disconnect errors
      }
    }
    try {
      gain.disconnect();
    } catch {
      // Ignore disconnect errors
    }
  };

  const stopper = () => {
    if (stopped) {
      return;
    }
    stopped = true;
    stoppers.delete(stopper);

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

    disconnectAll();
  };

  stoppers.add(stopper);

  osc.onended = () => {
    if (!stopped) {
      stopped = true;
      stoppers.delete(stopper);
      disconnectAll();
    }
  };

  try {
    osc.start(startTime);
    osc.stop(endTime);
  } catch {
    stopper();
  }
}

function scheduleBellNote(
  ctx: AudioContext,
  config: BellNoteConfig,
  bucket: StopperBucket = "session",
): void {
  const overtoneRatio = config.overtoneRatio ?? 2;
  const overtoneGainFactor = config.overtoneGainFactor ?? 0.28;
  const overtoneDuration = Math.min(
    config.durationSec * 0.65,
    config.durationSec,
  );

  // Fundamental bell tone
  scheduleTone(
    ctx,
    {
      frequency: config.frequency,
      type: "sine",
      startOffsetSec: config.startOffsetSec,
      durationSec: config.durationSec,
      peakGain: config.peakGain,
      attackSec: 0.014,
    },
    bucket,
  );

  // Harmonic overtone for richer bell texture
  scheduleTone(
    ctx,
    {
      frequency: config.frequency * overtoneRatio,
      type: "triangle",
      startOffsetSec: config.startOffsetSec,
      durationSec: overtoneDuration,
      peakGain: config.peakGain * overtoneGainFactor,
      attackSec: 0.01,
      lowpassHz: config.overtoneLowpassHz ?? 2600,
    },
    bucket,
  );
}

function scheduleWarmPad(
  ctx: AudioContext,
  config: WarmPadConfig,
  bucket: StopperBucket = "session",
): void {
  const startTime = ctx.currentTime + Math.max(0, config.startOffsetSec);
  const durationSec = Math.max(0.2, config.durationSec);
  const endTime = startTime + durationSec;
  const attackSec = Math.min(config.attackSec ?? 0.45, durationSec * 0.35);
  const releaseSec = Math.min(config.releaseSec ?? 0.65, durationSec * 0.4);
  const holdTime = Math.max(startTime + attackSec, endTime - releaseSec);
  const outputNode = getMasterGain(ctx);
  const stoppers = getStopperSet(bucket);

  config.frequencies.forEach((frequency) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    let filter: BiquadFilterNode | null = null;

    osc.type = config.type ?? "triangle";
    osc.frequency.setValueAtTime(Math.max(1, frequency), startTime);

    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(
      Math.max(0.0002, config.peakGain),
      startTime + attackSec,
    );
    if (holdTime > startTime + attackSec) {
      gain.gain.linearRampToValueAtTime(
        Math.max(0.0002, config.peakGain * 0.85),
        holdTime,
      );
    }
    gain.gain.exponentialRampToValueAtTime(0.0001, endTime);

    if (typeof ctx.createBiquadFilter === "function") {
      try {
        filter = ctx.createBiquadFilter();
        filter.type = "lowpass";
        filter.frequency.setValueAtTime(config.lowpassHz ?? 1050, startTime);
        osc.connect(filter);
        filter.connect(gain);
      } catch {
        filter = null;
        osc.connect(gain);
      }
    } else {
      osc.connect(gain);
    }

    gain.connect(outputNode);

    let stopped = false;
    const disconnectAll = () => {
      try {
        osc.disconnect();
      } catch {
        // Ignore
      }
      if (filter) {
        try {
          filter.disconnect();
        } catch {
          // Ignore
        }
      }
      try {
        gain.disconnect();
      } catch {
        // Ignore
      }
    };

    const stopper = () => {
      if (stopped) {
        return;
      }
      stopped = true;
      stoppers.delete(stopper);

      try {
        if (typeof gain.gain.cancelScheduledValues === "function") {
          gain.gain.cancelScheduledValues(ctx.currentTime);
        }
        gain.gain.setValueAtTime(0.0001, ctx.currentTime);
      } catch {
        // Ignore
      }

      try {
        osc.stop();
      } catch {
        // Ignore
      }

      disconnectAll();
    };

    stoppers.add(stopper);

    osc.onended = () => {
      if (!stopped) {
        stopped = true;
        stoppers.delete(stopper);
        disconnectAll();
      }
    };

    try {
      osc.start(startTime);
      osc.stop(endTime);
    } catch {
      stopper();
    }
  });
}

function clearStopperSet(stoppers: Set<() => void>): void {
  const snapshot = [...stoppers];
  stoppers.clear();
  for (const stopper of snapshot) {
    try {
      stopper();
    } catch {
      // Ignore cleanup errors
    }
  }
}

export function stopSessionSounds(): void {
  clearStopperSet(sessionStoppers);
}

export function stopAllSounds(): void {
  clearStopperSet(sessionStoppers);
  clearStopperSet(effectStoppers);
}

// --- Session Start Cues (5.0s) ---

function playFocusStartCue(ctx: AudioContext): void {
  // Bright uplifting C-major pad across 0..5.0s
  scheduleWarmPad(ctx, {
    frequencies: [261.63, 329.63, 392.0], // C4, E4, G4
    startOffsetSec: 0,
    durationSec: SESSION_START_DURATION_SEC,
    peakGain: 0.04,
    lowpassHz: 1180,
    attackSec: 0.4,
    releaseSec: 0.9,
  });

  // Phrase 1: crisp rising motif
  const phrase1: BellNoteConfig[] = [
    { frequency: 523.25, startOffsetSec: 0.05, durationSec: 0.75, peakGain: 0.14 }, // C5
    { frequency: 659.25, startOffsetSec: 0.45, durationSec: 0.75, peakGain: 0.14 }, // E5
    { frequency: 783.99, startOffsetSec: 0.85, durationSec: 0.85, peakGain: 0.15 }, // G5
    { frequency: 1046.5, startOffsetSec: 1.25, durationSec: 1.15, peakGain: 0.16 }, // C6
  ];

  // Phrase 2: energetic confirmation + sustained C-major chord ending at 5.0s
  const phrase2: BellNoteConfig[] = [
    { frequency: 783.99, startOffsetSec: 2.35, durationSec: 0.7, peakGain: 0.13 }, // G5
    { frequency: 880.0, startOffsetSec: 2.68, durationSec: 0.7, peakGain: 0.14 }, // A5
    { frequency: 987.77, startOffsetSec: 3.0, durationSec: 0.75, peakGain: 0.14 }, // B5
    { frequency: 659.25, startOffsetSec: 3.35, durationSec: 1.65, peakGain: 0.11 }, // E5
    { frequency: 783.99, startOffsetSec: 3.35, durationSec: 1.65, peakGain: 0.12 }, // G5
    { frequency: 1046.5, startOffsetSec: 3.35, durationSec: 1.65, peakGain: 0.16 }, // C6
  ];

  [...phrase1, ...phrase2].forEach((note) => scheduleBellNote(ctx, note));
}

function playRelaxStartCue(ctx: AudioContext): void {
  // Warm dreamy Cmaj9 pad across 0..5.0s
  scheduleWarmPad(ctx, {
    frequencies: [261.63, 329.63, 493.88, 587.33], // C4, E4, B4, D5
    startOffsetSec: 0,
    durationSec: SESSION_START_DURATION_SEC,
    peakGain: 0.036,
    lowpassHz: 960,
    attackSec: 0.65,
    releaseSec: 1.1,
    type: "sine",
  });

  // Gentle wind-chime arpeggio settling cleanly at 5.0s
  const notes: BellNoteConfig[] = [
    { frequency: 523.25, startOffsetSec: 0.1, durationSec: 1.2, peakGain: 0.11, overtoneGainFactor: 0.2 }, // C5
    { frequency: 659.25, startOffsetSec: 0.65, durationSec: 1.2, peakGain: 0.11, overtoneGainFactor: 0.2 }, // E5
    { frequency: 783.99, startOffsetSec: 1.2, durationSec: 1.25, peakGain: 0.12, overtoneGainFactor: 0.2 }, // G5
    { frequency: 987.77, startOffsetSec: 1.75, durationSec: 1.25, peakGain: 0.12, overtoneGainFactor: 0.2 }, // B5
    { frequency: 1174.66, startOffsetSec: 2.35, durationSec: 1.35, peakGain: 0.11, overtoneGainFactor: 0.18 }, // D6
    { frequency: 783.99, startOffsetSec: 3.0, durationSec: 1.6, peakGain: 0.1, overtoneGainFactor: 0.18 }, // G5
    { frequency: 1046.5, startOffsetSec: 3.3, durationSec: 1.7, peakGain: 0.12, overtoneGainFactor: 0.18 }, // C6
  ];

  notes.forEach((note) => scheduleBellNote(ctx, note));
}

export function playSessionStartSound(mode: SessionMode = "BOTH"): void {
  const ctx = getAudioContext();
  if (!ctx) {
    return;
  }

  stopSessionSounds();

  if (mode === "RELAX_ONLY") {
    playRelaxStartCue(ctx);
    return;
  }

  playFocusStartCue(ctx);
}

// --- Phase Transition Cue (BOTH: Focus End + Relax Start = 10.0s) ---

export function playPhaseTransitionSound(): void {
  const ctx = getAudioContext();
  if (!ctx) {
    return;
  }

  stopSessionSounds();

  // Stage 1 (0.0s - 5.0s): Bright celebratory focus-complete chimes
  scheduleWarmPad(ctx, {
    frequencies: [261.63, 329.63, 392.0], // C4, E4, G4
    startOffsetSec: 0,
    durationSec: 5.0,
    peakGain: 0.042,
    lowpassHz: 1220,
    attackSec: 0.35,
    releaseSec: 0.9,
  });

  const focusCompleteNotes: BellNoteConfig[] = [
    // Hồi 1
    { frequency: 523.25, startOffsetSec: 0.05, durationSec: 0.7, peakGain: 0.15 }, // C5
    { frequency: 659.25, startOffsetSec: 0.35, durationSec: 0.75, peakGain: 0.15 }, // E5
    { frequency: 783.99, startOffsetSec: 0.65, durationSec: 0.85, peakGain: 0.16 }, // G5
    { frequency: 1046.5, startOffsetSec: 0.95, durationSec: 1.25, peakGain: 0.17 }, // C6
    // Hồi 2
    { frequency: 783.99, startOffsetSec: 2.2, durationSec: 0.7, peakGain: 0.14 }, // G5
    { frequency: 880.0, startOffsetSec: 2.5, durationSec: 0.7, peakGain: 0.15 }, // A5
    { frequency: 987.77, startOffsetSec: 2.8, durationSec: 0.75, peakGain: 0.15 }, // B5
    { frequency: 1046.5, startOffsetSec: 3.15, durationSec: 1.85, peakGain: 0.16 }, // C6
    { frequency: 1318.51, startOffsetSec: 3.15, durationSec: 1.85, peakGain: 0.12 }, // E6
  ];

  // Stage 2 (5.0s - 10.0s): Smooth transition into calming relax-start harmony
  scheduleWarmPad(ctx, {
    frequencies: [174.61, 220.0, 261.63, 329.63], // Fmaj7: F3, A3, C4, E4
    startOffsetSec: 5.0,
    durationSec: 5.0,
    peakGain: 0.038,
    lowpassHz: 940,
    attackSec: 0.6,
    releaseSec: 1.1,
    type: "sine",
  });

  const relaxStartNotes: BellNoteConfig[] = [
    { frequency: 880.0, startOffsetSec: 5.15, durationSec: 1.15, peakGain: 0.12, overtoneGainFactor: 0.2 }, // A5
    { frequency: 783.99, startOffsetSec: 5.8, durationSec: 1.15, peakGain: 0.12, overtoneGainFactor: 0.2 }, // G5
    { frequency: 659.25, startOffsetSec: 6.45, durationSec: 1.25, peakGain: 0.12, overtoneGainFactor: 0.2 }, // E5
    { frequency: 587.33, startOffsetSec: 7.1, durationSec: 1.35, peakGain: 0.11, overtoneGainFactor: 0.18 }, // D5
    { frequency: 523.25, startOffsetSec: 7.8, durationSec: 2.2, peakGain: 0.13, overtoneGainFactor: 0.18 }, // C5
    { frequency: 783.99, startOffsetSec: 8.1, durationSec: 1.9, peakGain: 0.11, overtoneGainFactor: 0.18 }, // G5
  ];

  [...focusCompleteNotes, ...relaxStartNotes].forEach((note) =>
    scheduleBellNote(ctx, note),
  );
}

// --- Session End Cues (BOTH: 5.0s, FOCUS_ONLY: 10.0s, RELAX_ONLY: 10.0s, early: 1.2s) ---

function playEarlyEndCue(ctx: AudioContext): void {
  scheduleBellNote(ctx, {
    frequency: 659.25, // E5
    startOffsetSec: 0,
    durationSec: 0.55,
    peakGain: 0.12,
    overtoneGainFactor: 0.2,
  });
  scheduleBellNote(ctx, {
    frequency: 523.25, // C5
    startOffsetSec: 0.35,
    durationSec: SESSION_END_EARLY_DURATION_SEC - 0.35,
    peakGain: 0.12,
    overtoneGainFactor: 0.2,
  });
}

function playBothRelaxEndCue(ctx: AudioContext): void {
  // Warm complete pad across 0..5.0s
  scheduleWarmPad(ctx, {
    frequencies: [261.63, 329.63, 392.0, 493.88], // Cmaj7
    startOffsetSec: 0,
    durationSec: SESSION_END_BOTH_RELAX_DURATION_SEC,
    peakGain: 0.04,
    lowpassHz: 1150,
    attackSec: 0.45,
    releaseSec: 0.95,
  });

  const notes: BellNoteConfig[] = [
    { frequency: 523.25, startOffsetSec: 0.05, durationSec: 0.85, peakGain: 0.14 }, // C5
    { frequency: 659.25, startOffsetSec: 0.45, durationSec: 0.85, peakGain: 0.14 }, // E5
    { frequency: 783.99, startOffsetSec: 0.85, durationSec: 0.95, peakGain: 0.15 }, // G5
    { frequency: 1046.5, startOffsetSec: 1.35, durationSec: 1.2, peakGain: 0.16 }, // C6
    { frequency: 880.0, startOffsetSec: 2.3, durationSec: 0.9, peakGain: 0.13 }, // A5
    { frequency: 783.99, startOffsetSec: 2.75, durationSec: 0.95, peakGain: 0.13 }, // G5
    // Final sustained chord ending cleanly at 5.0s
    { frequency: 523.25, startOffsetSec: 3.25, durationSec: 1.75, peakGain: 0.12 }, // C5
    { frequency: 659.25, startOffsetSec: 3.25, durationSec: 1.75, peakGain: 0.12 }, // E5
    { frequency: 783.99, startOffsetSec: 3.25, durationSec: 1.75, peakGain: 0.13 }, // G5
    { frequency: 1046.5, startOffsetSec: 3.25, durationSec: 1.75, peakGain: 0.16 }, // C6
  ];

  notes.forEach((note) => scheduleBellNote(ctx, note));
}

function playFocusOnlyEndCue(ctx: AudioContext): void {
  // Celebratory pad across 0..10.0s
  scheduleWarmPad(ctx, {
    frequencies: [261.63, 329.63, 392.0], // C4, E4, G4
    startOffsetSec: 0,
    durationSec: SESSION_END_SINGLE_MODE_DURATION_SEC,
    peakGain: 0.044,
    lowpassHz: 1200,
    attackSec: 0.55,
    releaseSec: 1.4,
  });

  const notes: BellNoteConfig[] = [
    // Fanfare phrase 1 (0.0s - 3.6s)
    { frequency: 523.25, startOffsetSec: 0.05, durationSec: 0.75, peakGain: 0.15 }, // C5
    { frequency: 659.25, startOffsetSec: 0.4, durationSec: 0.75, peakGain: 0.15 }, // E5
    { frequency: 783.99, startOffsetSec: 0.75, durationSec: 0.85, peakGain: 0.16 }, // G5
    { frequency: 1046.5, startOffsetSec: 1.15, durationSec: 1.35, peakGain: 0.17 }, // C6
    { frequency: 783.99, startOffsetSec: 2.35, durationSec: 0.65, peakGain: 0.13 }, // G5
    { frequency: 1046.5, startOffsetSec: 2.7, durationSec: 0.9, peakGain: 0.15 }, // C6

    // Fanfare phrase 2 (3.4s - 7.2s)
    { frequency: 587.33, startOffsetSec: 3.4, durationSec: 0.75, peakGain: 0.14 }, // D5
    { frequency: 783.99, startOffsetSec: 3.8, durationSec: 0.75, peakGain: 0.15 }, // G5
    { frequency: 987.77, startOffsetSec: 4.2, durationSec: 0.85, peakGain: 0.16 }, // B5
    { frequency: 1174.66, startOffsetSec: 4.65, durationSec: 1.15, peakGain: 0.16 }, // D6
    { frequency: 1318.51, startOffsetSec: 5.5, durationSec: 1.7, peakGain: 0.15 }, // E6
    { frequency: 1046.5, startOffsetSec: 5.95, durationSec: 1.25, peakGain: 0.15 }, // C6

    // Grand final C-major chord (6.8s - 10.0s)
    { frequency: 523.25, startOffsetSec: 6.8, durationSec: 3.2, peakGain: 0.12 }, // C5
    { frequency: 659.25, startOffsetSec: 6.8, durationSec: 3.2, peakGain: 0.12 }, // E5
    { frequency: 783.99, startOffsetSec: 6.8, durationSec: 3.2, peakGain: 0.13 }, // G5
    { frequency: 1046.5, startOffsetSec: 6.8, durationSec: 3.2, peakGain: 0.17 }, // C6
  ];

  notes.forEach((note) => scheduleBellNote(ctx, note));
}

function playRelaxOnlyEndCue(ctx: AudioContext): void {
  // Sunrise D-major pad across 0..10.0s
  scheduleWarmPad(ctx, {
    frequencies: [293.66, 369.99, 440.0], // D4, F#4, A4
    startOffsetSec: 0,
    durationSec: SESSION_END_SINGLE_MODE_DURATION_SEC,
    peakGain: 0.04,
    lowpassHz: 1120,
    attackSec: 0.7,
    releaseSec: 1.5,
    type: "sine",
  });

  const notes: BellNoteConfig[] = [
    // Wake-up chime phrase 1 (soft -> brighter)
    { frequency: 587.33, startOffsetSec: 0.1, durationSec: 1.15, peakGain: 0.11, overtoneGainFactor: 0.22 }, // D5
    { frequency: 739.99, startOffsetSec: 0.85, durationSec: 1.15, peakGain: 0.12, overtoneGainFactor: 0.24 }, // F#5
    { frequency: 880.0, startOffsetSec: 1.6, durationSec: 1.35, peakGain: 0.13, overtoneGainFactor: 0.25 }, // A5

    // Wake-up chime phrase 2 (clearer attention grab)
    { frequency: 587.33, startOffsetSec: 3.2, durationSec: 0.95, peakGain: 0.13 }, // D5
    { frequency: 739.99, startOffsetSec: 3.7, durationSec: 0.95, peakGain: 0.14 }, // F#5
    { frequency: 880.0, startOffsetSec: 4.2, durationSec: 1.05, peakGain: 0.15 }, // A5
    { frequency: 1174.66, startOffsetSec: 4.75, durationSec: 1.65, peakGain: 0.16 }, // D6

    // Final bright wake-up D-major chord (6.6s - 10.0s)
    { frequency: 587.33, startOffsetSec: 6.6, durationSec: 3.4, peakGain: 0.12 }, // D5
    { frequency: 739.99, startOffsetSec: 6.6, durationSec: 3.4, peakGain: 0.12 }, // F#5
    { frequency: 880.0, startOffsetSec: 6.6, durationSec: 3.4, peakGain: 0.13 }, // A5
    { frequency: 1174.66, startOffsetSec: 6.6, durationSec: 3.4, peakGain: 0.16 }, // D6
  ];

  notes.forEach((note) => scheduleBellNote(ctx, note));
}

export function playSessionEndSound(
  mode: SessionMode = "BOTH",
  variant: SessionEndSoundVariant = "completed",
): void {
  const ctx = getAudioContext();
  if (!ctx) {
    return;
  }

  stopSessionSounds();

  if (variant === "early") {
    playEarlyEndCue(ctx);
    return;
  }

  if (mode === "FOCUS_ONLY") {
    playFocusOnlyEndCue(ctx);
    return;
  }

  if (mode === "RELAX_ONLY") {
    playRelaxOnlyEndCue(ctx);
    return;
  }

  playBothRelaxEndCue(ctx);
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
    effectStoppers.delete(stop);

    while (timerIds.length > 0) {
      const id = timerIds.pop();
      if (id !== undefined) {
        clearTimeout(id);
      }
    }
  };

  effectStoppers.add(stop);

  offsets.forEach((offsetMs, index) => {
    const progress = offsets.length > 1 ? index / (offsets.length - 1) : 1;
    const peakGain = 0.09 - progress * 0.03;

    const timerId = setTimeout(() => {
      if (stopped) {
        return;
      }

      const activeCtx = getAudioContext();
      if (activeCtx) {
        scheduleTone(
          activeCtx,
          {
            frequency: 900,
            endFrequency: 260,
            type: "triangle",
            startOffsetSec: 0,
            durationSec: 0.035,
            peakGain,
            attackSec: 0.004,
          },
          "effect",
        );
      }

      remaining -= 1;
      if (remaining <= 0) {
        stopped = true;
        effectStoppers.delete(stop);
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
    scheduleTone(
      ctx,
      {
        frequency,
        type: "triangle",
        startOffsetSec: index * 0.08,
        durationSec: 0.24 + (index === notes.length - 1 ? 0.14 : 0),
        peakGain: 0.15,
      },
      "effect",
    );
  });
}

export function playWheelLoseSound(): void {
  const ctx = getAudioContext();
  if (!ctx) {
    return;
  }

  // Short gentle descending 2-note tone
  scheduleTone(
    ctx,
    {
      frequency: 293.66, // D4
      type: "triangle",
      startOffsetSec: 0,
      durationSec: 0.18,
      peakGain: 0.13,
    },
    "effect",
  );
  scheduleTone(
    ctx,
    {
      frequency: 220, // A3
      type: "sine",
      startOffsetSec: 0.14,
      durationSec: 0.26,
      peakGain: 0.13,
    },
    "effect",
  );
}
