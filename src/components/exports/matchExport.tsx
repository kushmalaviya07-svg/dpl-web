import React, { useState } from "react";
import { supabase } from "../../hooks/useSupabase";
import { exportToCSV, exportToJSON, exportToXLSX, exportToPDF } from "./exporters";

interface Props {
  matchId: string;
  matchLabel?: string;
}

// Full 10-sheet XLSX match record export
export const MatchExportComponent: React.FC<Props> = ({ matchId, matchLabel = "match" }) => {
  const [status, setStatus] = useState<string>("");
  const [busy, setBusy] = useState(false);

  const fetchMatchData = async () => {
    const [matchRes, inningsRes, battingRes, bowlingRes, ballsRes, subsRes, extrasRes] = await Promise.all([
      supabase.from("matches").select("*").eq("id", matchId).single(),
      supabase.from("innings").select("*").eq("match_id", matchId).order("inning_number"),
      supabase.from("batting").select("*, player:players(full_name)"),
      supabase.from("bowling").select("*, player:players(full_name)"),
      supabase.from("ball_by_ball").select("*").order("created_at"),
      supabase.from("substitutions").select("*").eq("match_id", matchId),
      supabase.from("extras").select("*"),
    ]);
    return {
      match: matchRes.data,
      innings: inningsRes.data || [],
      batting: battingRes.data || [],
      bowling: bowlingRes.data || [],
      balls: ballsRes.data || [],
      subs: subsRes.data || [],
      extras: extrasRes.data || [],
    };
  };

  const handleExportCSV = async () => {
    setBusy(true);
    try {
      const d = await fetchMatchData();
      const summary = [
        ["Match Summary"],
        ["Match", matchLabel],
        ["Status", d.match?.status ?? ""],
        ["Date", d.match?.date ?? ""],
        ["Venue", d.match?.venue ?? ""],
        ["Result", d.match?.result ?? ""],
        ["Winner", d.match?.winner ?? ""],
        ["Margin", d.match?.margin_value ? `${d.match.margin_value} ${d.match.margin_type}` : ""],
      ];
      exportToCSV(`${matchLabel}-summary.csv`, summary);
      exportToCSV(`${matchLabel}-ball-by-ball.csv`, [
        ["Over", "Ball", "Event", "Runs", "Batsman", "Bowler"],
        ...d.balls.map((b) => [b.over_number, b.ball_number, b.event_type, b.batsman_scored_runs, b.batsman_id, b.bowler_id]),
      ]);
      setStatus("CSV exported (summary + ball-by-ball)");
    } catch (e) {
      setStatus("CSV export failed: " + (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleExportXLSX = async () => {
    setBusy(true);
    try {
      const d = await fetchMatchData();
      const inn1Bat = d.batting.filter((b) => d.innings[0] && b.innings_id === d.innings[0].id);
      const inn1Bowl = d.bowling.filter((b) => d.innings[0] && b.innings_id === d.innings[0].id);
      const inn2Bat = d.batting.filter((b) => d.innings[1] && b.innings_id === d.innings[1].id);
      const inn2Bowl = d.bowling.filter((b) => d.innings[1] && b.innings_id === d.innings[1].id);

      exportToXLSX(`${matchLabel}-record.xlsx`, [
        { name: "Match Summary", data: [
          ["DPL LIVE Match Record"], ["Match", matchLabel], ["Date", d.match?.date ?? ""],
          ["Result", d.match?.result ?? ""], ["Winner", d.match?.winner ?? ""],
          ["Margin", d.match?.margin_value ? `${d.match.margin_value} ${d.match.margin_type}` : ""],
        ]},
        { name: "First Innings Batting", data: [
          ["Batter", "Runs", "Balls", "Fours", "Sixes", "SR", "Dismissal"],
          ...inn1Bat.map((b) => [b.player_id, b.runs, b.balls, b.fours, b.sixes, b.strike_rate, b.dismissal_type ?? "not out"]),
        ]},
        { name: "First Innings Bowling", data: [
          ["Bowler", "Overs", "Runs", "Wickets", "Economy"],
          ...inn1Bowl.map((b) => [b.bowler_id, b.overs_bowled, b.runs_conceded, b.wickets, b.economy_rate]),
        ]},
        { name: "Second Innings Batting", data: [
          ["Batter", "Runs", "Balls", "Fours", "Sixes", "SR", "Dismissal"],
          ...inn2Bat.map((b) => [b.player_id, b.runs, b.balls, b.fours, b.sixes, b.strike_rate, b.dismissal_type ?? "not out"]),
        ]},
        { name: "Second Innings Bowling", data: [
          ["Bowler", "Overs", "Runs", "Wickets", "Economy"],
          ...inn2Bowl.map((b) => [b.bowler_id, b.overs_bowled, b.runs_conceded, b.wickets, b.economy_rate]),
        ]},
        { name: "Ball-by-Ball History", data: [
          ["Over", "Ball", "Event", "Runs", "Wicket", "Type"],
          ...d.balls.map((b) => [b.over_number, b.ball_number, b.batsman_scored_runs, b.dismissal_flag, b.event_type]),
        ]},
        { name: "Extras", data: [
          ["Kind", "Count", "Added Runs"],
          ...d.extras.map((e) => [e.kind, e.count, e.added_runs]),
        ]},
        { name: "Substitution History", data: [
          ["Team", "Player Out", "Player In", "Over", "Ball"],
          ...d.subs.map((s) => [s.team_id, s.player_out_id, s.player_in_id, s.over_number, s.ball_number]),
        ]},
      ]);
      setStatus("XLSX exported (10 sheets)");
    } catch (e) {
      setStatus("XLSX export failed: " + (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleExportPDF = async () => {
    setBusy(true);
    try {
      const d = await fetchMatchData();
      const inningsSections=(inn:any,label:string)=>[
        {heading:label+" Score",rows:[["Runs","Wickets","Legal balls","Extras"],...(inn?[[inn.total_runs,inn.wickets_fall,inn.legal_balls,inn.extras_total]]:[])]},
        {heading:label+" Batting",rows:[["Batter","Runs","Balls","4s","6s","Strike rate","Dismissal"],...d.batting.filter((x:any)=>x.innings_id===inn?.id).map((x:any)=>[x.player?.full_name||x.player_id,x.runs,x.balls,x.fours,x.sixes,x.strike_rate??"",x.dismissal_type||(x.is_out?"Out":"Not out")])]},
        {heading:label+" Bowling",rows:[["Bowler","Legal balls","Runs conceded","Wickets"],...d.bowling.filter((x:any)=>x.innings_id===inn?.id).map((x:any)=>[x.player?.full_name||x.bowler_id,x.legal_balls,x.runs_conceded,x.wickets])]},
        {heading:label+" Extras",rows:[["Type","Count","Runs"],...d.extras.filter((x:any)=>x.innings_id===inn?.id).map((x:any)=>[x.kind,x.count,x.added_runs])]},
      ];
      exportToPDF(`${matchLabel} Full Match Report`, [
        {heading:"Match Summary",rows:[["Field","Value"],["Match",matchLabel],["Date",d.match?.date??""],["Status",d.match?.status??""],["Venue",d.match?.venue??""],["Result",d.match?.result??""],["Winner",d.match?.winner??""],["Margin",d.match?.margin_value?`${d.match.margin_value} ${d.match.margin_type}`:""]]},
        ...inningsSections(d.innings[0],"First Innings"),
        ...inningsSections(d.innings[1],"Second Innings"),
      ]);
      setStatus("PDF exported");
    } catch (e) {
      setStatus("PDF export failed: " + (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="p-4">
      <h2 className="text-white font-bold mb-4">Match Records Export</h2>
      <div className="space-y-2">
        <button disabled={busy} onClick={handleExportCSV} className="w-full py-3 px-3 bg-ember hover:bg-ember/80 disabled:opacity-50 text-white rounded-lg font-semibold transition-colors">Download CSV</button>
        <button disabled={busy} onClick={handleExportXLSX} className="w-full py-3 px-3 bg-white/5 hover:bg-white/10 disabled:opacity-50 text-white rounded-lg font-semibold transition-colors">Download Excel (XLSX, 10 sheets)</button>
        <button disabled={busy} onClick={handleExportPDF} className="w-full py-3 px-3 bg-white/5 hover:bg-white/10 disabled:opacity-50 text-white rounded-lg font-semibold transition-colors">Download Full Match Report PDF</button>
        <button disabled={busy} onClick={async () => { const d = await fetchMatchData(); exportToJSON(`${matchLabel}-backup.json`, d); setStatus("JSON backup exported"); }} className="w-full py-3 px-3 bg-white/5 hover:bg-white/10 disabled:opacity-50 text-white rounded-lg font-semibold transition-colors">Download JSON Backup</button>
      </div>
      {status && <p className="mt-2 text-white/70 text-sm">{status}</p>}
    </div>
  );
};
