import { useEffect, useRef, useState } from 'react';
import { useApp } from './ctx';
import { SLOTS, SLOT_NAME, supabase, type Slot } from './lib/supabase';
import { daysUntil, longDay, macroGoals, target, today } from './lib/food';
import { Check, Sheet, Thumb } from './ui';

export default function Today() {
  const { d, me, profile, people, run, go } = useApp();
  const day = today();
  const t = target(profile);
  const mine = d.log.filter((l) => l.user_id === me && l.day === day);
  const eaten = mine.reduce((a, l) => a + l.kcal, 0);
  const tot = { protein: 0, carbs: 0, fat: 0 };
  mine.forEach((l) => { tot.protein += +l.protein; tot.carbs += +l.carbs; tot.fat += +l.fat; });
  const g = macroGoals(t);
  const left = t - eaten;
  const L = 2 * Math.PI * 52;
  const [extra, setExtra] = useState(false);
  const soon = d.pantry.filter((p) => p.expires && daysUntil(p.expires) <= 3).sort((a, b) => a.expires!.localeCompare(b.expires!));

  async function toggle(slot: Slot) {
    const done = mine.find((l) => l.slot === slot);
    if (done) { await run(supabase.from('hf_log').delete().eq('id', done.id)); return; }
    const p = d.plan.find((x) => x.day === day && x.slot === slot);
    if (!p) return;
    const r = p.recipe_id ? d.recipes.find((x) => x.id === p.recipe_id) : undefined;
    await run(supabase.from('hf_log').insert({
      day, slot, recipe_id: r?.id ?? null, label: r?.name ?? p.label ?? 'Snack',
      kcal: r?.kcal ?? p.kcal ?? 0, protein: r?.protein ?? 0, carbs: r?.carbs ?? 0, fat: r?.fat ?? 0,
    }));
  }

  return (
    <>
      <div className="card">
        <div className="ring">
          <svg viewBox="0 0 130 130" width="130" height="130" aria-label={`${Math.abs(left)} kcal ${left < 0 ? 'over' : 'left'}`}>
            <defs><linearGradient id="rg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#0f3f57" /><stop offset=".55" stopColor="#156d74" /><stop offset="1" stopColor="#38a892" /></linearGradient></defs>
            <circle cx="65" cy="65" r="52" fill="none" stroke="var(--bg)" strokeWidth="14" />
            <circle cx="65" cy="65" r="52" fill="none" stroke={left < 0 ? 'var(--warn)' : 'url(#rg)'} strokeWidth="14" strokeLinecap="round"
              strokeDasharray={`${L * Math.min(1, eaten / t)} ${L}`} transform="rotate(-90 65 65)" />
            <text x="65" y="62" textAnchor="middle" fontFamily="Fraunces, Georgia, serif" fontWeight="600" fontSize="26" fill="currentColor">{Math.abs(left)}</text>
            <text x="65" y="82" textAnchor="middle" fontSize="12" fill="var(--mute)">{left < 0 ? 'kcal over' : 'kcal left'}</text>
          </svg>
          <div>
            <div className="mute">{longDay(day)} · target</div>
            <div className="num" style={{ fontSize: 30, fontWeight: 800 }}>{t.toLocaleString('en-ZA')} kcal</div>
            <div className="mute" style={{ marginBottom: 8 }}>Eaten {eaten}{profile ? '' : ' · set your profile (top right)'}</div>
            {(['protein', 'carbs', 'fat'] as const).map((k) => (
              <div key={k}>
                <div className="row sp mute" style={{ fontSize: 12 }}><span>{k[0].toUpperCase() + k.slice(1)}</span><span>{Math.round(tot[k])} / {g[k]} g</span></div>
                <div className="bar" style={{ marginBottom: 6 }}><i style={{ width: `${Math.min(100, (tot[k] / g[k]) * 100)}%` }} /></div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="card">
        <div className="row sp" style={{ marginBottom: 4 }}><h3>Today's meals</h3><span className="mute">Cooking for {people}</span></div>
        {SLOTS.map((slot) => {
          const p = d.plan.find((x) => x.day === day && x.slot === slot);
          const r = p?.recipe_id ? d.recipes.find((x) => x.id === p.recipe_id) ?? null : null;
          const done = mine.some((l) => l.slot === slot);
          if (!p) return (
            <div className="meal" key={slot}>
              <Thumb r={null} />
              <div className="grow"><div className="mute">{SLOT_NAME[slot]}</div>Nothing planned</div>
              <button className="btn sm ghost" onClick={() => go('plan')}>Plan</button>
            </div>
          );
          return (
            <div className="meal" key={slot}>
              {r ? <Thumb r={r} /> : <div className="thumb" style={{ background: 'var(--bas)' }}>S</div>}
              <div className="grow">
                <div className="mute">{SLOT_NAME[slot]}</div>
                <b>{r?.name ?? p.label}</b>
                <div className="mute">{r?.kcal ?? p.kcal ?? 0} kcal per person</div>
              </div>
              <button className={'chk' + (done ? ' on' : '')} aria-label={done ? 'Not eaten' : 'Ate it'} onClick={() => toggle(slot)}><Check /></button>
            </div>
          );
        })}
        {mine.filter((l) => l.slot === 'extra').map((l) => (
          <div className="meal" key={l.id}>
            {l.photo_path ? <PhotoThumb path={l.photo_path} /> : <div className="thumb" style={{ background: 'var(--line)', color: 'var(--mute)' }}>+</div>}
            <div className="grow"><div className="mute">Extra</div><b>{l.label}</b><div className="mute">{l.kcal} kcal</div></div>
            <button className="btn sm plain" onClick={async () => { if (await run(supabase.from('hf_log').delete().eq('id', l.id)) && l.photo_path) await supabase.storage.from('hf-photos').remove([l.photo_path]); }}>Remove</button>
          </div>
        ))}
        <button className="btn ghost wide" style={{ marginTop: 8 }} onClick={() => setExtra(true)}>+ Something extra I ate</button>
      </div>

      {soon.length > 0 && (
        <div className="card" style={{ borderColor: 'var(--pap)' }}>
          <h3 style={{ marginBottom: 6 }}>Use soon</h3>
          {soon.map((p) => {
            const n = daysUntil(p.expires!);
            return <div className="row sp" key={p.id} style={{ padding: '3px 0' }}><span>{p.name}</span><span className={'pill' + (n < 0 ? ' r' : '')}>{n < 0 ? 'past date' : n === 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${n} days`}</span></div>;
          })}
        </div>
      )}
      {extra && <ExtraSheet onClose={() => setExtra(false)} />}
    </>
  );
}

function PhotoThumb({ path }: { path: string }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let on = true;
    supabase.storage.from('hf-photos').createSignedUrl(path, 3600).then(({ data }) => { if (on) setSrc(data?.signedUrl ?? null); });
    return () => { on = false; };
  }, [path]);
  return <div className="thumb" style={{ background: src ? `center/cover url("${src}")` : 'var(--line)' }} />;
}

// Shrink a camera photo to ~1024 px JPEG so uploads are small and Gemini stays fast.
async function shrink(file: File): Promise<Blob> {
  const img = await createImageBitmap(file);
  const k = Math.min(1, 1024 / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
  return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('Could not read the photo'))), 'image/jpeg', 0.85));
}
const toB64 = (b: Blob) => new Promise<string>((ok) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.readAsDataURL(b); });

function ExtraSheet({ onClose }: { onClose: () => void }) {
  const { run, me } = useApp();
  const [label, setLabel] = useState('');
  const [kcal, setKcal] = useState('');
  const [mac, setMac] = useState({ protein: 0, carbs: 0, fat: 0 });
  const [photo, setPhoto] = useState<Blob | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const pick = useRef<HTMLInputElement>(null);
  const quick: [string, number][] = [['Apple', 95], ['Banana', 105], ['Coffee with milk', 40], ['Slice of bread', 80], ['Handful of nuts', 170], ['Chocolate bar', 230]];
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  async function onPhoto(f: File | undefined) {
    if (!f) return;
    setErr(''); setBusy('Looking at your photo…');
    try {
      const b = await shrink(f);
      setPhoto(b); setPreview(URL.createObjectURL(b));
      const { data, error } = await supabase.functions.invoke('hf-recipe', { body: { image: await toB64(b), mime: 'image/jpeg' } });
      let body = data;
      if (error) { try { body = await (error as { context?: Response }).context?.json(); } catch { body = null; } }
      if (body?.food) {
        const r = body.food;
        if (r.label) setLabel(r.label);
        if (r.kcal != null) setKcal(String(Math.round(r.kcal)));
        setMac({ protein: Math.round(r.protein || 0), carbs: Math.round(r.carbs || 0), fat: Math.round(r.fat || 0) });
      } else setErr(body?.error ?? "Couldn't guess the calories. Type them in yourself.");
    } catch (e) { setErr((e as Error).message); }
    finally { setBusy(''); }
  }

  const add = async (l: string, k: number, m = { protein: 0, carbs: 0, fat: 0 }, withPhoto = false) => {
    let photo_path: string | null = null;
    if (withPhoto && photo) {
      setBusy('Saving…');
      photo_path = `${me}/${crypto.randomUUID()}.jpg`;
      const { error } = await supabase.storage.from('hf-photos').upload(photo_path, photo, { contentType: 'image/jpeg' });
      if (error) { setBusy(''); setErr(error.message); return; }
    }
    const ok = await run(supabase.from('hf_log').insert({ day: today(), slot: 'extra', label: l, kcal: k, ...m, photo_path }), 'Added');
    setBusy('');
    if (ok) onClose();
    else if (photo_path) await supabase.storage.from('hf-photos').remove([photo_path]);
  };
  return (
    <Sheet onClose={onClose}>
      <h2 style={{ fontSize: 22, marginBottom: 10 }}>Something extra</h2>
      <div className="chips" style={{ marginBottom: 12 }}>
        {quick.map(([l, k]) => <button key={l} className="btn sm ghost" onClick={() => add(l, k)}>{l} · {k}</button>)}
      </div>
      <input ref={pick} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { onPhoto(e.target.files?.[0]); e.target.value = ''; }} />
      {preview ? (
        <div className="row" style={{ gap: 10, marginBottom: 10 }}>
          <img src={preview} alt="Your food" style={{ width: 84, height: 84, objectFit: 'cover', borderRadius: 12 }} />
          <div className="grow mute">{busy || 'Check the guess below and fix it if needed.'}<br />
            <button className="btn sm plain" onClick={() => pick.current?.click()}>Another photo</button>
            <button className="btn sm plain" onClick={() => { setPhoto(null); setPreview(null); }}>No photo</button>
          </div>
        </div>
      ) : (
        <button className="btn ghost wide" style={{ marginBottom: 10 }} onClick={() => pick.current?.click()}>📷 Take or pick a photo</button>
      )}
      <div className="grid2">
        <label className="f">What<input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="e.g. Rusk" maxLength={120} /></label>
        <label className="f">Calories<input type="number" inputMode="numeric" value={kcal} onChange={(e) => setKcal(e.target.value)} placeholder="kcal" /></label>
      </div>
      {photo && <p className="mute" style={{ marginTop: 0 }}>Calories from a photo are a rough guess.</p>}
      {err && <p className="err">{err}</p>}
      <button className="btn wide" disabled={!!busy || !label.trim() || !(+kcal >= 0) || kcal === ''} onClick={() => add(label.trim(), Math.round(+kcal), mac, true)}>{busy === 'Saving…' ? busy : 'Add'}</button>
    </Sheet>
  );
}
