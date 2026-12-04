import React from "react";
import { motionSettings } from "./utils/motionSettings";

export type MotionPreference = "cinematic" | "lite" | "off";

const prefersReducedMotion = () =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export const MotionSettings: React.FC<{ preference?: MotionPreference }> = ({ preference }) => {
  const adjusted = preference || (prefersReducedMotion() ? "lite" : "cinematic");
  return (
    <div className="hidden" aria-hidden>
      <span data-motion-preference={adjusted} />
    </div>
  );
};

export const useMotionSettings = (): {
  reducedMotion: boolean;
  applyDuration: (type: keyof typeof motionSettings.durations) => number;
} => {
  const [reducedMotion, setReducedMotion] = React.useState(prefersReducedMotion);

  React.useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const listener = () => setReducedMotion(mq.matches);
    mq.addEventListener("change", listener);
    return () => mq.removeEventListener("change", listener);
  }, []);

  const applyDuration = (type: keyof typeof motionSettings.durations) =>
    reducedMotion ? Math.min(motionSettings.durations[type], 300) : motionSettings.durations[type];

  return { reducedMotion, applyDuration };
};
