import { createClient } from '@supabase/supabase-js';

export const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL as string,
  import.meta.env.VITE_SUPABASE_ANON_KEY as string,
  { auth: { persistSession: true, autoRefreshToken: true, storageKey: 'homefood-auth' } },
);

export type Unit = 'g' | 'ml' | '';
export type Slot = 'breakfast' | 'lunch' | 'supper' | 'snack';
export type Shop = 'Checkers' | 'Pick n Pay' | 'Woolies';
export const SHOPS: Shop[] = ['Checkers', 'Pick n Pay', 'Woolies'];
export const SLOTS: Slot[] = ['breakfast', 'lunch', 'supper', 'snack'];
export const SLOT_NAME: Record<Slot, string> = { breakfast: 'Breakfast', lunch: 'Lunch', supper: 'Supper', snack: 'Snack' };
export const ALLERGENS = ['Peanuts', 'Tree nuts', 'Dairy', 'Eggs', 'Gluten', 'Soy', 'Shellfish', 'Fish', 'Sesame'];
export const PLACES = ['Fridge', 'Freezer', 'Cupboard'] as const;
export type Place = (typeof PLACES)[number];

export interface Member { user_id: string; name: string }
export interface Profile {
  user_id: string; sex: 'male' | 'female'; age: number; height_cm: number; weight_kg: number;
  activity: number; goal: 'lose' | 'keep' | 'gain'; allergies: string[];
}
export interface Settings { id: number; people: number; budget: number; shop: Shop }
export interface Ingredient { name: string; qty: number | null; unit: Unit; note?: string | null }
export interface Step { t: number | null; text: string }
export interface Recipe {
  id: string; name: string; channel: string | null; video_url: string | null; video_id: string | null;
  minutes: number | null; servings: number; kcal: number; protein: number; carbs: number; fat: number;
  ingredients: Ingredient[]; steps: Step[]; allergens: string[]; notes: string | null; created_at: string;
}
export interface PlanItem { id: string; day: string; slot: Slot; recipe_id: string | null; label: string | null; kcal: number | null }
export interface LogItem {
  id: string; user_id: string; day: string; slot: string | null; recipe_id: string | null;
  label: string; kcal: number; protein: number; carbs: number; fat: number; created_at: string; photo_path: string | null;
}
export interface PantryItem { id: string; name: string; qty: number; unit: Unit; place: Place; expires: string | null }
export interface Price { id: string; item: string; shop: Shop; pack_qty: number; unit: Unit; price: number }
export interface ShopRow { id: string; week: string; item: string; manual: boolean; qty: number | null; unit: Unit | null; got: boolean }
