import React, { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { X, Check } from "lucide-react";
import { readableAccent } from "../teamContrast";
import { useMotionSettings } from "../MotionSettings";
import { SelectablePlayer } from "./PlayerSelectDialog";

interface Props {
  open: boolean;
  batters: SelectablePlayer[];   // batting team playing 10
  bowlers: SelectablePlayer[];   // bowling team playing 10
  battingAccent: string;
  bowlingAccent: string;
  onConfirm: (strikerId: string, nonStrikerId: string, bowlerId: string) => void;
  onClose: () => void;
}

type Step = "striker" | "non_striker" | "bowler";

const STEP_META: Record<Step, { n: number; label: string; hint: string }> = {
  striker: { n: 1, label: "Opening Striker", hint: "Faces the first ball" },
  non_striker: { n: 2, label: "Opening Non-Striker", hint: "At the other end" },
  bowler: { n: 3, label: "Opening Bowler", hint: "From the bowling team" },
};

// Three-step manual selection of opening striker, non-striker and opening bowler.
// Steps advance only by explicit taps — nothing is auto-derived.
export const OpenersDialog: React.FC<Props> = ({
  open, batters, bowlers, battingAccent, bowlingAccent, onConfirm, onClose,
}) => {
  const [step, setStep] = useState<Step>("striker");
  const [striker, setStriker] = useState<string | null>(null);
  const [nonStriker, setNonStriker] = useState<string | null>(null);
  const [bowler, setBowler] = useState<string | null>(null);
  const { reducedMotion } = useMotionSettings();

  useEffect(() => {
    if (open) { setStep("striker"); setStriker(null); setNonStriker(null); setBowler(null); }
  }, [open]);

  const list = step === "bowler" ? bowlers : batters;
  const accent = readableAccent(step === "bowler" ? bowlingAccent : battingAccent);
  const meta = STEP_META[step];

  const pick = (id: string) => {
    if (step === "striker") {
      if (id === nonStriker) return;
      setStriker(id);
      setStep("non_striker");
    } else if (step === "non_striker") {
      if (id === striker) return;
      setNonStriker(id);
      setStep("bowler");
    } else {
      setBowler(id);
    }
  };

  const allSet = striker && nonStriker && bowler;

  return (
    <motion.div
      className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm"
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
      onClick={onClose}
      style={{ display: open ? undefined : "none" }}
    >
      <motion.div
        className="w-full sm:max-w-md bg-[#141414] border border-white/10 rounded-t-3xl sm:rounded-3xl overflow-hidden flex flex-col"
        style={{ maxHeight: "90vh" }}
        initial={reducedMotion ? { opacity: 0 } : { y: 80 }}
        animate={reducedMotion ? { opacity: 1 } : { y: 0 }}
        transition={{ duration: reducedMotion ? 0.1 : 0.3, ease: [0.34, 1.4, 0.64, 1] }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header with step progress */}
        <div className="px-5 pt-5 pb-4 border-b border-white/10"
          style={{ background: `linear-gradient(135deg, ${accent}18, transparent)` }}>
          <div className="flex items-start justify-between">
            <div>
              <h3 className="font-display text-lg font-bold text-white">Opening Players</h3>
              <p className="text-white/75 text-xs mt-0.5">{meta.hint}</p>
            </div>
            <button onClick={onClose} className="p-1.5 rounded-lg bg-white/5 text-white/50 hover:text-white">
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="mt-3 flex gap-1.5">
            {(["striker", "non_striker", "bowler"] as Step[]).map((s, i) => {
              const done = (s === "striker" && striker) || (s === "non_striker" && nonStriker) || (s === "bowler" && bowler);
              const current = s === step;
              return (
                <div key={s} className="flex-1">
                  <div className="h-1 rounded-full" style={{
                    background: done ? accent : current ? accent + "66" : "rgba(255,255,255,0.08)",
                  }} />
                  <div className={`text-[10px] mt-1 ${current ? "text-white" : "text-white/70"}`}>
                    {i + 1}. {STEP_META[s].label}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Player list for current step */}
        <div className="overflow-y-auto px-3 py-2" style={{ maxHeight: "52vh" }}>
          {list.length === 0 ? (
            <p className="text-white/70 text-sm text-center py-8">
              {step === "bowler" ? "Bowler list unavailable — is the playing 10 saved?" : "Batting squad unavailable — is the playing 10 saved?"}
            </p>
          ) : (
            list.map((p, idx) => {
              const taken = p.player_id === striker || p.player_id === nonStriker || p.player_id === bowler;
              return (
                <button
                  key={p.player_id}
                  onClick={() => { if (!taken) pick(p.player_id); }}
                  disabled={taken}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 mb-1.5 rounded-xl border text-left transition-colors ${
                    taken ? "cursor-not-allowed border-white/5" : "border-white/10 bg-white/5 hover:bg-white/10"
                  }`}
                >
                  {p.photo_url ? (
                    <img src={p.photo_url} alt="" className="h-11 w-11 rounded-full object-cover border border-white/10" />
                  ) : (
                    <div className="h-11 w-11 rounded-full bg-white/10 border border-white/10 flex items-center justify-center text-white/60 text-sm font-bold">
                      {p.initials}
                    </div>
                  )}
                  <div className="flex-1 min-w-0">
                    <div className="text-white text-sm font-medium truncate">{p.full_name}</div>
                    <div className="text-white/75 text-xs capitalize">{p.role}</div>
                  </div>
                  {taken && <Check className="h-4 w-4 text-white/70" />}
                </button>
              );
            })
          )}
        </div>

        {/* Confirm when all three chosen */}
        <div className="p-4 border-t border-white/10">
          <button
            onClick={() => allSet && onConfirm(striker!, nonStriker!, bowler!)}
            disabled={!allSet}
            className="w-full py-3.5 rounded-xl font-display font-bold text-black disabled:cursor-not-allowed transition-all active:scale-[0.98]"
            style={{ background: allSet ? readableAccent(battingAccent) : "#303b4b", color: allSet ? "#09111c" : "#e2e8f0" }}
          >
            {allSet ? "START INNINGS" : `Select ${meta.label}…`}
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
};
