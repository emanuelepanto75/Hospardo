import { useState } from 'react';

/** Preferenza dell'utente ricordata in questo browser (es. "mostra medici non attivi") */
export function usePref(key, initial) {
  const k = `hospardo-pref-${key}`;
  const [value, setValue] = useState(() => {
    try { const v = localStorage.getItem(k); return v === null ? initial : JSON.parse(v); } catch { return initial; }
  });
  const set = (v) => {
    setValue(v);
    try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* preferenza non salvabile */ }
  };
  return [value, set];
}
