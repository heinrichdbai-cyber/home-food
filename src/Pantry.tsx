import { useState } from 'react';
import { useApp } from './ctx';
import { PLACES, supabase, type PantryItem, type Place, type Unit } from './lib/supabase';
import { daysUntil, fmtQty, parse, step } from './lib/food';
import { Sheet } from './ui';

export default function Pantry() {
  const { d, run } = useApp();
  const [edit, setEdit] = useState<Partial<PantryItem> | null>(null);
  const [q, setQ] = useState('');
  const list = d.pantry.filter((p) => p.name.toLowerCase().includes(q.toLowerCase()));
  const bump = (p: PantryItem, dir: number) => run(supabase.from('hf_pantry').update({ qty: Math.max(0, +p.qty + dir * step(p.unit)) }).eq('id', p.id));

  return (
    <>
      <div className="mute" style={{ marginBottom: 10 }}>What's at home. The shopping list skips what you already have.</div>
      <button className="btn ghost wide" style={{ marginBottom: 12 }} onClick={() => setEdit({ unit: 'g', place: 'Fridge', qty: 0 })}>+ Add something</button>
      {d.pantry.length > 8 && <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search the pantry" style={{ marginBottom: 10 }} />}
      {d.pantry.length === 0 && <div className="empty">Nothing here yet. Add what's in your fridge, freezer and cupboard, or tick items on the shopping list and tap "Put in pantry" after shopping.</div>}
      {PLACES.map((place) => {
        const items = list.filter((p) => p.place === place);
        if (!items.length) return null;
        return (
          <div className="card" key={place}>
            <h3 style={{ marginBottom: 4 }}>{place}</h3>
            <ul className="list">
              {items.map((p) => {
                const n = p.expires ? daysUntil(p.expires) : null;
                return (
                  <li key={p.id} style={+p.qty === 0 ? { opacity: 0.55 } : undefined}>
                    <button className="grow" style={{ border: 0, background: 'none', textAlign: 'left', padding: 0 }} onClick={() => setEdit(p)}>
                      <b>{p.name}</b>
                      <div className="mute">
                        {p.expires ? 'Use by ' + parse(p.expires).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short' }) : 'No date'}{' '}
                        {n != null && n <= 3 && <span className={'pill' + (n < 0 ? ' r' : '')}>{n < 0 ? 'past' : 'soon'}</span>}
                        {+p.qty === 0 && <span className="pill">finished</span>}
                      </div>
                    </button>
                    <div className="qty">
                      <button aria-label="Less" onClick={() => bump(p, -1)}>−</button>
                      <span>{fmtQty(+p.qty, p.unit)}</span>
                      <button aria-label="More" onClick={() => bump(p, 1)}>+</button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
      {edit && <ItemSheet item={edit} onClose={() => setEdit(null)} />}
    </>
  );
}

function ItemSheet({ item, onClose }: { item: Partial<PantryItem>; onClose: () => void }) {
  const { run } = useApp();
  const [name, setName] = useState(item.name ?? '');
  const [qty, setQty] = useState(item.qty != null ? String(item.qty) : '');
  const [unit, setUnit] = useState<Unit>(item.unit ?? 'g');
  const [place, setPlace] = useState<Place>(item.place ?? 'Fridge');
  const [exp, setExp] = useState(item.expires ?? '');
  const save = async () => {
    const row = { name: name.trim(), qty: Math.max(0, +qty || 0), unit, place, expires: exp || null };
    const q = item.id ? supabase.from('hf_pantry').update(row).eq('id', item.id) : supabase.from('hf_pantry').insert(row);
    if (await run(q)) onClose();
  };
  return (
    <Sheet onClose={onClose}>
      <h2 style={{ fontSize: 22, marginBottom: 10 }}>{item.id ? 'Edit' : 'Add to pantry'}</h2>
      <label className="f">What<input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Chicken thighs" maxLength={80} /></label>
      <div className="mute" style={{ marginTop: -4, marginBottom: 10 }}>Use the same name as in your recipes so the shopping list can match it.</div>
      <div className="grid2">
        <label className="f">How much<input type="number" inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value)} /></label>
        <label className="f">Unit
          <select value={unit} onChange={(e) => setUnit(e.target.value as Unit)}><option value="g">grams</option><option value="ml">ml</option><option value="">pieces</option></select>
        </label>
      </div>
      <div className="seg" style={{ marginBottom: 10 }}>
        {PLACES.map((p) => <button key={p} className={place === p ? 'on' : ''} onClick={() => setPlace(p)}>{p}</button>)}
      </div>
      <label className="f">Use by (optional)<input type="date" value={exp} onChange={(e) => setExp(e.target.value)} /></label>
      <button className="btn wide" disabled={!name.trim()} onClick={save}>Save</button>
      {item.id && <button className="btn danger wide" style={{ marginTop: 8 }} onClick={async () => { if (await run(supabase.from('hf_pantry').delete().eq('id', item.id!))) onClose(); }}>Remove from pantry</button>}
    </Sheet>
  );
}
