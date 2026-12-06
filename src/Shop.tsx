import { useMemo, useState } from 'react';
import { useApp } from './ctx';
import { SHOPS, supabase, type Shop, type Unit } from './lib/supabase';
import { addDays, dayLabel, fmtQty, key, monday, rand, shoppingNeeds, today, weekDays, type Need } from './lib/food';
import { Check, Sheet } from './ui';

export default function ShopTab() {
  const { d, people, run, toast } = useApp();
  const [mon, setMon] = useState(() => monday(today()));
  const [price, setPrice] = useState<Need | null>(null);
  const [extra, setExtra] = useState('');
  const [busy, setBusy] = useState(false);
  const shop: Shop = d.settings?.shop ?? 'Checkers';
  const budget = Number(d.settings?.budget ?? 1000);
  const days = weekDays(mon);

  const needs = useMemo(() => shoppingNeeds(d.plan.filter((p) => days.includes(p.day)), d.recipes, d.pantry, d.prices, people),
    [d.plan, d.recipes, d.pantry, d.prices, people, mon]); // eslint-disable-line
  const rows = d.shop.filter((s) => s.week === mon);
  const got = (k: string) => rows.some((s) => s.item === k && s.got);
  const manual = rows.filter((s) => s.manual);
  const tots = SHOPS.map((s) => needs.reduce((a, n) => a + (n.prices[s]?.cost ?? 0), 0));
  const unpriced = SHOPS.map((s) => needs.filter((n) => !n.prices[s]).length);
  const si = SHOPS.indexOf(shop);
  const priced = tots.map((t, i) => (unpriced[i] < needs.length ? t : Infinity));
  const cheap = priced.indexOf(Math.min(...priced));
  const max = Math.max(budget, ...tots, 1);
  const left = budget - tots[si];

  const tick = async (k: string) => {
    const r = rows.find((s) => s.item === k);
    if (r) await run(supabase.from('hf_shop').update({ got: !r.got }).eq('id', r.id));
    else await run(supabase.from('hf_shop').insert({ week: mon, item: k, got: true }));
  };
  const addExtra = async () => {
    const n = extra.trim(); if (!n) return;
    if (await run(supabase.from('hf_shop').upsert({ week: mon, item: n, manual: true, got: false }, { onConflict: 'week,item' }))) setExtra('');
  };

  // After shopping: ticked items go into the pantry (whole packs if a price/pack size is known).
  async function toPantry() {
    setBusy(true);
    const ticked = needs.filter((n) => got(n.key));
    for (const n of ticked) {
      const p = n.prices[shop];
      const add = p ? p.packs * p.pack : n.buy;
      const ex = d.pantry.find((x) => key(x.name) === n.key && x.unit === n.unit);
      const { error } = ex
        ? await supabase.from('hf_pantry').update({ qty: +ex.qty + add }).eq('id', ex.id)
        : await supabase.from('hf_pantry').insert({ name: n.name, qty: add, unit: n.unit, place: 'Cupboard' });
      if (error) { toast('Could not save: ' + error.message); break; }
    }
    await supabase.from('hf_shop').delete().eq('week', mon).eq('manual', false);
    await run(supabase.from('hf_shop').delete().eq('week', mon).eq('manual', true).eq('got', true), `${ticked.length} items put in the pantry`);
    setBusy(false);
  }
  const nTicked = needs.filter((n) => got(n.key)).length;

  return (
    <>
      <div className="row sp" style={{ marginBottom: 10 }}>
        <button className="round" aria-label="Previous week" onClick={() => setMon(addDays(mon, -7))}>‹</button>
        <div style={{ textAlign: 'center' }}><b>{mon === monday(today()) ? 'This week' : `Week of ${dayLabel(mon)}`}</b><div className="mute">For {people} {people === 1 ? 'person' : 'people'}, plan minus pantry</div></div>
        <button className="round" aria-label="Next week" onClick={() => setMon(addDays(mon, 7))}>›</button>
      </div>

      <div className="card">
        <div className="row sp">
          <h3>Budget</h3>
          <div className="row" style={{ gap: 4 }}><span className="mute">R</span>
            <input type="number" inputMode="numeric" defaultValue={budget} key={budget} style={{ width: 110 }} aria-label="Budget in rand"
              onBlur={(e) => { const v = Math.round(+e.target.value); if (v >= 0 && v !== budget) run(supabase.from('hf_settings').update({ budget: v }).eq('id', 1), 'Budget saved'); }} />
          </div>
        </div>
        {SHOPS.map((s, i) => (
          <div className="shopbar" key={s}>
            <span style={{ fontWeight: i === si ? 700 : 400 }}>{s}</span>
            <div className="bar"><i style={{ width: `${(tots[i] / max) * 100}%`, background: tots[i] > budget ? 'var(--warn)' : i === cheap ? 'var(--bas)' : 'var(--pap)' }} /></div>
            <span className="right">{rand(tots[i])}</span>
          </div>
        ))}
        <div className="mute">
          {needs.length === 0 ? 'Plan some meals and the list fills itself.' :
            unpriced[si] > 0 ? `${unpriced[si]} of ${needs.length} items have no ${shop} price yet. Tap an item to add its price once; the app remembers it.` :
              cheap >= 0 && cheap !== si ? `${SHOPS[cheap]} looks cheapest this week by ${rand(tots[si] - tots[cheap])}.` : `${shop} is cheapest for the prices you have.`}
        </div>
      </div>

      <div className="seg" style={{ marginBottom: 12 }}>
        {SHOPS.map((s) => <button key={s} className={s === shop ? 'on' : ''} onClick={() => run(supabase.from('hf_settings').update({ shop: s }).eq('id', 1))}>{s}</button>)}
      </div>

      {needs.length > 0 && (
        <div className="card" style={{ background: left < 0 ? 'var(--warnL)' : 'var(--basL)', border: 0 }}>
          <div className="row sp">
            <b style={{ color: left < 0 ? 'var(--warn)' : 'var(--bas)' }}>{left < 0 ? `${rand(-left)} over budget` : `${rand(left)} under budget`}</b>
            <span className="num" style={{ fontSize: 22, fontWeight: 800 }}>{rand(tots[si])}</span>
          </div>
          <div className="mute">{needs.length} items at {shop}{unpriced[si] ? `, ${unpriced[si]} not priced yet` : ''}</div>
        </div>
      )}

      {needs.length > 0 && (
        <div className="card">
          <ul className="list">
            {needs.map((n) => {
              const p = n.prices[shop];
              const g = got(n.key);
              return (
                <li key={n.key + n.unit}>
                  <button className={'chk s' + (g ? ' on' : '')} aria-label={g ? 'Not got' : 'Got it'} onClick={() => tick(n.key)}><Check /></button>
                  <button className="grow" style={{ border: 0, background: 'none', textAlign: 'left', padding: 0, ...(g ? { textDecoration: 'line-through', opacity: 0.6 } : {}) }} onClick={() => setPrice(n)}>
                    <b>{n.name}</b>
                    <div className="mute">need {fmtQty(n.buy, n.unit)}{n.have > 0 ? ` (have ${fmtQty(n.have, n.unit)})` : ''}{p ? ` · ${p.packs} × ${fmtQty(p.pack, n.unit)}` : ''}</div>
                  </button>
                  {p ? <span className="right">{rand(p.cost)}</span> : <button className="btn sm ghost" onClick={() => setPrice(n)}>Price</button>}
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <div className="card">
        <h3 style={{ marginBottom: 6 }}>Also buy</h3>
        <ul className="list">
          {manual.map((m) => (
            <li key={m.id}>
              <button className={'chk s' + (m.got ? ' on' : '')} aria-label="Got it" onClick={() => run(supabase.from('hf_shop').update({ got: !m.got }).eq('id', m.id))}><Check /></button>
              <span className="grow" style={m.got ? { textDecoration: 'line-through', opacity: 0.6 } : undefined}>{m.item}</span>
              <button className="x" aria-label="Remove" onClick={() => run(supabase.from('hf_shop').delete().eq('id', m.id))}>✕</button>
            </li>
          ))}
        </ul>
        <div className="row" style={{ marginTop: 6 }}>
          <input value={extra} onChange={(e) => setExtra(e.target.value)} placeholder="e.g. Toilet paper" maxLength={80} onKeyDown={(e) => { if (e.key === 'Enter') addExtra(); }} aria-label="Extra item" />
          <button className="btn sm" onClick={addExtra} disabled={!extra.trim()}>Add</button>
        </div>
      </div>

      {nTicked > 0 && <button className="btn wide" disabled={busy} onClick={toPantry}>{busy ? 'Saving…' : `Done shopping: put ${nTicked} ticked item${nTicked === 1 ? '' : 's'} in the pantry`}</button>}
      {price && <PriceSheet n={price} onClose={() => setPrice(null)} />}
    </>
  );
}

function PriceSheet({ n, onClose }: { n: Need; onClose: () => void }) {
  const { d, run } = useApp();
  const cur = (s: Shop) => d.prices.find((p) => p.item === n.key && p.shop === s && p.unit === n.unit);
  const [pack, setPack] = useState(String(SHOPS.map(cur).find(Boolean)?.pack_qty ?? (n.unit === '' ? 1 : n.unit === 'g' ? 1000 : 1000)));
  const [vals, setVals] = useState<Record<Shop, string>>(() => Object.fromEntries(SHOPS.map((s) => [s, cur(s) ? String(cur(s)!.price) : ''])) as Record<Shop, string>);
  const unitName: Record<Unit, string> = { g: 'grams', ml: 'ml', '': 'pieces' };
  async function save() {
    const rows = SHOPS.filter((s) => vals[s] !== '' && +vals[s] >= 0).map((s) => ({ item: n.key, shop: s, pack_qty: Math.max(0.01, +pack || 1), unit: n.unit, price: +vals[s] }));
    if (!rows.length) { onClose(); return; }
    if (await run(supabase.from('hf_prices').upsert(rows, { onConflict: 'item,shop' }), 'Prices saved')) onClose();
  }
  return (
    <Sheet onClose={onClose}>
      <h2 style={{ fontSize: 22, marginBottom: 4 }}>{n.name}</h2>
      <p className="mute" style={{ marginTop: 0 }}>Type the shelf price once per shop. Leave a shop empty if you don't buy it there.</p>
      <label className="f">Pack size ({unitName[n.unit]})<input type="number" inputMode="decimal" value={pack} onChange={(e) => setPack(e.target.value)} /></label>
      {SHOPS.map((s) => (
        <label className="f" key={s}>{s} price (R)<input type="number" inputMode="decimal" value={vals[s]} onChange={(e) => setVals({ ...vals, [s]: e.target.value })} placeholder="e.g. 49.99" /></label>
      ))}
      <button className="btn wide" onClick={save}>Save prices</button>
    </Sheet>
  );
}
