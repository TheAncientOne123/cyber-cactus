import { META_UPGRADES } from './config';

export interface Meta {
  certs: number;
  runs: number;
  best: number;
  upgrades: Record<string, number>;
}

const KEY = 'cybercactus.meta.v1';

export function loadMeta(): Meta {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const m = JSON.parse(raw) as Meta;
      return { certs: m.certs ?? 0, runs: m.runs ?? 0, best: m.best ?? 0, upgrades: m.upgrades ?? {} };
    }
  } catch { /* storage no disponible */ }
  return { certs: 0, runs: 0, best: 0, upgrades: {} };
}

export function saveMeta(m: Meta) {
  try { localStorage.setItem(KEY, JSON.stringify(m)); } catch { /* ignorar */ }
}

export function buyMeta(m: Meta, id: string): boolean {
  const u = META_UPGRADES.find(u => u.id === id);
  if (!u) return false;
  const lv = m.upgrades[id] ?? 0;
  if (lv >= u.costs.length || m.certs < u.costs[lv]) return false;
  m.certs -= u.costs[lv];
  m.upgrades[id] = lv + 1;
  saveMeta(m);
  return true;
}

export function certsFor(score: number) {
  return Math.max(1, Math.floor(score / 50));
}
