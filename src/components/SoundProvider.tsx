"use client";

import {
  createContext,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { SessionMode } from "@/lib/timer";
import {
  DEFAULT_SOUND_VOLUME,
  clampSoundVolume,
  playPhaseTransitionSound,
  playSessionEndSound,
  playSessionStartSound,
  playWheelLoseSound,
  playWheelWinSound,
  readSoundEnabledFromStorage,
  readSoundVolumeFromStorage,
  setMasterVolume,
  startWheelSpinSound,
  stopAllSounds,
  writeSoundEnabledToStorage,
  writeSoundVolumeToStorage,
  type SessionEndSoundVariant,
  type SoundPlaybackHandle,
  type WheelSpinSoundOptions,
} from "@/lib/sound";

const NOOP_HANDLE: SoundPlaybackHandle = {
  stop: () => {},
};

export interface UseSoundReturn {
  soundEnabled: boolean;
  volume: number;
  setSoundEnabled: (next: boolean) => void;
  setVolume: (next: number) => void;
  toggleSound: () => void;
  playSessionStart: (mode?: SessionMode) => void;
  playPhaseTransition: () => void;
  playSessionEnd: (
    mode?: SessionMode,
    variant?: SessionEndSoundVariant,
  ) => void;
  startWheelSpin: (options?: WheelSpinSoundOptions) => SoundPlaybackHandle;
  playWheelWin: () => void;
  playWheelLose: () => void;
  stopAll: () => void;
}

export const SoundContext = createContext<UseSoundReturn | null>(null);

export function useSoundState(active: boolean): UseSoundReturn {
  const [soundEnabled, setSoundEnabledState] = useState<boolean>(true);
  const [volume, setVolumeState] = useState<number>(DEFAULT_SOUND_VOLUME);
  const soundEnabledRef = useRef<boolean>(true);
  const volumeRef = useRef<number>(DEFAULT_SOUND_VOLUME);
  const lastNonZeroVolumeRef = useRef<number>(DEFAULT_SOUND_VOLUME);

  useEffect(() => {
    if (!active) {
      return;
    }

    const storedEnabled = readSoundEnabledFromStorage();
    const storedVolume = readSoundVolumeFromStorage();

    if (storedVolume > 0) {
      lastNonZeroVolumeRef.current = storedVolume;
    }

    const effectiveEnabled = storedEnabled && storedVolume > 0;
    soundEnabledRef.current = effectiveEnabled;
    volumeRef.current = storedVolume;
    setSoundEnabledState(effectiveEnabled);
    setVolumeState(storedVolume);
    setMasterVolume(effectiveEnabled ? storedVolume : 0);
  }, [active]);

  const setSoundEnabled = useCallback((next: boolean) => {
    if (!next) {
      soundEnabledRef.current = false;
      setSoundEnabledState(false);
      writeSoundEnabledToStorage(false);
      setMasterVolume(0);
      stopAllSounds();
      return;
    }

    const restoredVolume =
      volumeRef.current > 0
        ? volumeRef.current
        : lastNonZeroVolumeRef.current > 0
          ? lastNonZeroVolumeRef.current
          : DEFAULT_SOUND_VOLUME;

    soundEnabledRef.current = true;
    volumeRef.current = restoredVolume;
    lastNonZeroVolumeRef.current = restoredVolume;
    setSoundEnabledState(true);
    setVolumeState(restoredVolume);
    writeSoundEnabledToStorage(true);
    writeSoundVolumeToStorage(restoredVolume);
    setMasterVolume(restoredVolume);
  }, []);

  const setVolume = useCallback((nextRaw: number) => {
    const clamped = clampSoundVolume(nextRaw);
    volumeRef.current = clamped;
    setVolumeState(clamped);
    writeSoundVolumeToStorage(clamped);

    if (clamped === 0) {
      soundEnabledRef.current = false;
      setSoundEnabledState(false);
      writeSoundEnabledToStorage(false);
      setMasterVolume(0);
      stopAllSounds();
      return;
    }

    lastNonZeroVolumeRef.current = clamped;
    if (!soundEnabledRef.current) {
      soundEnabledRef.current = true;
      setSoundEnabledState(true);
      writeSoundEnabledToStorage(true);
    }
    setMasterVolume(clamped);
  }, []);

  const toggleSound = useCallback(() => {
    setSoundEnabled(!(soundEnabledRef.current && volumeRef.current > 0));
  }, [setSoundEnabled]);

  const playSessionStart = useCallback((mode: SessionMode = "BOTH") => {
    if (!soundEnabledRef.current || volumeRef.current <= 0) {
      return;
    }
    playSessionStartSound(mode);
  }, []);

  const playPhaseTransition = useCallback(() => {
    if (!soundEnabledRef.current || volumeRef.current <= 0) {
      return;
    }
    playPhaseTransitionSound();
  }, []);

  const playSessionEnd = useCallback(
    (
      mode: SessionMode = "BOTH",
      variant: SessionEndSoundVariant = "completed",
    ) => {
      if (!soundEnabledRef.current || volumeRef.current <= 0) {
        return;
      }
      playSessionEndSound(mode, variant);
    },
    [],
  );

  const startWheelSpin = useCallback(
    (options?: WheelSpinSoundOptions): SoundPlaybackHandle => {
      if (!soundEnabledRef.current || volumeRef.current <= 0) {
        return NOOP_HANDLE;
      }
      return startWheelSpinSound(options);
    },
    [],
  );

  const playWheelWin = useCallback(() => {
    if (!soundEnabledRef.current || volumeRef.current <= 0) {
      return;
    }
    playWheelWinSound();
  }, []);

  const playWheelLose = useCallback(() => {
    if (!soundEnabledRef.current || volumeRef.current <= 0) {
      return;
    }
    playWheelLoseSound();
  }, []);

  const stopAll = useCallback(() => {
    stopAllSounds();
  }, []);

  return useMemo(
    () => ({
      soundEnabled,
      volume,
      setSoundEnabled,
      setVolume,
      toggleSound,
      playSessionStart,
      playPhaseTransition,
      playSessionEnd,
      startWheelSpin,
      playWheelWin,
      playWheelLose,
      stopAll,
    }),
    [
      soundEnabled,
      volume,
      setSoundEnabled,
      setVolume,
      toggleSound,
      playSessionStart,
      playPhaseTransition,
      playSessionEnd,
      startWheelSpin,
      playWheelWin,
      playWheelLose,
      stopAll,
    ],
  );
}

export function SoundProvider({ children }: { children: ReactNode }) {
  const value = useSoundState(true);
  return (
    <SoundContext.Provider value={value}>{children}</SoundContext.Provider>
  );
}
