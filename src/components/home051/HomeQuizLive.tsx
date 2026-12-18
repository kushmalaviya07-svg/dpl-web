import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Timer, Trophy } from 'lucide-react';
import { supabase } from '../../hooks/useSupabase';
import './homeQuizLive.css';

type ActiveQuiz = { day: number; closesAt: number };

/** Same official active-round RPC and deadline as the public Fan Zone. */
export function parseActiveQuiz(value: unknown, now = Date.now()): ActiveQuiz | null {
  if (!value || typeof value !== 'object') return null;
  const round = value as { day?: unknown; closes_at?: unknown };
  if (typeof round.day !== 'number' || ![18, 19, 20].includes(round.day) ||
      typeof round.closes_at !== 'string') return null;
  const closesAt = Date.parse(round.closes_at);
  return Number.isFinite(closesAt) && closesAt > now ? { day: round.day, closesAt } : null;
}

export function quizRemaining(closesAt: number, now = Date.now()) {
  return Math.max(0, Math.ceil((closesAt - now) / 1000));
}

export function HomeQuizLive() {
  const [round, setRound] = useState<ActiveQuiz | null>(null);
  const [now, setNow] = useState(Date.now);

  useEffect(() => {
    let mounted = true;
    let pending = false;
    const load = async () => {
      if (!mounted || pending || document.hidden) return;
      pending = true;
      try {
        const { data, error } = await supabase.rpc('dpl38_active');
        if (!mounted || error) return;
        const current = Date.now();
        setNow(current);
        setRound(parseActiveQuiz(data, current));
      } catch {
        // A network failure must never extend the previously confirmed deadline.
      } finally {
        pending = false;
      }
    };
    const resume = () => { setNow(Date.now()); void load(); };
    void load();
    const poll = window.setInterval(load, 4000);
    window.addEventListener('focus', resume);
    document.addEventListener('visibilitychange', resume);
    return () => {
      mounted = false;
      window.clearInterval(poll);
      window.removeEventListener('focus', resume);
      document.removeEventListener('visibilitychange', resume);
    };
  }, []);

  const closesAt = round?.closesAt;
  useEffect(() => {
    if (closesAt == null) return;
    const update = () => setNow(Date.now());
    update();
    const tick = window.setInterval(update, 1000);
    const expiry = window.setTimeout(update, Math.max(0, closesAt - Date.now()));
    return () => { window.clearInterval(tick); window.clearTimeout(expiry); };
  }, [closesAt]);

  if (!round) return null;
  const seconds = quizRemaining(round.closesAt, now);
  if (!seconds) return null;
  const clock = `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
  return (
    <section className="dpl62-quiz-live" aria-label="Live cricket quiz">
      <div className="dpl62-quiz-copy">
        <div className="dpl62-quiz-status" role="status"><span aria-hidden="true" /> QUIZ LIVE · ROUND {round.day - 17}</div>
        <h2><Trophy aria-hidden="true" size={25} /> ક્રિકેટ જ્ઞાન સ્પર્ધા</h2>
        <p>સ્પર્ધા શરૂ થઈ ગઈ છે! સમય પૂરો થાય તે પહેલાં ભાગ લો.</p>
      </div>
      <div className="dpl62-quiz-actions">
        <div className="dpl62-quiz-clock">
          <span><Timer aria-hidden="true" size={15} /> બાકી સમય</span>
          <strong role="timer" aria-live="off">{clock}</strong>
        </div>
        <Link className="dpl62-quiz-link" to="/fans">સ્પર્ધામાં ભાગ લો <ArrowRight size={19} aria-hidden="true" /></Link>
      </div>
    </section>
  );
}
