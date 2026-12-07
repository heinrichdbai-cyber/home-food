import { useEffect, useRef, useState } from 'react';
import { useApp } from './ctx';
import { ALLERGENS, SLOTS, SLOT_NAME, supabase, type Ingredient, type Recipe, type Step, type Unit } from './lib/supabase';
import { addDays, badAllergens, dayLabel, fmtQty, key, monday, scaled, today, weekDays } from './lib/food';
import { Sheet, colorFor, thumbUrl } from './ui';

type Draft = Omit<Recipe, 'id' | 'created_at' | 'notes'> & { id?: string; notes: string | null; questions?: string[] };

export default function Recipes({ shared, clearShared }: { shared: string | null; clearShared: () => void }) {
  const { d, allergies } = useApp();
  const [q, setQ] = useState('');
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState<Recipe | null>(null);
  const [edit, setEdit] = useState<Draft | null>(null);
  useEffect(() => { if (shared) setAdding(true); }, [shared]);
  const list = d.recipes.filter((r) => (r.name + ' ' + (r.channel ?? '')).toLowerCase().includes(q.toLowerCase()));
  const cur = open ? d.recipes.find((r) => r.id === open.id) ?? null : null;

  return (
    <>
      <button className="btn wide" style={{ marginBottom: 12 }} onClick={() => setAdding(true)}>+ Add a recipe</button>
      {d.recipes.length > 4 && <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search your recipes" style={{ marginBottom: 10 }} />}
      {d.recipes.length === 0 ? (
        <div className="empty">
          <p><b>Your recipe book is empty.</b></p>
          <p>Find a recipe video on YouTube, tap <b>Share</b> and pick <b>Home Food</b> (Android, once the app is installed), or copy the link and tap Add a recipe. Instagram, Pinterest and recipe websites work too.</p>
        </div>
      ) : (
        <>
          <div className="mute" style={{ marginBottom: 10 }}>{d.recipes.length} recipe{d.recipes.length === 1 ? '' : 's'}, all from videos you sent</div>
          <div className="rgrid">
            {list.map((r) => {
              const bad = badAllergens(r, allergies);
              const u = thumbUrl(r);
              return (
                <button key={r.id} className="rcard" onClick={() => setOpen(r)}>
                  <div className="img" style={{ backgroundColor: colorFor(r.name), backgroundImage: u ? `linear-gradient(transparent 40%,rgba(0,0,0,.65)),url(${u})` : undefined }}>
                    {r.channel ? `▶ ${r.channel}` : ''}
                  </div>
                  <div className="b">
                    <h3>{r.name}</h3>
                    <div className="mute">{r.kcal} kcal{r.minutes ? ` · ${r.minutes} min` : ''}</div>
                    {bad.length > 0 && <span className="pill r">Has {bad.join(', ').toLowerCase()}</span>}
                  </div>
                </button>
              );
            })}
          </div>
        </>
      )}
      {adding && <AddSheet initial={shared} onClose={() => { setAdding(false); clearShared(); }} onDraft={(dr) => { setAdding(false); clearShared(); setEdit(dr); }} />}
      {edit && <EditSheet draft={edit} onClose={() => setEdit(null)} onSaved={(r) => { setEdit(null); setOpen(r); }} />}
      {cur && !edit && <DetailSheet r={cur} onClose={() => setOpen(null)} onEdit={() => setEdit({ ...cur })} />}
    </>
  );
}

function AddSheet({ initial, onClose, onDraft }: { initial: string | null; onClose: () => void; onDraft: (d: Draft) => void }) {
  const [url, setUrl] = useState(initial ?? '');
  const [text, setText] = useState('');
  const [showText, setShowText] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const started = useRef(false);

  async function go() {
    setBusy(true); setErr('');
    try {
      const { data, error } = await supabase.functions.invoke('hf-recipe', { body: { url: url.trim(), text: text.trim() } });
      let body = data;
      if (error) { try { body = await (error as { context?: Response }).context?.json(); } catch { body = null; } }
      if (body?.recipe) {
        const r = body.recipe;
        onDraft({
          name: r.name || r.title || 'Recipe', channel: r.channel, video_url: r.video_url, video_id: r.video_id,
          minutes: r.minutes, servings: r.servings || 2, kcal: r.kcal || 0, protein: r.protein || 0, carbs: r.carbs || 0, fat: r.fat || 0,
          ingredients: r.ingredients ?? [], steps: r.steps ?? [], allergens: r.allergens ?? [], notes: null, questions: r.questions ?? [],
        });
        return;
      }
      if (body?.need_text) setShowText(true);
      setErr(body?.error ?? 'Something went wrong. Try again.');
    } catch (e) {
      setErr((e as Error).message);
    } finally { setBusy(false); }
  }
  useEffect(() => { if (initial && !started.current) { started.current = true; go(); } }); // auto-start for shared links

  return (
    <Sheet onClose={onClose}>
      <h2 style={{ fontSize: 22, marginBottom: 6 }}>Add a recipe</h2>
      <p className="mute" style={{ marginTop: 0 }}>Paste a link from YouTube, Instagram, Pinterest or a recipe website. On Android you can also tap Share in those apps and pick Home Food.</p>
      <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://..." inputMode="url" aria-label="Recipe link" />
      {showText ? (
        <label className="f" style={{ marginTop: 10 }}>Recipe text (caption, description or pinned comment)
          <textarea value={text} onChange={(e) => setText(e.target.value)} placeholder="Paste the ingredients and steps from the post or video" />
        </label>
      ) : <button className="btn sm plain" style={{ marginTop: 8 }} onClick={() => setShowText(true)}>Paste the recipe text instead</button>}
      {err && <p className="err">{err}</p>}
      <button className="btn wide" style={{ marginTop: 10 }} disabled={busy || (!url.trim() && !text.trim())} onClick={go}>
        {busy ? (/youtu/.test(url) ? 'Watching the video… (up to a minute)' : 'Reading the recipe…') : 'Make the recipe'}
      </button>
      <p className="mute">Only what's in that link is used. If it doesn't give an amount, you'll be asked instead of it guessing.</p>
    </Sheet>
  );
}

function EditSheet({ draft, onClose, onSaved }: { draft: Draft; onClose: () => void; onSaved: (r: Recipe) => void }) {
  const { run, toast } = useApp();
  const [r, setR] = useState<Draft>(draft);
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setR({ ...r, [k]: v });
  const setIng = (i: number, p: Partial<Ingredient>) => set('ingredients', r.ingredients.map((x, j) => (j === i ? { ...x, ...p } : x)));
  const setStep = (i: number, text: string) => set('steps', r.steps.map((x, j) => (j === i ? { ...x, text } : x)));
  const missing = r.ingredients.filter((i) => i.qty == null && !/salt|pepper|water/i.test(i.name)).length;

  async function save() {
    setBusy(true);
    const row = {
      name: r.name.trim() || 'Recipe', channel: r.channel, video_url: r.video_url, video_id: r.video_id,
      minutes: r.minutes, servings: Math.max(1, Math.round(r.servings)), kcal: Math.round(r.kcal), protein: r.protein, carbs: r.carbs, fat: r.fat,
      ingredients: r.ingredients.filter((i) => i.name.trim()).map((i) => ({ ...i, name: i.name.trim() })),
      steps: r.steps.filter((s: Step) => s.text.trim()), allergens: r.allergens, notes: r.notes,
    };
    const q = r.id ? supabase.from('hf_recipes').update(row).eq('id', r.id).select().single() : supabase.from('hf_recipes').insert(row).select().single();
    const { data, error } = await q;
    setBusy(false);
    if (error) { toast('Could not save: ' + error.message); return; }
    await run(Promise.resolve({ error: null }), r.id ? 'Saved' : 'Added to your recipes');
    onSaved(data as Recipe);
  }

  return (
    <Sheet onClose={onClose}>
      {r.channel && <span className="pill">▶ {r.channel}</span>}
      <label className="f" style={{ marginTop: 8 }}>Name<input value={r.name} onChange={(e) => set('name', e.target.value)} maxLength={120} /></label>
      {(r.questions?.length ?? 0) > 0 && (
        <div className="card" style={{ background: 'var(--papL)', border: 0 }}>
          <b>The video didn't say:</b>
          <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>{r.questions!.map((q) => <li key={q}>{q}</li>)}</ul>
          <div className="mute">Fill these in below.</div>
        </div>
      )}
      <div className="grid3">
        <label className="f">Serves<input type="number" inputMode="numeric" value={r.servings} onChange={(e) => set('servings', +e.target.value || 1)} /></label>
        <label className="f">Minutes<input type="number" inputMode="numeric" value={r.minutes ?? ''} onChange={(e) => set('minutes', e.target.value ? +e.target.value : null)} /></label>
        <label className="f">kcal / serving<input type="number" inputMode="numeric" value={r.kcal} onChange={(e) => set('kcal', +e.target.value || 0)} /></label>
      </div>
      <div className="grid3">
        <label className="f">Protein g<input type="number" inputMode="decimal" value={r.protein} onChange={(e) => set('protein', +e.target.value || 0)} /></label>
        <label className="f">Carbs g<input type="number" inputMode="decimal" value={r.carbs} onChange={(e) => set('carbs', +e.target.value || 0)} /></label>
        <label className="f">Fat g<input type="number" inputMode="decimal" value={r.fat} onChange={(e) => set('fat', +e.target.value || 0)} /></label>
      </div>
      <h3 style={{ margin: '6px 0 6px' }}>Ingredients {missing > 0 && <span className="pill">{missing} without amount</span>}</h3>
      {r.ingredients.map((ing, i) => (
        <div key={i}>
          <div className="ingrow">
            <input value={ing.name} onChange={(e) => setIng(i, { name: e.target.value })} aria-label="Ingredient" />
            <input type="number" inputMode="decimal" value={ing.qty ?? ''} placeholder="?" onChange={(e) => setIng(i, { qty: e.target.value === '' ? null : +e.target.value })} aria-label="Amount"
              style={ing.qty == null ? { borderColor: 'var(--pap)' } : undefined} />
            <select value={ing.unit} onChange={(e) => setIng(i, { unit: e.target.value as Unit })} aria-label="Unit">
              <option value="g">g</option><option value="ml">ml</option><option value="">pcs</option>
            </select>
            <button className="x" aria-label="Remove" onClick={() => set('ingredients', r.ingredients.filter((_, j) => j !== i))}>✕</button>
          </div>
          {ing.note && <div className="mute" style={{ margin: '-2px 0 6px' }}>Video says: "{ing.note}"</div>}
        </div>
      ))}
      <button className="btn sm ghost" onClick={() => set('ingredients', [...r.ingredients, { name: '', qty: null, unit: 'g' }])}>+ Ingredient</button>
      <h3 style={{ margin: '14px 0 6px' }}>Steps</h3>
      {r.steps.map((s, i) => (
        <div className="row" key={i} style={{ marginBottom: 6, alignItems: 'flex-start' }}>
          <span className="mute" style={{ width: 22, paddingTop: 10 }}>{i + 1}.</span>
          <textarea value={s.text} onChange={(e) => setStep(i, e.target.value)} style={{ minHeight: 60 }} aria-label={`Step ${i + 1}`} />
          <button className="x" aria-label="Remove step" onClick={() => set('steps', r.steps.filter((_, j) => j !== i))}>✕</button>
        </div>
      ))}
      <button className="btn sm ghost" onClick={() => set('steps', [...r.steps, { t: null, text: '' }])}>+ Step</button>
      <h3 style={{ margin: '14px 0 6px' }}>Contains</h3>
      <div className="chips" style={{ marginBottom: 14 }}>
        {ALLERGENS.map((a) => {
          const on = r.allergens.includes(a);
          return <button key={a} className={'btn sm ' + (on ? '' : 'ghost')} onClick={() => set('allergens', on ? r.allergens.filter((x) => x !== a) : [...r.allergens, a])}>{a}</button>;
        })}
      </div>
      <div className="row">
        <button className="btn grow" disabled={busy} onClick={save}>{busy ? 'Saving…' : r.id ? 'Save changes' : 'Save to my recipes'}</button>
        <button className="btn plain" onClick={onClose}>Cancel</button>
      </div>
      <p className="mute">Calories are worked out from the ingredients, so they're an estimate. Change them if the video gives its own.</p>
    </Sheet>
  );
}

function DetailSheet({ r, onClose, onEdit }: { r: Recipe; onClose: () => void; onEdit: () => void }) {
  const { d, people, allergies, run } = useApp();
  const [planning, setPlanning] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const bad = badAllergens(r, allergies);
  const vid = (t: number | null) => (r.video_url ? r.video_url + (t ? `&t=${t}s` : '') : null);
  const haveQty = (name: string, unit: Unit) => d.pantry.filter((p) => key(p.name) === key(name) && p.unit === unit).reduce((a, p) => a + +p.qty, 0);
  const mm = (t: number) => `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;

  if (planning) return <PlanItSheet r={r} onClose={() => setPlanning(false)} />;
  return (
    <Sheet onClose={onClose}>
      <div className="row sp">{r.channel ? <span className="pill">▶ {r.channel}</span> : <span />}{r.minutes ? <span className="mute">{r.minutes} min</span> : null}</div>
      <h2 style={{ fontSize: 24, margin: '8px 0 4px' }}>{r.name}</h2>
      <div className="mute">{r.kcal} kcal · {r.protein} g protein · {r.carbs} g carbs · {r.fat} g fat (per person)</div>
      {bad.length > 0 && <div className="card" style={{ background: 'var(--warnL)', border: 0, marginTop: 10, color: 'var(--warn)' }}><b>Warning:</b> contains {bad.join(', ').toLowerCase()}, on an allergy list in this house.</div>}
      <h3 style={{ margin: '14px 0 4px' }}>Ingredients for {people} <span className="mute" style={{ fontWeight: 400 }}>(video serves {r.servings})</span></h3>
      <ul className="list">
        {r.ingredients.map((ing, i) => {
          const q = scaled(ing, r, people);
          const has = q != null && haveQty(ing.name, ing.unit) >= q;
          return (
            <li key={i}>
              <span className="grow">{ing.name}{ing.note && q == null ? <span className="mute"> ({ing.note})</span> : null}</span>
              <span className="right">{fmtQty(q, ing.unit)}</span>
              {q != null && <span className={'pill' + (has ? ' g' : '')}>{has ? 'have' : 'buy'}</span>}
            </li>
          );
        })}
      </ul>
      {r.steps.length > 0 && <>
        <h3 style={{ margin: '14px 0 4px' }}>Method</h3>
        <ol style={{ paddingLeft: 20, margin: '0 0 14px' }}>
          {r.steps.map((s, i) => (
            <li key={i} style={{ marginBottom: 6 }}>{s.text} {s.t != null && vid(s.t) && <a href={vid(s.t)!} target="_blank" rel="noreferrer" className="mute">▶ {mm(s.t)}</a>}</li>
          ))}
        </ol>
      </>}
      {r.video_url && <p><a href={r.video_url} target="_blank" rel="noreferrer">{r.video_id ? 'Watch the video on YouTube' : 'Open the original recipe'}</a></p>}
      <div className="row" style={{ marginBottom: 8 }}>
        <button className="btn grow" onClick={() => setPlanning(true)}>Add to plan</button>
        <button className="btn ghost" onClick={onEdit}>Edit</button>
      </div>
      {confirm
        ? <div className="row"><button className="btn danger grow" onClick={async () => { if (await run(supabase.from('hf_recipes').delete().eq('id', r.id), 'Recipe deleted')) onClose(); }}>Yes, delete it (also from the plan)</button><button className="btn plain" onClick={() => setConfirm(false)}>Keep</button></div>
        : <button className="btn plain wide" onClick={() => setConfirm(true)}>Delete recipe</button>}
    </Sheet>
  );
}

function PlanItSheet({ r, onClose }: { r: Recipe; onClose: () => void }) {
  const { d, run } = useApp();
  const [mon, setMon] = useState(() => monday(today()));
  const toggle = async (day: string, slot: (typeof SLOTS)[number]) => {
    const cur = d.plan.find((p) => p.day === day && p.slot === slot);
    if (cur?.recipe_id === r.id) await run(supabase.from('hf_plan').delete().eq('id', cur.id));
    else await run(supabase.from('hf_plan').upsert({ day, slot, recipe_id: r.id, label: null, kcal: null }, { onConflict: 'day,slot' }));
  };
  return (
    <Sheet onClose={onClose}>
      <h2 style={{ fontSize: 22, marginBottom: 6 }}>Add {r.name} to…</h2>
      <div className="row sp" style={{ marginBottom: 8 }}>
        <button className="btn sm plain" onClick={() => setMon(addDays(mon, -7))}>‹ Week before</button>
        <b>{mon === monday(today()) ? 'This week' : dayLabel(mon)}</b>
        <button className="btn sm plain" onClick={() => setMon(addDays(mon, 7))}>Next week ›</button>
      </div>
      {weekDays(mon).map((day) => (
        <div className="row" key={day} style={{ marginBottom: 6 }}>
          <b style={{ width: 62, fontSize: 13 }}>{dayLabel(day)}</b>
          {SLOTS.map((s) => {
            const cur = d.plan.find((p) => p.day === day && p.slot === s);
            const mine = cur?.recipe_id === r.id;
            return <button key={s} className={'btn sm grow ' + (mine ? '' : cur ? 'plain' : 'ghost')} style={{ padding: '6px 2px', fontSize: 12 }} onClick={() => toggle(day, s)} title={cur && !mine ? 'Replaces what is planned' : ''}>{SLOT_NAME[s]}</button>;
          })}
        </div>
      ))}
      <p className="mute">Grey means something else is planned there; tapping replaces it.</p>
      <button className="btn wide" onClick={onClose}>Done</button>
    </Sheet>
  );
}
