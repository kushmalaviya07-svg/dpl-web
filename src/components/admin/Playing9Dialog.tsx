import React, { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { X, Check, Shield, UserX2 } from "lucide-react";
import { useMotionSettings } from "../MotionSettings";

export interface SquadPlayer {
  player_id: string;
  is_substitute?: boolean;
  full_name: string;
  initials: string;
  photo_url: string | null;
  role: string;
}

interface Props {
  open: boolean;
  teamName: string;
  accentColor: string;
  squad: SquadPlayer[];
  initialPlaying?: string[];
  initialReserve?: string | null;
  onSave: (playing: string[], reserve: string) => void;
  onClose: () => void;
}

// Manual Playing 9 selection: exactly 9 playing + 1 reserve from the 10 registered.
// Never auto-selects — the admin taps every player explicitly.
const EMPTY_PLAYING: string[] = [];
export const Playing9Dialog: React.FC<Props> = ({
  open, teamName, accentColor, squad, initialPlaying = EMPTY_PLAYING, initialReserve,
  onSave, onClose,
}) => {
  const [playing, setPlaying] = useState<string[]>(initialPlaying);
  const [reserve, setReserve] = useState<string | null>(initialReserve ?? null);
  const { reducedMotion } = useMotionSettings();

  useEffect(() => {
    if (open) {
      setPlaying(initialPlaying);
      setReserve(initialReserve ?? null);
    }
  }, [open, initialPlaying, initialReserve]);

  const togglePlaying = (id: string) => {
    if (reserve === id) setReserve(null); // pulling the reserve into play clears reserve slot
    setPlaying((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 9) return prev; // cap at 9
      return [...prev, id];
    });
  };

  const setAsReserve = (id: string) => {
    if (playing.includes(id)) return; // must not be playing
    setReserve((prev) => (prev === id ? null : id));
  };

  const canSave = playing.length === 9 && reserve !== null && !playing.includes(reserve);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm"
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
          transition={{ duration: reducedMotion ? 0 : 0.15 }}
          onClick={onClose}
        >
          <motion.div
            className="w-full sm:max-w-md bg-[#141414] border border-white/10 rounded-t-3xl sm:rounded-3xl overflow-hidden flex flex-col"
            style={{ maxHeight: "90vh" }}
            initial={reducedMotion ? { opacity: 0 } : { y: 80, opacity: 0 }}
            animate={reducedMotion ? { opacity: 1 } : { y: 0, opacity: 1 }}
            exit={reducedMotion ? { opacity: 0 } : { y: 80, opacity: 0 }}
            transition={{ duration: reducedMotion ? 0.1 : 0.3, ease: [0.34, 1.4, 0.64, 1] }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 pt-5 pb-4 border-b border-white/10"
              style={{ background: `linear-gradient(135deg, ${accentColor}18, transparent)` }}>
              <div className="flex items-start justify-between">
                <div>
                  <h3 className="font-display text-lg font-bold text-white">Playing 9 — {teamName}</h3>
                  <p className="text-white/40 text-xs mt-0.5">Tap a player to select for playing 9 · hold the shield icon to set reserve</p>
                </div>
                <button onClick={onClose} className="p-1.5 rounded-lg bg-white/5 text-white/50 hover:text-white">
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="mt-2 flex items-center gap-3 text-xs">
                <span style={{ color: accentColor }}>{playing.length}/9 playing</span>
                <span className={reserve ? "text-amber-400" : "text-white/30"}>
                  Reserve: {reserve ? squad.find((s) => s.player_id === reserve)?.full_name : "not set"}
                </span>
              </div>
            </div>

            <div className="overflow-y-auto px-3 py-2 flex-1" style={{ maxHeight: "58vh" }}>
              {squad.length !== 10 ? (
                <p className="text-red-300 text-sm text-center py-8">
                  {squad.length}/10 players registered. Register exactly 10 players for this team first.
                </p>
              ) : (
                squad.map((p, idx) => {
                  const isPlaying = playing.includes(p.player_id);
                  const isReserve = reserve === p.player_id;
                  return (
                    <motion.div
                      key={p.player_id}
                      className={`w-full flex items-center gap-3 px-3 py-2.5 mb-1.5 rounded-xl border transition-colors ${
                        isPlaying ? "border-current bg-current/10" :
                        isReserve ? "border-amber-500/50 bg-amber-500/10" :
                        "border-white/10 bg-white/5"
                      }`}
                      style={isPlaying ? { borderColor: accentColor, background: accentColor + "1c" } : undefined}
                      initial={reducedMotion ? undefined : { opacity: 0, x: -12 }}
                      animate={reducedMotion ? undefined : { opacity: 1, x: 0 }}
                      transition={{ delay: reducedMotion ? 0 : idx * 0.03 }}
                    >
                      <button onClick={() => togglePlaying(p.player_id)} className="flex items-center gap-3 flex-1 min-w-0 text-left">
                        {p.photo_url ? (
                          <img src={p.photo_url} alt="" className="h-11 w-11 rounded-full object-cover border border-white/10" />
                        ) : (
                          <div className="h-11 w-11 rounded-full bg-white/10 border border-white/10 flex items-center justify-center text-white/60 text-sm font-bold">
                            {p.initials}
                          </div>
                        )}
                        <div className="flex-1 min-w-0">
                          <div className="text-white text-sm font-medium truncate">{p.full_name}</div>
                          <div className="text-white/40 text-xs capitalize">{p.role}</div>
                        </div>
                        {isPlaying && (
                          <span className="h-6 w-6 rounded-full flex items-center justify-center" style={{ background: accentColor }}>
                            <Check className="h-4 w-4 text-black" />
                          </span>
                        )}
                      </button>
                      <button
                        onClick={() => setAsReserve(p.player_id)}
                        disabled={isPlaying}
                        title={isPlaying ? "Playing players cannot be the reserve" : "Set as reserve"}
                        className={`p-2 rounded-lg ${isReserve ? "bg-amber-500/30 text-amber-300" : "bg-white/5 text-white/40 hover:text-white"} disabled:opacity-20`}
                      >
                        {isReserve ? <UserX2 className="h-4 w-4" /> : <Shield className="h-4 w-4" />}
                      </button>
                    </motion.div>
                  );
                })
              )}
            </div>

            <div className="p-4 border-t border-white/10">
              <button
                onClick={() => reserve && onSave(playing, reserve)}
                disabled={!canSave}
                className="w-full py-3.5 rounded-xl font-display font-bold text-black disabled:opacity-30 transition-all active:scale-[0.98]"
                style={{ background: accentColor }}
              >
                Save Playing 9 {playing.length === 9 && reserve ? "" : `(${playing.length}/9)`}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
