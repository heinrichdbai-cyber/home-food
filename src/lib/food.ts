import type { Ingredient, PantryItem, PlanItem, Price, Profile, Recipe, Shop, Unit } from './supabase';

// ---- dates (local, never UTC) ----
export const ymd = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const parse = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, 12); };
export const today = () => ymd(new Date());
export const addDays = (s: string, n: number) => { const d = parse(s); d.setDate(d.getDate() + n); return ymd(d); };
export const monday = (s: string) => { const d = parse(s); const wd = (d.getDay() + 6) % 7; d.setDate(d.getDate() - wd); return ymd(d); };
export const weekDays = (mon: string) => Array.from({ length: 7 }, (_, i) => addDays(mon, i));
export const dayLabel = (s: string) => parse(s).toLocaleDateString('en-ZA', { weekday: 'short', day: 'numeric' });
export const longDay = (s: string) => parse(s).toLocaleDateString('en-ZA', { weekday: 'long', day: 'numeric', month: 'short' });
export const daysUntil = (s: string) => Math.round((parse(s).getTime() - parse(today()).getTime()) / 86400000);

// ---- calories ----
// Mifflin-St Jeor, then activity factor, then goal (-500 lose, +300 gain).
export function target(p: Profile | undefined) {
  if (!p) return 2000;
  const bmr = 10 * p.weight_kg + 6.25 * p.height_cm - 5 * p.age + (p.sex === 'male' ? 5 : -161);
  return Math.round(bmr * p.activity + (p.goal === 'lose' ? -500 : p.goal === 'gain' ? 300 : 0));
}
export const macroGoals = (t: number) => ({ protein: Math.round((t * 0.3) / 4), carbs: Math.round((t * 0.45) / 4), fat: Math.round((t * 0.25) / 9) });

// ---- names & amounts ----
export const key = (name: string) => name.trim().toLowerCase().replace(/\s+/g, ' ').replace(/(es|s)$/, '');
export function fmtQty(q: number | null | undefined, u: Unit | null | undefined) {
  if (q == null) return '';
  const r = (n: number) => String(Math.round(n * 10) / 10);
  if (u === 'g') return q >= 1000 ? `${r(q / 1000)} kg` : `${Math.round(q)} g`;
  if (u === 'ml') return q >= 1000 ? `${r(q / 1000)} L` : `${Math.round(q)} ml`;
  return r(q);
}
export const rand = (n: number) => 'R' + Math.round(n).toLocaleString('en-ZA');
export const step = (u: Unit) => (u === '' ? 1 : 100);

export function badAllergens(r: Recipe, allergies: string[]) {
  return r.allergens.filter((a) => allergies.includes(a));
}

// ---- shopping list: week plan x people, minus pantry ----
export interface Need {
  key: string; name: string; unit: Unit; need: number; have: number; buy: number;
  prices: Partial<Record<Shop, { packs: number; cost: number; pack: number }>>;
}
export function scaled(ing: Ingredient, r: Recipe, people: number) {
  return ing.qty == null ? null : (ing.qty * people) / Math.max(1, r.servings);
}
export function shoppingNeeds(plan: PlanItem[], recipes: Recipe[], pantry: PantryItem[], prices: Price[], people: number): Need[] {
  const byId = new Map(recipes.map((r) => [r.id, r]));
  const tot = new Map<string, { name: string; unit: Unit; need: number }>();
  for (const p of plan) {
    const r = p.recipe_id ? byId.get(p.recipe_id) : undefined;
    if (!r) continue;
    for (const ing of r.ingredients) {
      const q = scaled(ing, r, people);
      if (q == null || q <= 0) continue;
      const k = key(ing.name) + '|' + ing.unit;
      const t = tot.get(k) ?? { name: ing.name, unit: ing.unit, need: 0 };
      t.need += q;
      tot.set(k, t);
    }
  }
  const out: Need[] = [];
  for (const [k, t] of tot) {
    const nk = k.split('|')[0];
    const have = pantry.filter((p) => key(p.name) === nk && p.unit === t.unit).reduce((a, p) => a + Number(p.qty), 0);
    const buy = Math.max(0, t.need - have);
    if (buy <= 0.0001) continue;
    const prs: Need['prices'] = {};
    for (const pr of prices.filter((x) => x.item === nk && x.unit === t.unit)) {
      const packs = Math.max(1, Math.ceil(buy / Number(pr.pack_qty) - 1e-9));
      prs[pr.shop] = { packs, cost: packs * Number(pr.price), pack: Number(pr.pack_qty) };
    }
    out.push({ key: nk, name: t.name, unit: t.unit, need: t.need, have, buy, prices: prs });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}
