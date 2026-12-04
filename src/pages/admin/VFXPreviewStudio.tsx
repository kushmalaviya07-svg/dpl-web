import React, { useState } from "react";
import { BroadcastEventOverlay } from "../../components/vfx/BroadcastEventOverlay";
import { useAuth } from "../../hooks/useAuth";

type PreviewEvent =
  | "FOUR" | "SIX" | "WICKET" | "RUN_OUT" | "WIDE" | "NO_BALL"
  | "GULLY_CHANCE_1" | "GULLY_CHANCE_2" | "GULLY_CHANCE_3_OUT"
  | "OVER_COMPLETE" | "INNINGS_BREAK" | "FIFTY" | "HUNDRED"
  | "MATCH_WON" | "FINAL_CHAMPION" | "TOSS" | "TEAM_VS_TEAM" | "VICTORY";

const previewEvents: { key: PreviewEvent; label: string; color: string }[] = [
  { key: "FOUR", label: "FOUR", color: "bg-amber-500/20 text-amber-300 border-amber-500/40" },
  { key: "SIX", label: "SIX", color: "bg-ember/20 text-ember border-ember/40" },
  { key: "WICKET", label: "WICKET", color: "bg-red-500/20 text-red-300 border-red-500/40" },
  { key: "RUN_OUT", label: "RUN OUT", color: "bg-orange-500/20 text-orange-300 border-orange-500/40" },
  { key: "WIDE", label: "WIDE", color: "bg-blue-500/20 text-blue-300 border-blue-500/40" },
  { key: "NO_BALL", label: "NO BALL", color: "bg-purple-500/20 text-purple-300 border-purple-500/40" },
  { key: "GULLY_CHANCE_1", label: "GULLY 1/3", color: "bg-yellow-500/20 text-yellow-300 border-yellow-500/40" },
  { key: "GULLY_CHANCE_2", label: "GULLY 2/3", color: "bg-yellow-600/20 text-yellow-400 border-yellow-600/40" },
  { key: "GULLY_CHANCE_3_OUT", label: "GULLY 3/3 OUT", color: "bg-red-600/20 text-red-400 border-red-600/40" },
  { key: "OVER_COMPLETE", label: "OVER COMPLETE", color: "bg-white/10 text-white border-white/20" },
  { key: "INNINGS_BREAK", label: "INNINGS BREAK", color: "bg-indigo-500/20 text-indigo-300 border-indigo-500/40" },
  { key: "FIFTY", label: "FIFTY", color: "bg-green-500/20 text-green-300 border-green-500/40" },
  { key: "HUNDRED", label: "HUNDRED", color: "bg-green-600/20 text-green-400 border-green-600/40" },
  { key: "MATCH_WON", label: "MATCH WON", color: "bg-ember/30 text-ember border-ember/50" },
  { key: "FINAL_CHAMPION", label: "FINAL CHAMPION", color: "bg-yellow-500/30 text-yellow-300 border-yellow-500/50" },
  { key: "TOSS", label: "TOSS", color: "bg-cyan-500/20 text-cyan-300 border-cyan-500/40" },
  { key: "TEAM_VS_TEAM", label: "TEAM VS TEAM", color: "bg-pink-500/20 text-pink-300 border-pink-500/40" },
  { key: "VICTORY", label: "VICTORY", color: "bg-amber-600/20 text-amber-300 border-amber-600/40" },
];

// ADMIN-ONLY VFX Preview Studio.
// These previews are ISOLATED: they never write to match data, never call RPCs,
// and never trigger public effects. They render only in this admin screen.
export const VFXPreviewStudio: React.FC = () => {
  const { user, loading } = useAuth();
  const [activeEvent, setActiveEvent] = useState<PreviewEvent | null>(null);
  const [previewLog, setPreviewLog] = useState<string[]>([]);

  if (loading) return <div className="text-white p-8">Loading...</div>;
  if (!user) return <div className="text-white/50 p-8">Admin access required.</div>;

  const triggerPreview = (ev: PreviewEvent) => {
    setActiveEvent(ev);
    setPreviewLog((log) => [`${new Date().toLocaleTimeString()} — preview: ${ev} (isolated, no data written)`, ...log].slice(0, 10));
  };

  return (
    <div className="p-6 max-w-4xl">
      <div className="bg-yellow-500/10 border border-yellow-500/30 rounded-xl p-3 mb-6">
        <p className="text-yellow-300 text-sm font-semibold">
          PREVIEW MODE — These animations are sample renders only. No match data is modified and no public viewers are affected.
        </p>
      </div>

      <h2 className="font-display text-2xl font-bold text-white mb-4">VFX Preview Studio</h2>
      <p className="text-white/50 text-sm mb-6">Click any event to preview its broadcast animation locally.</p>

      <div className="grid grid-cols-3 gap-3 mb-6">
        {previewEvents.map(({ key, label, color }) => (
          <button
            key={key}
            onClick={() => triggerPreview(key)}
            className={`py-4 rounded-xl border font-semibold text-sm transition-all active:scale-95 ${color}`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="bg-white/5 border border-white/10 rounded-xl p-4">
        <h3 className="text-white/60 text-sm mb-2">Preview log (local only)</h3>
        {previewLog.length === 0 ? (
          <p className="text-white/30 text-sm italic">No previews triggered yet.</p>
        ) : (
          previewLog.map((entry, i) => (
            <div key={i} className="text-white/50 text-xs py-1 border-b border-white/5">{entry}</div>
          ))
        )}
      </div>

      {/* Isolated overlay preview */}
      <BroadcastEventOverlay event={activeEvent as any} triggerOnce onComplete={() => setActiveEvent(null)} />
    </div>
  );
};
