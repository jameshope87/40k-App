/** Units typed in by hand, for playing without (or alongside) an army list. */
import type { UnitSheet, WeaponProfile } from '../roster/summary';

export interface QuickUnit {
  name: string;
  models: number;
  M?: string;
  T?: string;
  Sv?: string;
  W?: string;
  Ld?: string;
  OC?: string;
  InSv?: string;
  /** `count` is the number of models carrying the weapon (defaults to all). */
  weapons?: (Omit<WeaponProfile, 'count' | 'keywords'> & { count?: number; keywords?: string[] })[];
}

export function quickSheet(q: QuickUnit): UnitSheet {
  const name = q.name.trim() || 'Unit';
  const models = Math.max(1, Math.floor(q.models) || 1);
  return {
    name,
    points: 0,
    models,
    composition: [{ name, count: models }],
    stats: [{ name, M: q.M || '6"', T: q.T || '4', Sv: q.Sv || '3+', W: q.W || '1', Ld: q.Ld || '7+', OC: q.OC || '1', InSv: q.InSv || undefined, extra: {} }],
    weapons: (q.weapons ?? []).map((w) => ({ ...w, count: w.count ?? models, keywords: w.keywords ?? [] })),
    abilities: [],
    rules: [],
    otherProfiles: [],
    keywords: [],
    factionKeywords: [],
    upgrades: [],
  };
}
