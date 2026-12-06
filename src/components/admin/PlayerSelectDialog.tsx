import React, { useEffect, useMemo, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { X, Check, CircleDot, Ban } from "lucide-react";
import { readableAccent } from "../teamContrast";
import { useMotionSettings } from "../MotionSettings";

export interface SelectablePlayer {
  player_id: string;
  full_name: string;
  initials: string;
  photo_url: string | null;
  role: string;
  is_out?: boolean;
  runs?: number;
  balls?: number;
  overs?: number;
  wickets?: number;
  economy?: number | null;
  is_consecutive?: boolean;
  limit_reached?: boolean;
  is_substitute?: boolean;
}

interface Props {
  open: boolean;
  title: string;
  subtitle?: string;
  players: SelectablePlayer[];
  accentColor: string;
  multi?: boolean;
  maxSelect?: number;
  excludeIds?: string[];
  confirmLabel?: string;
  onConfirm: (selected: string[]) => void;
  onClose: () => void;
}

// Premium animated player selection dialog.
// Mobile-first, shows real photos / names / roles, disables ineligible options
// with clear reasons (out, consecutive-over, limit-reached, already-selected).
export const PlayerSelectDialog: React.FC<Props> = ({
  open, title, subtitle, players, accentColor,
  multi = false, maxSelect, excludeIds = [],
  confirmLabel = "Confirm", onConfirm, onClose,
}) => {
  const accent = readableAccent(accentColor);
  const [selected, setSelected] = useState<string[]>([]);
  const { reducedMotion } = useMotionSettings();

  useEffect(() => {
    if (open) setSelected([]);
  }, [open]);

  const eligible = useMemo(
    () => players.filter((p) => !excludeIds.includes(p.player_id) && !p.is_out && !p.limit_reached),
    [players, excludeIds]
  );

  const canConfirm = multi
    ? selected.length === (maxSelect ?? selected.length) && selected.length > 0
    : selected.length === 1;

  const toggle = (id: string, disabled: boolean) => {
    if (disabled) return;
    setSelected((prev) => {
      if (multi) {
        if (prev.includes(id)) return prev.filter((x) => x !== id);
        if (maxSelect && prev.length >= maxSelect) return prev;
        return [...prev, id];
      }
      return prev[0] === id ? [] : [id];
    });
  };

  const reasonFor = (p: SelectablePlayer) => {
    if (p.is_out) return "OUT";
    if (p.limit_reached) return "LIMIT";
    if (p.is_consecutive && !multi) return "LAST OVER";
    if (excludeIds.includes(p.player_id)) return "PLAYING";
    return null;
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm p-0 sm:p-4"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reducedMotion ? 0 : 0.15 }}
          onClick={onClose}
        >
          <motion.div
            className="w-full sm:max-w-md bg-[#141414] border border-white/10 rounded-t-3xl sm:rounded-3xl overflow-hidden"
            style={{ maxHeight: "88vh" }}
            initial={reducedMotion ? { opacity: 0 } : { y: 80, opacity: 0 }}
            animate={reducedMotion ? { opacity: 1 } : { y: 0, opacity: 1 }}
            exit={reducedMotion ? { opacity: 0 } : { y: 80, opacity: 0 }}
            transition={{ duration: reducedMotion ? 0.1 : 0.3, ease: [0.34, 1.4, 0.64, 1] }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="px-5 pt-5 pb-4 border-b border-white/10" style={{ background: `linear-gradient(135deg, ${accent}18, transparent)` }}>
              <div className="flex items-start justify-between">
                <div>
                  <h3 className="font-display text-lg font-bold text-white">{title}</h3>
                  {subtitle && <p className="text-white/75 text-xs mt-0.5">{subtitle}</p>}
                </div>
                <button onClick={onClose} className="p-1.5 rounded-lg bg-white/5 text-white/50 hover:text-white">
                  <X className="h-4 w-4" />
                </button>
              </div>
              {multi && maxSelect && (
                <div className="mt-2 text-xs" style={{ color: accent }}>
                  {selected.length}/{maxSelect} selected
                </div>
              )}
            </div>

            {/* Player list */}
            <div className="overflow-y-auto px-3 py-2" style={{ maxHeight: "56vh" }}>
              {players.length === 0 ? (
                <p className="text-white/70 text-sm text-center py-8">No eligible players.</p>
              ) : (
                players.map((p, idx) => {
                  const reason = reasonFor(p);
                  const disabled = !!reason;
                  const isSelected = selected.includes(p.player_id);
                  return (
                    <motion.button
                      key={p.player_id}
                      onClick={() => toggle(p.player_id, disabled)}
                      disabled={disabled}
                      className={`w-full flex items-center gap-3 px-3 py-2.5 mb-1.5 rounded-xl border text-left transition-colors ${
                        isSelected ? "border-current" :
                        disabled ? "cursor-not-allowed border-white/5 bg-white/[0.02]" :
                        "border-white/10 bg-white/5 hover:bg-white/10"
                      }`}
                      style={isSelected ? { borderColor: accent, background: accent + "22" } : undefined}
                      initial={reducedMotion ? undefined : { opacity: 0, x: -12 }}
                      animate={reducedMotion ? undefined : { opacity: 1, x: 0 }}
                      transition={{ delay: reducedMotion ? 0 : idx * 0.03, duration: 0.2 }}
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
                        <div className="text-white/75 text-xs capitalize">
                          {p.role}
                          {/* bowling figures */}
                          {p.overs !== undefined && (
                            <span> · {p.overs} ov · {p.wickets}/{p.runs}{p.economy != null ? ` · econ ${p.economy}` : ""}</span>
                          )}
                          {/* batting figures */}
                          {p.runs !== undefined && p.overs === undefined && (p.runs > 0 || (p.balls ?? 0) > 0) && (
                            <span> · {p.runs} ({p.balls})</span>
                          )}
                          {p.is_substitute && <span className="text-amber-400/80"> · reserve</span>}
                        </div>
                      </div>
                      {reason ? (
                        <span className="text-[10px] font-bold px-2 py-1 rounded-full bg-red-500/15 text-red-300 flex items-center gap-1">
                          <Ban className="h-3 w-3" /> {reason}
                        </span>
                      ) : isSelected ? (
                        <span className="h-6 w-6 rounded-full flex items-center justify-center" style={{ background: accent }}>
                          <Check className="h-4 w-4 text-[#09111c]" />
                        </span>
                      ) : (
                        <CircleDot className="h-5 w-5 text-white/60" />
                      )}
                    </motion.button>
                  );
                })
              )}
            </div>

            {/* Confirm */}
            <div className="p-4 border-t border-white/10">
              <button
                onClick={() => onConfirm(selected)}
                disabled={!canConfirm}
                className="w-full py-3.5 rounded-xl font-display font-bold text-black disabled:cursor-not-allowed transition-all active:scale-[0.98]"
                style={{ background: canConfirm ? accent : "#303b4b", color: canConfirm ? "#09111c" : "#e2e8f0" }}
              >
                {multi && maxSelect ? `${confirmLabel} (${selected.length}/${maxSelect})` : confirmLabel}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
