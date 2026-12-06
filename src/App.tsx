import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from './lib/supabase';
import { useData } from './useData';
import { AppCtx, type Ctx, type Tab } from './ctx';
import { Icon } from './ui';
import Auth from './Auth';
import Today from './Today';
import Plan from './Plan';
import Recipes from './Recipes';
import Pantry from './Pantry';
import ShopTab from './Shop';
import ProfileSheet from './Profile';

const TABS: { k: Tab; name: string }[] = [
  { k: 'today', name: 'Today' }, { k: 'plan', name: 'Plan' }, { k: 'recipes', name: 'Recipes' },
  { k: 'pantry', name: 'Pantry' }, { k: 'shop', name: 'Shop' },
];

// A link shared from YouTube (Android share sheet) arrives as /share?text=...
function sharedLink(): string | null {
  if (location.pathname !== '/share') return null;
  const q = new URLSearchParams(location.search);
  const all = [q.get('url'), q.get('text'), q.get('title')].filter(Boolean).join(' ');
  const m = all.match(/https?:\/\/\S+/);
  history.replaceState(null, '', '/');
  return m ? m[0] : null;
}

export default function App() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [tab, setTab] = useState<Tab>(() => (localStorage.getItem('hf-tab') as Tab) || 'today');
  const [msg, setMsg] = useState('');
  const [prof, setProf] = useState(false);
  const [shared, setShared] = useState<string | null>(() => sharedLink());

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);
  useEffect(() => { if (shared) setTab('recipes'); }, [shared]);
  useEffect(() => { localStorage.setItem('hf-tab', tab); }, [tab]);

  const me = session?.user.id ?? null;
  const { d, ready, err, reload } = useData(me);

  const toast = useCallback((m: string) => { setMsg(m); setTimeout(() => setMsg(''), 2600); }, []);
  const run = useCallback(async (p: PromiseLike<{ error: { message: string } | null }>, ok?: string) => {
    const { error } = await p;
    if (error) { toast('Could not save: ' + error.message); return false; }
    if (ok) toast(ok);
    await reload();
    return true;
  }, [reload, toast]);

  const ctx: Ctx | null = useMemo(() => {
    if (!me) return null;
    const allergies = [...new Set(d.profiles.flatMap((p) => p.allergies))];
    return {
      d, me, profile: d.profiles.find((p) => p.user_id === me), people: d.settings?.people ?? 1, allergies,
      reload, toast, run, go: setTab,
    };
  }, [d, me, reload, toast, run]);

  if (session === undefined) return <div className="lock"><div className="spin" /></div>;
  if (!session || !ctx) return <Auth />;
  if (ready && !d.members.some((m) => m.user_id === me)) {
    return (
      <div className="lock">
        <h2>Almost there</h2>
        <p className="mute" style={{ maxWidth: 300 }}>This account isn't in Home Food yet. Sign out, tap First time, and use the invite code with the same email and password.</p>
        <button className="btn" onClick={() => supabase.auth.signOut()}>Sign out</button>
      </div>
    );
  }

  const name = TABS.find((t) => t.k === tab)!.name;
  return (
    <AppCtx.Provider value={ctx}>
      <div className="app">
        <div className="top">
          <h2>{name}</h2>
          <button className="round" aria-label="My profile" onClick={() => setProf(true)}><Icon n="person" size={22} /></button>
        </div>
        <div className="screen">
          {err && <div className="card err">Can't reach the server: {err}. <button className="btn sm ghost" onClick={reload}>Try again</button></div>}
          {!ready ? <div className="empty"><div className="spin" style={{ margin: '0 auto' }} /></div> : (
            <>
              {tab === 'today' && <Today />}
              {tab === 'plan' && <Plan />}
              {tab === 'recipes' && <Recipes shared={shared} clearShared={() => setShared(null)} />}
              {tab === 'pantry' && <Pantry />}
              {tab === 'shop' && <ShopTab />}
            </>
          )}
        </div>
        <nav className="tabs">
          {TABS.map((t) => (
            <button key={t.k} className={tab === t.k ? 'on' : ''} onClick={() => setTab(t.k)}><Icon n={t.k} />{t.name}</button>
          ))}
        </nav>
        {prof && <ProfileSheet onClose={() => setProf(false)} />}
        {msg && <div className="toast">{msg}</div>}
      </div>
    </AppCtx.Provider>
  );
}
