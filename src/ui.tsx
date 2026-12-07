import { useEffect, type ReactNode } from 'react';
import type { Recipe } from './lib/supabase';

export function Sheet({ children, onClose }: { children: ReactNode; onClose: () => void }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="sheet" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="in" role="dialog"><div className="grip" />{children}</div>
    </div>
  );
}

const COL = ['#0f4c5c', '#1b8a83', '#3a7ca5', '#5b6fb3', '#2a9a82', '#7a5c9e', '#c07a52'];
export const colorFor = (s: string) => COL[[...s].reduce((a, c) => a + c.charCodeAt(0), 0) % COL.length];
export const thumbUrl = (r: Recipe) => (r.video_id ? `https://i.ytimg.com/vi/${r.video_id}/mqdefault.jpg` : null);

export function Thumb({ r, small }: { r: Recipe | null; small?: boolean }) {
  if (!r) return <div className={'thumb' + (small ? ' s' : '')} style={{ background: 'var(--line)', color: 'var(--mute)' }}>+</div>;
  const u = thumbUrl(r);
  return (
    <div className={'thumb' + (small ? ' s' : '')} style={{ background: colorFor(r.name) }}>
      {u ? <img src={u} alt="" loading="lazy" /> : r.name[0]}
    </div>
  );
}

export const Check = () => <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12l5 5 9-10" /></svg>;

const P: Record<string, ReactNode> = {
  today: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  plan: <><rect x="3" y="5" width="18" height="16" rx="3" /><path d="M3 10h18M8 3v4M16 3v4" /></>,
  recipes: <><path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z" /><path d="M5 17a3 3 0 0 1 3-3h11" /></>,
  pantry: <><rect x="5" y="3" width="14" height="18" rx="2" /><path d="M5 10h14M9 6v2M9 13v3" /></>,
  shop: <><path d="M4 6h16l-2 10H6z" /><circle cx="9" cy="20" r="1.4" /><circle cx="16" cy="20" r="1.4" /><path d="M8 6l1-3h6l1 3" /></>,
  person: <><circle cx="12" cy="8" r="4" /><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" /></>,
};
export const Icon = ({ n, size = 24 }: { n: string; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{P[n]}</svg>
);
