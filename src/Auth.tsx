import { useState, type FormEvent } from 'react';
import { supabase } from './lib/supabase';


export default function Auth() {
  const [mode, setMode] = useState<'in' | 'join'>('in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [info, setInfo] = useState('');

  async function forgot() {
    setErr(''); setInfo('');
    if (!email.trim()) { setErr('Type your email first, then tap Forgot password.'); return; }
    setBusy(true);
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: location.origin + '/' });
    setBusy(false);
    if (error) setErr(error.message); else setInfo('Check your email for a link to set a new password. Open it on this phone.');
  }

  async function submit(e: FormEvent) {
    e.preventDefault(); setBusy(true); setErr('');
    try {
      if (mode === 'join') {
        const { data, error } = await supabase.functions.invoke('hf-join', { body: { code, name, email, password } });
        if (error) {
          let msg = 'Could not join.';
          try { msg = (await (error as { context?: Response }).context?.json())?.error ?? msg; } catch { /* keep default */ }
          throw new Error(msg);
        }
        if (!data?.ok) throw new Error('Could not join.');
      }
      const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (error) throw new Error(error.message === 'Invalid login credentials' ? 'Wrong email or password.' : error.message);
    } catch (e2) {
      setErr((e2 as Error).message);
    } finally { setBusy(false); }
  }

  return (
    <form className="lock" onSubmit={submit}>
      <img src="/icons/icon-192.png" width="72" height="72" alt="" style={{ borderRadius: 18 }} /><h2 style={{ fontSize: 34 }}>Home Food</h2>
      <p className="small" style={{ maxWidth: 280 }}>Your recipes, your week, your budget. Have an account (also from Glint)? Sign in. New here? Tap First time and use the invite code.</p>
      <div className="seg" style={{ width: '100%', maxWidth: 320 }}>
        <button type="button" className={mode === "in" ? "on" : ""} onClick={() => setMode('in')}>Sign in</button>
        <button type="button" className={mode === "join" ? "on" : ""} onClick={() => setMode('join')}>First time</button>
      </div>
      <div className="fields">
        {mode === 'join' && <>
          <label className="f">Invite code<input value={code} onChange={(e) => setCode(e.target.value)} autoCapitalize="characters" autoComplete="off" required /></label>
          <label className="f">Your first name<input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} required /></label>
        </>}
        <label className="f">Email<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required /></label>
        <label className="f">Password{mode === 'join' && <span className="small"> (at least 8 characters)</span>}
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} minLength={mode === 'join' ? 8 : undefined}
            autoComplete={mode === 'join' ? 'new-password' : 'current-password'} required /></label>
      </div>
      {err && <p className="err">{err}</p>}
      {info && <p className="small" style={{ maxWidth: 300 }}>{info}</p>}
      <button className="btn wide" disabled={busy} style={{ maxWidth: 320 }}>{busy ? 'One moment…' : mode === 'join' ? 'Join Home Food' : 'Sign in'}</button>
      {mode === 'in' && <button type="button" className="btn sm plain" disabled={busy} onClick={forgot}>Forgot password?</button>}
    </form>
  );
}
