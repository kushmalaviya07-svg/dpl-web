import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "../hooks/useSupabase";

export const AdminLogin = () => {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const navigate = useNavigate();
  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const { data, error: authError } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (authError) throw authError;
      if (!data.user) throw new Error("No authenticated user returned.");
      const { data: profile, error: profileError } = await supabase.from("profiles").select("role").eq("id", data.user.id).maybeSingle();
      if (profileError || profile?.role !== "admin") {
        await supabase.auth.signOut();
        throw new Error(profileError?.message || "Access denied: administrator role required.");
      }
      navigate("/admin", { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : String((err as {message?: string})?.message || err));
    } finally { setBusy(false); }
  };
  return (
    <div className="min-h-screen flex items-center justify-center bg-graphite px-4 elite-login">
      <div className="w-full max-w-md bg-graphite/80 border border-white/10 rounded-xl p-8">
        <img className="elite-login-logo" src="/assets/images/dpl/DPL%20LOGO.png" alt="DPL"/><h1 className="font-display text-3xl font-bold text-white mb-6 text-center">Admin Login</h1>
        <form className="space-y-4" onSubmit={submit}>
          <div><label htmlFor="admin-email" className="block text-white/70 mb-1">Email</label>
          <input id="admin-email" type="email" autoComplete="username" required value={email} onChange={e => setEmail(e.target.value)} className="w-full px-4 py-3 bg-white/5 border border-white/10 rounded-lg text-white" /></div>
          <div><label htmlFor="admin-password" className="block text-white/70 mb-1">Password</label>
          <input id="admin-password" type="password" autoComplete="current-password" required value={password} onChange={e => setPassword(e.target.value)} className="w-full px-4 py-3 bg-white/5 border border-white/10 rounded-lg text-white" /></div>
          {error && <p role="alert" className="text-red-400 text-sm">{error}</p>}
          <button disabled={busy} type="submit" className="w-full py-3 bg-ember hover:bg-ember/80 text-white font-semibold rounded-lg disabled:opacity-50">{busy ? "Signing in..." : "Sign In"}</button>
        </form>
      </div>
    </div>
  );
};
