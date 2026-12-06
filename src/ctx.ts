import { createContext, useContext } from 'react';
import type { Data } from './useData';
import type { Profile } from './lib/supabase';

export interface Ctx {
  d: Data; me: string; profile: Profile | undefined; people: number; allergies: string[];
  reload: () => Promise<void>; toast: (m: string) => void;
  run: (p: PromiseLike<{ error: { message: string } | null }>, ok?: string) => Promise<boolean>;
  go: (tab: Tab) => void;
}
export type Tab = 'today' | 'plan' | 'recipes' | 'pantry' | 'shop';
export const AppCtx = createContext<Ctx>(null as unknown as Ctx);
export const useApp = () => useContext(AppCtx);
