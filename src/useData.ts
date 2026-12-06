import { useCallback, useEffect, useState } from 'react';
import { supabase } from './lib/supabase';
import type { LogItem, Member, PantryItem, PlanItem, Price, Profile, Recipe, Settings, ShopRow } from './lib/supabase';
import { addDays, monday, today } from './lib/food';

export interface Data {
  members: Member[]; profiles: Profile[]; settings: Settings | null; recipes: Recipe[]; plan: PlanItem[];
  log: LogItem[]; pantry: PantryItem[]; prices: Price[]; shop: ShopRow[];
}
const empty: Data = { members: [], profiles: [], settings: null, recipes: [], plan: [], log: [], pantry: [], prices: [], shop: [] };

// Loads everything this household has (it's small) and reloads when another phone changes something.
export function useData(userId: string | null) {
  const [d, setD] = useState<Data>(empty);
  const [ready, setReady] = useState(false);
  const [err, setErr] = useState('');

  const load = useCallback(async () => {
    if (!userId) return;
    const from = addDays(monday(today()), -28);
    const [m, pr, st, rc, pl, lg, pa, pc, sh] = await Promise.all([
      supabase.from('hf_members').select('user_id,name'),
      supabase.from('hf_profiles').select('*'),
      supabase.from('hf_settings').select('*').eq('id', 1).maybeSingle(),
      supabase.from('hf_recipes').select('*').order('created_at', { ascending: false }),
      supabase.from('hf_plan').select('*').gte('day', from),
      supabase.from('hf_log').select('*').gte('day', addDays(today(), -60)).order('created_at'),
      supabase.from('hf_pantry').select('*').order('name'),
      supabase.from('hf_prices').select('*'),
      supabase.from('hf_shop').select('*').gte('week', from),
    ]);
    const e = [m, pr, st, rc, pl, lg, pa, pc, sh].find((x) => x.error);
    if (e?.error) { setErr(e.error.message); return; }
    setErr('');
    setD({
      members: m.data ?? [], profiles: pr.data ?? [], settings: st.data, recipes: rc.data ?? [], plan: pl.data ?? [],
      log: lg.data ?? [], pantry: pa.data ?? [], prices: pc.data ?? [], shop: sh.data ?? [],
    });
    setReady(true);
  }, [userId]);

  useEffect(() => {
    if (!userId) return;
    load();
    let t: ReturnType<typeof setTimeout> | undefined;
    const soon = () => { clearTimeout(t); t = setTimeout(load, 300); };
    const ch = supabase.channel('hf-live');
    for (const table of ['hf_recipes', 'hf_plan', 'hf_pantry', 'hf_shop', 'hf_settings', 'hf_prices']) {
      ch.on('postgres_changes', { event: '*', schema: 'public', table }, soon);
    }
    ch.subscribe();
    const onVis = () => { if (document.visibilityState === 'visible') load(); };
    document.addEventListener('visibilitychange', onVis);
    return () => { clearTimeout(t); supabase.removeChannel(ch); document.removeEventListener('visibilitychange', onVis); };
  }, [userId, load]);

  return { d, setD, ready, err, reload: load };
}
