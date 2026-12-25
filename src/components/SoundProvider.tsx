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
import {
  playPhaseTransitionSound,
  playSessionEndSound,
  playSessionStartSound,
  playWheelLoseSound,
  playWheelWinSound,
  readSoundEnabledFromStorage,
  startWheelSpinSound,
  stopAllSounds,
  writeSoundEnabledToStorage,
  type SessionEndSoundVariant,
  type SoundPlaybackHandle,
  type WheelSpinSoundOptions,
} from "@/lib/sound";

const NOOP_HANDLE: SoundPlaybackHandle = {
  stop: () => {},
};

export interface UseSoundReturn {
  soundEnabled: boolean;
  setSoundEnabled: (next: boolean) => void;
  toggleSound: () => void;
  playSessionStart: () => void;
  playPhaseTransition: () => void;
  playSessionEnd: (variant?: SessionEndSoundVariant) => void;
  startWheelSpin: (options?: WheelSpinSoundOptions) => SoundPlaybackHandle;
  playWheelWin: () => void;
  playWheelLose: () => void;
  stopAll: () => void;
}

export const SoundContext = createContext<UseSoundReturn | null>(null);

export function useSoundState(active: boolean): UseSoundReturn {
  const [soundEnabled, setSoundEnabledState] = useState<boolean>(true);
  const soundEnabledRef = useRef<boolean>(true);

  useEffect(() => {
    if (!active) {
      return;
    }

    const stored = readSoundEnabledFromStorage();
    soundEnabledRef.current = stored;
    setSoundEnabledState(stored);
  }, [active]);

  const setSoundEnabled = useCallback((next: boolean) => {
    soundEnabledRef.current = next;
    setSoundEnabledState(next);
    writeSoundEnabledToStorage(next);
    if (!next) {
      stopAllSounds();
    }
  }, []);

  const toggleSound = useCallback(() => {
    setSoundEnabled(!soundEnabledRef.current);
  }, [setSoundEnabled]);

  const playSessionStart = useCallback(() => {
    if (!soundEnabledRef.current) {
      return;
    }
    playSessionStartSound();
  }, []);

  const playPhaseTransition = useCallback(() => {
    if (!soundEnabledRef.current) {
      return;
    }
    playPhaseTransitionSound();
  }, []);

  const playSessionEnd = useCallback(
    (variant: SessionEndSoundVariant = "completed") => {
      if (!soundEnabledRef.current) {
        return;
      }
      playSessionEndSound(variant);
    },
    [],
  );

  const startWheelSpin = useCallback(
    (options?: WheelSpinSoundOptions): SoundPlaybackHandle => {
      if (!soundEnabledRef.current) {
        return NOOP_HANDLE;
      }
      return startWheelSpinSound(options);
    },
    [],
  );

  const playWheelWin = useCallback(() => {
    if (!soundEnabledRef.current) {
      return;
    }
    playWheelWinSound();
  }, []);

  const playWheelLose = useCallback(() => {
    if (!soundEnabledRef.current) {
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
      setSoundEnabled,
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
      setSoundEnabled,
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
