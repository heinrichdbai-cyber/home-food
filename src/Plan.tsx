import { useState } from 'react';
import { useApp } from './ctx';
import { SLOTS, SLOT_NAME, supabase, type Recipe, type Slot } from './lib/supabase';
import { addDays, badAllergens, dayLabel, longDay, monday, today, weekDays } from './lib/food';
import { Sheet, Thumb } from './ui';

export default function Plan() {
  const { d, people, allergies, go } = useApp();
  const [mon, setMon] = useState(() => monday(today()));
  const [pick, setPick] = useState<{ day: string; slot: Slot } | null>(null);
  const days = weekDays(mon);
  const t = today();

  return (
    <>
      <div className="row sp" style={{ marginBottom: 10 }}>
        <button className="round" aria-label="Previous week" onClick={() => setMon(addDays(mon, -7))}>‹</button>
        <div style={{ textAlign: 'center' }}>
          <b>{mon === monday(t) ? 'This week' : `Week of ${dayLabel(mon)}`}</b>
          <div className="mute">Cooking for {people}</div>
        </div>
        <button className="round" aria-label="Next week" onClick={() => setMon(addDays(mon, 7))}>›</button>
      </div>
      <button className="btn ghost wide" style={{ marginBottom: 12 }} onClick={() => go('shop')}>See shopping list for this week</button>
      {d.recipes.length === 0 && <div className="card mute">Add a recipe from YouTube first (Recipes tab), then plan it here. Snacks can also be typed in without a recipe.</div>}
      {days.map((day) => (
        <div className="day" key={day}>
          <h3>{longDay(day)}{day === t ? ' · today' : ''}</h3>
          {SLOTS.map((slot) => {
            const p = d.plan.find((x) => x.day === day && x.slot === slot);
            const r = p?.recipe_id ? d.recipes.find((x) => x.id === p.recipe_id) ?? null : null;
            if (!p) return (
              <button key={slot} className="slot empty" onClick={() => setPick({ day, slot })}>
                <span className="lbl">{SLOT_NAME[slot]}</span>+ Add {slot === 'snack' ? 'a snack' : 'a recipe'}
              </button>
            );
            const bad = r ? badAllergens(r, allergies) : [];
            return (
              <button key={slot} className={'slot' + (day === t ? ' today' : '')} onClick={() => setPick({ day, slot })}>
                <span className="lbl">{SLOT_NAME[slot]}</span>
                {r ? <Thumb r={r} small /> : <div className="thumb s" style={{ background: 'var(--bas)' }}>S</div>}
                <div className="grow">
                  <b style={{ fontSize: 14 }}>{r?.name ?? p.label}</b>
                  <div className="mute">{r?.kcal ?? p.kcal ?? 0} kcal{bad.length > 0 && <span style={{ color: 'var(--warn)' }}> · contains {bad.join(', ').toLowerCase()}</span>}</div>
                </div>
              </button>
            );
          })}
        </div>
      ))}
      {pick && <PickSheet day={pick.day} slot={pick.slot} onClose={() => setPick(null)} />}
    </>
  );
}

export function PickSheet({ day, slot, onClose }: { day: string; slot: Slot; onClose: () => void }) {
  const { d, run, allergies } = useApp();
  const cur = d.plan.find((x) => x.day === day && x.slot === slot);
  const [q, setQ] = useState('');
  const [label, setLabel] = useState(cur?.label ?? '');
  const [kcal, setKcal] = useState(cur?.kcal ? String(cur.kcal) : '');
  const list = d.recipes.filter((r) => r.name.toLowerCase().includes(q.toLowerCase()));

  const set = async (r: Recipe | null) => {
    const row: { day: string; slot: Slot; recipe_id: string | null; label: string | null; kcal: number | null } = r ? { day, slot, recipe_id: r.id, label: null, kcal: null } : { day, slot, recipe_id: null, label: label.trim(), kcal: Math.round(+kcal || 0) };
    if (await run(supabase.from('hf_plan').upsert(row, { onConflict: 'day,slot' }))) onClose();
  };
  const clear = async () => { if (cur && await run(supabase.from('hf_plan').delete().eq('id', cur.id))) onClose(); };

  return (
    <Sheet onClose={onClose}>
      <h2 style={{ fontSize: 22, marginBottom: 10 }}>{longDay(day)} · {SLOT_NAME[slot]}</h2>
      {slot === 'snack' && (
        <div className="card" style={{ background: 'var(--bg)', border: 0 }}>
          <div className="mute" style={{ marginBottom: 6 }}>Quick snack (no recipe needed)</div>
          <div className="grid2">
            <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="e.g. Yoghurt and fruit" maxLength={80} aria-label="Snack" />
            <input type="number" inputMode="numeric" value={kcal} onChange={(e) => setKcal(e.target.value)} placeholder="kcal" aria-label="Calories" />
          </div>
          <button className="btn wide" style={{ marginTop: 8 }} disabled={!label.trim()} onClick={() => set(null)}>Save snack</button>
        </div>
      )}
      {d.recipes.length > 6 && <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search recipes" style={{ marginBottom: 8 }} />}
      {list.map((r) => {
        const bad = badAllergens(r, allergies);
        return (
          <button key={r.id} className={'slot' + (cur?.recipe_id === r.id ? ' today' : '')} onClick={() => set(r)}>
            <Thumb r={r} small />
            <div className="grow"><b>{r.name}</b><div className="mute">{r.kcal} kcal{r.minutes ? ` · ${r.minutes} min` : ''}{bad.length > 0 && <span style={{ color: 'var(--warn)' }}> · contains {bad.join(', ').toLowerCase()}</span>}</div></div>
          </button>
        );
      })}
      {d.recipes.length === 0 && <p className="mute">No recipes yet. Add one from YouTube in the Recipes tab.</p>}
      {cur && <button className="btn danger wide" style={{ marginTop: 8 }} onClick={clear}>Clear this slot</button>}
    </Sheet>
  );
}
