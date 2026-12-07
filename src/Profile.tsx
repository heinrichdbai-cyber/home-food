import { useState } from 'react';
import { useApp } from './ctx';
import { ALLERGENS, supabase, type Profile } from './lib/supabase';
import { target } from './lib/food';
import { Sheet } from './ui';

const ACT: [number, string][] = [[1.2, 'Sitting most of the day'], [1.375, 'Light exercise 1-3 days a week'], [1.55, 'Exercise 3-5 days a week'], [1.725, 'Hard exercise 6-7 days a week'], [1.9, 'Very hard work or training']];

export default function ProfileSheet({ onClose }: { onClose: () => void }) {
  const { d, me, profile, run, people } = useApp();
  const memberName = d.members.find((m) => m.user_id === me)?.name ?? '';
  const [p, setP] = useState<Profile>(profile ?? { user_id: me, sex: 'male', age: 25, height_cm: 175, weight_kg: 75, activity: 1.375, goal: 'keep', allergies: [] });
  const [ppl, setPpl] = useState(people);
  const [nm, setNm] = useState(memberName);
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof Profile>(k: K, v: Profile[K]) => setP({ ...p, [k]: v });
  const num = (v: string, f: number) => (Number.isFinite(+v) && +v > 0 ? +v : f);

  async function save() {
    setBusy(true);
    const ok = await run(supabase.from('hf_profiles').upsert({ ...p, user_id: me }));
    if (ok && ppl !== people) await run(supabase.from('hf_settings').update({ people: ppl }).eq('id', 1));
    if (ok && nm.trim() && nm.trim() !== memberName) await run(supabase.from('hf_members').update({ name: nm.trim() }).eq('user_id', me));
    setBusy(false);
    if (ok) onClose();
  }

  return (
    <Sheet onClose={onClose}>
      <h2 style={{ fontSize: 24, marginBottom: 12 }}>My profile</h2>
      <label className="f">Name<input value={nm} onChange={(e) => setNm(e.target.value)} maxLength={40} /></label>
      <div className="mute">How many people do you cook for? (shared, scales recipes and shopping)</div>
      <div className="seg" style={{ margin: '4px 0 12px' }}>
        {[1, 2, 3, 4, 5, 6].map((n) => <button key={n} className={ppl === n ? 'on' : ''} onClick={() => setPpl(n)}>{n}</button>)}
      </div>
      <div className="mute">Sex</div>
      <div className="seg" style={{ margin: '4px 0 12px' }}>
        {(['male', 'female'] as const).map((s) => <button key={s} className={p.sex === s ? 'on' : ''} onClick={() => set('sex', s)}>{s === 'male' ? 'Male' : 'Female'}</button>)}
      </div>
      <div className="grid3">
        <label className="f">Age<input type="number" inputMode="numeric" defaultValue={p.age} onChange={(e) => set('age', num(e.target.value, p.age))} /></label>
        <label className="f">Height cm<input type="number" inputMode="decimal" defaultValue={p.height_cm} onChange={(e) => set('height_cm', num(e.target.value, p.height_cm))} /></label>
        <label className="f">Weight kg<input type="number" inputMode="decimal" defaultValue={p.weight_kg} onChange={(e) => set('weight_kg', num(e.target.value, p.weight_kg))} /></label>
      </div>
      <label className="f">How active are you?
        <select value={p.activity} onChange={(e) => set('activity', +e.target.value)}>
          {ACT.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
        </select>
      </label>
      <div className="mute">Goal</div>
      <div className="seg" style={{ margin: '4px 0 12px' }}>
        {(['lose', 'keep', 'gain'] as const).map((g) => <button key={g} className={p.goal === g ? 'on' : ''} onClick={() => set('goal', g)}>{g[0].toUpperCase() + g.slice(1)} weight</button>)}
      </div>
      <div className="mute">Allergies (recipes with these get a red warning)</div>
      <div className="chips" style={{ margin: '6px 0 14px' }}>
        {ALLERGENS.map((a) => {
          const on = p.allergies.includes(a);
          return <button key={a} className={'btn sm ' + (on ? '' : 'ghost')} onClick={() => set('allergies', on ? p.allergies.filter((x) => x !== a) : [...p.allergies, a])}>{a}</button>;
        })}
      </div>
      <div className="card" style={{ background: 'var(--papL)', border: 0 }}>
        <div className="mute">Your daily target</div>
        <div className="num" style={{ fontSize: 28, fontWeight: 800 }}>{target(p).toLocaleString('en-ZA')} kcal</div>
        <div className="mute">Mifflin-St Jeor formula, times your activity, then {p.goal === 'lose' ? 'minus 500 to lose about 0.5 kg a week' : p.goal === 'gain' ? 'plus 300 to gain slowly' : 'kept as is'}.</div>
      </div>
      <button className="btn wide" disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save'}</button>
      <button className="btn wide plain" style={{ marginTop: 8 }} onClick={() => supabase.auth.signOut({ scope: 'local' })}>Sign out</button>
    </Sheet>
  );
}
