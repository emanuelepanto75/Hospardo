import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { DateTime } from '../lib/time';

/**
 * Ricerca veloce del paziente dall'agenda: scrivi nome, cognome, telefono o codice fiscale
 * e apri subito la sua scheda (Invio apre il primo risultato; frecce per scegliere).
 */
export default function PatientQuickSearch() {
  const nav = useNavigate();
  const [q, setQ] = useState('');
  const [res, setRes] = useState(null);
  const [hi, setHi] = useState(0);
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (q.trim().length < 2) { setRes(null); return undefined; }
    const t = setTimeout(() => api('/patients', { query: { q, limit: 8 } }).then((r) => { setRes(r); setHi(0); }).catch(() => setRes([])), 200);
    return () => clearTimeout(t);
  }, [q]);

  const go = (p) => { setQ(''); setRes(null); setOpen(false); ref.current?.blur(); nav(`/pazienti/${p.id}`); };
  function onKey(e) {
    if (!res?.length) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); setHi((h) => Math.min(h + 1, res.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setHi((h) => Math.max(h - 1, 0)); }
    else if (e.key === 'Enter') { e.preventDefault(); go(res[hi]); }
    else if (e.key === 'Escape') { setOpen(false); }
  }

  return (
    <div className="ac quick-search">
      <input ref={ref} type="search" value={q} placeholder="🔍 Cerca paziente…" aria-label="Cerca paziente e apri la scheda" autoComplete="off"
        onChange={(e) => { setQ(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)} onKeyDown={onKey} />
      {open && res && (
        <div className="ac-list">
          {res.length === 0 && <div className="muted small" style={{ padding: 8 }}>Nessun paziente per «{q}»</div>}
          {res.map((p, i) => (
            <button type="button" key={p.id} className={`ac-item ${i === hi ? 'hi' : ''}`} onMouseDown={(e) => e.preventDefault()} onMouseEnter={() => setHi(i)} onClick={() => go(p)}>
              <b>{p.lastName} {p.firstName}</b>
              <span className="muted small"> {[p.phone, p.birthDate && `nato/a il ${DateTime.fromISO(p.birthDate.slice(0, 10)).toFormat('dd/LL/yyyy')}`, p.fiscalCode].filter(Boolean).join(' · ')}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
