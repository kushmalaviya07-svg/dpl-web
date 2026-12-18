import React, { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { useMotionSettings } from "../MotionSettings";

export type VFXEvent =
  | "FOUR" | "SIX" | "WICKET" | "RUN_OUT" | "WIDE" | "NO_BALL"
  | "GULLY_CHANCE_1" | "GULLY_CHANCE_2" | "GULLY_CHANCE_3_OUT"
  | "OVER_COMPLETE" | "INNINGS_BREAK" | "FIFTY" | "HUNDRED"
  | "SIX_MACHINE" | "HAT_TRICK" | "MAIDEN" | "FINAL_BALL" | "MATCH_WON" | "FINAL_CHAMPION" | "TOSS" | "TEAM_VS_TEAM" | "VICTORY";

const eventConfig: Record<VFXEvent, { duration: number; label: string; accent: string }> = {
  SIX_MACHINE: {duration:1900,label:"SIX MACHINE!",accent:"#ff9e55"},
  HAT_TRICK: {duration:2200,label:"HAT-TRICK!",accent:"#ff536a"},
  MAIDEN: {duration:1700,label:"MAIDEN OVER!",accent:"#7dd3fc"},
  FINAL_BALL: {duration:1500,label:"FINAL BALL THRILLER",accent:"#facc15"},
  FOUR: { duration: 1200, label: "FOUR!", accent: "#FFC53D" },
  SIX: { duration: 1600, label: "SIX!", accent: "#FF6B35" },
  WICKET: { duration: 1600, label: "WICKET!", accent: "#FF4444" },
  RUN_OUT: { duration: 1200, label: "RUN OUT!", accent: "#FF8C42" },
  WIDE: { duration: 600, label: "WIDE", accent: "#4DABF7" },
  NO_BALL: { duration: 600, label: "NO BALL", accent: "#B197FC" },
  GULLY_CHANCE_1: { duration: 800, label: "CHANCE 1/3", accent: "#FFD43B" },
  GULLY_CHANCE_2: { duration: 800, label: "CHANCE 2/3", accent: "#FAB005" },
  GULLY_CHANCE_3_OUT: { duration: 1600, label: "CHANCE 3/3 — OUT!", accent: "#FA5252" },
  OVER_COMPLETE: { duration: 800, label: "OVER COMPLETE", accent: "#CED4DA" },
  INNINGS_BREAK: { duration: 1500, label: "INNINGS BREAK", accent: "#748FFC" },
  FIFTY: { duration: 1500, label: "FIFTY!", accent: "#69DB7C" },
  HUNDRED: { duration: 1500, label: "HUNDRED!", accent: "#38D9A9" },
  MATCH_WON: { duration: 2500, label: "MATCH WON!", accent: "#FF6B35" },
  FINAL_CHAMPION: { duration: 3000, label: "CHAMPIONS!", accent: "#FFD43B" },
  TOSS: { duration: 1200, label: "TOSS", accent: "#66D9E8" },
  TEAM_VS_TEAM: { duration: 1400, label: "VS", accent: "#F783AC" },
  VICTORY: { duration: 2500, label: "VICTORY!", accent: "#FFD43B" },
};

interface Props {
  event: VFXEvent | null;
  portrait?: React.ReactNode;
  triggerOnce?: boolean;
  onComplete?: () => void;
}

// Broadcast overlay: renders event-driven cinematic animation
// Only renders NEWLY COMMITTED events (parent controls event lifecycle).
export const BroadcastEventOverlay: React.FC<Props> = ({ event, portrait, triggerOnce = true, onComplete }) => {
  const [visible, setVisible] = useState(false);
  const { applyDuration, reducedMotion } = useMotionSettings();
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!event) return;
    setVisible(true);
    const config = eventConfig[event];
    const duration = reducedMotion ? 300 : config.duration;

    timerRef.current = setTimeout(() => {
      setVisible(false);
      onComplete?.();
    }, duration);

    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [event]);

  if (!event || !visible) return null;

  const config = eventConfig[event];

  return (
    <AnimatePresence>
      <motion.div
        key={event}
        className="fixed inset-0 z-[100] flex items-center justify-center pointer-events-none elite-vfx"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: reducedMotion ? 0 : 0.2 }}
      >
        {/* Backdrop flash */}
        <motion.div
          className="absolute inset-0"
          style={{ background: `radial-gradient(circle at center, ${config.accent}22 0%, transparent 70%)` }}
          initial={{ opacity: 0, scale: 0.8 }}
          animate={{ opacity: 1, scale: 1.05 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reducedMotion ? 0 : config.duration / 1000 }}
        />

        {!reducedMotion&&<div className="elite-impact" style={{'--impact':config.accent} as React.CSSProperties}><i/><i/><i/>{Array.from({length:20},(_,i)=><b key={i} style={{'--angle':`${i*18}deg`,'--distance':`${120+(i%5)*35}px`} as React.CSSProperties}/>)}</div>}
        {/* Main label reveal */}
        <motion.div
          className="relative font-display font-bold text-center"
          style={{ color: config.accent, textShadow: `0 0 40px ${config.accent}88, 0 4px 24px rgba(0,0,0,0.8)` }}
          initial={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.4, rotate: -4 }}
          animate={reducedMotion ? { opacity: 1 } : { opacity: 1, scale: 1, rotate: 0 }}
          exit={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 1.4 }}
          transition={{ duration: reducedMotion ? 0.15 : 0.35, ease: [0.34, 1.56, 0.64, 1] }}
        >
          {portrait}
          <span style={{ fontSize: "clamp(3rem, 10vw, 8rem)", letterSpacing: "0.04em" }}>
            {config.label}
          </span>

          {/* Angular light trails for boundary events */}
          {(event === "FOUR" || event === "SIX") && !reducedMotion && (
            <>
              {[...Array(6)].map((_, i) => (
                <motion.div
                  key={i}
                  className="absolute"
                  style={{
                    width: 2, height: 120, background: `linear-gradient(to bottom, ${config.accent}, transparent)`,
                    left: "50%", top: "50%", transformOrigin: "top center",
                  }}
                  initial={{ rotate: i * 60, scaleY: 0, opacity: 0.9 }}
                  animate={{ scaleY: 1.6, opacity: 0 }}
                  transition={{ duration: config.duration / 1000, delay: i * 0.04 }}
                />
              ))}
            </>
          )}

          {/* Impact lines for wickets */}
          {(event === "WICKET" || event === "RUN_OUT" || event === "GULLY_CHANCE_3_OUT") && !reducedMotion && (
            <>
              {[...Array(8)].map((_, i) => (
                <motion.div
                  key={i}
                  className="absolute"
                  style={{
                    width: 3, height: 90, background: `linear-gradient(to bottom, ${config.accent}, transparent)`,
                    left: "50%", top: "50%", transformOrigin: "top center",
                  }}
                  initial={{ rotate: i * 45, scaleY: 0 }}
                  animate={{ scaleY: 2.2, opacity: 0 }}
                  transition={{ duration: 0.7, delay: i * 0.03 }}
                />
              ))}
            </>
          )}

          {/* Confetti for victory events */}
          {(event === "MATCH_WON" || event === "FINAL_CHAMPION" || event === "VICTORY") && !reducedMotion && (
            <>
              {[...Array(24)].map((_, i) => (
                <motion.div
                  key={i}
                  className="absolute rounded-sm"
                  style={{
                    width: 8, height: 14,
                    background: i % 3 === 0 ? "#FF6B35" : i % 3 === 1 ? "#FFD43B" : "#F5F0E1",
                    left: `${(i * 37) % 100}%`, top: "-20px",
                  }}
                  initial={{ y: -40, opacity: 1, rotate: 0 }}
                  animate={{ y: "110vh", opacity: 0, rotate: 360 + i * 30 }}
                  transition={{ duration: 2.2 + (i % 5) * 0.3, delay: (i % 8) * 0.08, ease: "easeIn" }}
                />
              ))}
            </>
          )}
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
};
