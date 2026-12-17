import { ScoreDialog } from "./ScoreDialog";
import React, { useEffect, useState } from "react";
import { X, Check } from "lucide-react";
import { readableAccent } from "../teamContrast";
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
      setStep(nonStriker ? "bowler" : "non_striker");
    } else if (step === "non_striker") {
      if (id === striker) return;
      setNonStriker(id);
      setStep("bowler");
    } else {
      setBowler(id);
    }
  };

  const allSet = striker && nonStriker && bowler;

  if (!open) return null;
  return (
    <ScoreDialog label="Opening Players" onClose={onClose}>
      <div className="px-5 pt-5 pb-4 border-b border-white/10"
        style={{ background: `linear-gradient(135deg, ${accent}18, transparent)` }}>
        <div className="flex items-start justify-between">
          <div>
            <h3 className="font-display text-lg font-bold text-white">Opening Players</h3>
            <p className="text-white/75 text-xs mt-0.5">{meta.hint}</p>
          </div>
          <button aria-label="Close" onClick={onClose} className="p-1.5 rounded-lg bg-white/5 text-white/50 hover:text-white">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="score-steps">
          {(["striker", "non_striker", "bowler"] as Step[]).map(role => {
            const id = role === "striker" ? striker : role === "non_striker" ? nonStriker : bowler;
            const name = (role === "bowler" ? bowlers : batters).find(p => p.player_id === id)?.full_name;
            return (
              <button key={role} type="button" disabled={!id && role !== step}
                aria-current={role === step ? "step" : undefined}
                style={role === step ? { borderColor: accent, background: accent + "18" } : undefined}
                onClick={() => setStep(role)}>
                <span>{STEP_META[role].n}. {STEP_META[role].label}</span>
                <strong title={name}>{name || (role === step ? "Choose player" : "—")}</strong>
              </button>
            );
          })}
        </div>
      </div>

      {/* Player list for current step */}
      <div className="score-options" key={step}>
        {list.length === 0 ? (
          <p className="text-white/70 text-sm text-center py-8">
            {step === "bowler" ? "Bowler list unavailable — is the playing 10 saved?" : "Batting squad unavailable — is the playing 10 saved?"}
          </p>
        ) : (
          list.map((p, idx) => {
            const selected = p.player_id === (step === "bowler" ? bowler : step === "striker" ? striker : nonStriker);
            const taken = p.player_id === (step === "striker" ? nonStriker : step === "non_striker" ? striker : null);
            return (
              <button
                title={p.full_name} key={p.player_id}
                onClick={() => { if (!taken) pick(p.player_id); }}
                disabled={taken}
                aria-pressed={selected}
                style={selected ? { borderColor: accent, background: accent + "20" } : undefined}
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
                {(selected || taken) && <Check className="h-4 w-4 text-white/70" />}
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
    </ScoreDialog>
  );
};
