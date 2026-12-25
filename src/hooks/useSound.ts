"use client";

import { useContext } from "react";
import {
  SoundContext,
  useSoundState,
  type UseSoundReturn,
} from "@/components/SoundProvider";

export function useSound(): UseSoundReturn {
  const context = useContext(SoundContext);
  const standalone = useSoundState(context === null);
  return context ?? standalone;
}
