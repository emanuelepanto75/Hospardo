import { useState } from 'react';
import { api, errorMessage } from '../lib/api';
import { useApi } from '../lib/useApi';
import { useAuth } from '../lib/auth';
import { doctorName, isAdmin } from '../lib/constants';
import Modal from '../components/Modal';

const empty = { name: '', address: '', phone: '', email: '', notes: '', color: '#0e7490', active: true, doctorIds: [] };

/**
 * Studi (sedi) in cui ricevono i medici. L'indirizzo dello studio compare nelle email, nei messaggi WhatsApp
 * e nelle pagine per i pazienti; in ogni fascia oraria del medico si sceglie lo studio.
 */
export default function Locations() {
  const { user } = useAuth();
  const { data: list, reload } = useApi('/locations');
  const { data: doctors } = useApi('/doctors');
  const [edit, setEdit] = useState(null);
  const [msg, setMsg] = useState(null);
  const manage = isAdmin(user) || user.role === 'SEGRETERIA';

  async function setMain(l) {
    if (!window.confirm(`Impostare "${l.name}" come sede principale? Verrà usata per le fasce orarie senza studio indicato.`)) return;
    try { await api(`/locations/${l.id}/main`, { method: 'POST' }); reload(); } catch (e) { setMsg(errorMessage(e)); }
  }
  async function remove(l) {
    if (!window.confirm(`Eliminare lo studio "${l.name}"? Se ha già appuntamenti verrà solo disattivato.`)) return;
    try { const r = await api(`/locations/${l.id}`, { method: 'DELETE' }); setMsg(r?.archived ? `"${l.name}" disattivato: ha ${r.appointments} appuntamenti nello storico.` : null); reload(); } catch (e) { setMsg(errorMessage(e)); }
  }

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Studi</h1>
          <p className="muted small" style={{ marginTop: -8 }}>Le sedi in cui ricevono i medici. Indirizzo, telefono e indicazioni dello studio compaiono nelle conferme, nei promemoria e nelle pagine per i pazienti.</p>
        </div>
        {manage && <button className="btn btn-primary" onClick={() => setEdit({ ...empty })}>+ Nuovo studio</button>}
      </div>
      {msg && <div className="alert">{msg}</div>}
      {!list ? <p className="muted">Caricamento…</p> : (
        <div className="location-list">
          {list.map((l) => (
            <div key={l.id} className={`card location-card ${l.active ? '' : 'inactive'}`} style={{ borderLeftColor: l.color }}>
              <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div>
                  <h2 style={{ margin: 0 }}>{l.name} {l.isMain && <span className="badge" style={{ background: '#0e7490' }}>sede principale</span>} {!l.active && <span className="badge badge-outline">non attivo</span>}</h2>
                  <div>{l.address || <span className="muted">indirizzo da inserire</span>}</div>
                  <div className="muted small">{[l.phone, l.email].filter(Boolean).join(' · ')}</div>
                  {l.notes && <div className="small">Come arrivare: {l.notes}</div>}
                </div>
                {manage && (
                  <div className="row-end">
                    <button className="btn btn-sm" onClick={() => setEdit({ ...l, phone: l.phone || '', email: l.email || '', notes: l.notes || '' })}>Modifica</button>
                    {isAdmin(user) && !l.isMain && l.active && <button className="btn btn-sm" onClick={() => setMain(l)}>Rendi principale</button>}
                    {isAdmin(user) && !l.isMain && <button className="btn btn-sm btn-danger" onClick={() => remove(l)}>Elimina</button>}
                  </div>
                )}
              </div>
              <div className="small" style={{ marginTop: 8 }}>
                <span className="muted">Medici ({l.doctors.length}): </span>
                {l.doctors.length ? l.doctors.filter((d) => d.active && !d.archivedAt).map(doctorName).join(', ') : <span className="muted">nessuno</span>}
              </div>
            </div>
          ))}
        </div>
      )}
      {edit && <LocationForm initial={edit} doctors={(doctors || []).filter((d) => d.active && !d.archivedAt)} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); reload(); }} />}
    </div>
  );
}

function LocationForm({ initial, doctors, onClose, onSaved }) {
  const [f, setF] = useState(initial);
  const [q, setQ] = useState('');
  const [err, setErr] = useState(null);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const toggle = (id) => setF({ ...f, doctorIds: f.doctorIds.includes(id) ? f.doctorIds.filter((x) => x !== id) : [...f.doctorIds, id] });
  const shown = doctors.filter((d) => !q || `${d.lastName} ${d.firstName} ${d.specialty || ''}`.toLowerCase().includes(q.toLowerCase()));

  async function save() {
    setErr(null);
    const body = { name: f.name, address: f.address, phone: f.phone || null, email: f.email || null, notes: f.notes || null, color: f.color, active: f.active, doctorIds: f.doctorIds };
    try {
      if (f.id) await api(`/locations/${f.id}`, { method: 'PUT', body });
      else await api('/locations', { method: 'POST', body });
      onSaved();
    } catch (e) { setErr(errorMessage(e)); }
  }

  return (
    <Modal title={f.id ? `Studio: ${initial.name}` : 'Nuovo studio'} onClose={onClose} wide
      footer={<><button className="btn btn-ghost" onClick={onClose}>Annulla</button><button className="btn btn-primary" onClick={save}>Salva</button></>}>
      <div className="form">
        <div className="grid2">
          <label>Nome *<input required autoFocus value={f.name} onChange={set('name')} placeholder="es. Studio di Messina centro" /></label>
          <label>Indirizzo completo<input value={f.address} onChange={set('address')} placeholder="via, numero civico, CAP, città" /></label>
          <label>Telefono<input value={f.phone} onChange={set('phone')} /></label>
          <label>Email<input type="email" value={f.email} onChange={set('email')} /></label>
          <label>Colore<input type="color" value={f.color} onChange={set('color')} /></label>
          {f.id && <label className="check" style={{ alignSelf: 'end' }}><input type="checkbox" checked={f.active} onChange={set('active')} /> Attivo</label>}
        </div>
        <label>Come arrivare (piano, citofono, parcheggio) – mostrato al paziente<textarea rows={2} value={f.notes} onChange={set('notes')} /></label>
        <div className="label">Medici che ricevono qui ({f.doctorIds.length})</div>
        <input placeholder="Filtra i medici…" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="check-grid">
          {shown.map((d) => (
            <label key={d.id} className="check"><input type="checkbox" checked={f.doctorIds.includes(d.id)} onChange={() => toggle(d.id)} /> {d.lastName} {d.firstName}{d.specialty ? <span className="muted small"> · {d.specialty}</span> : ''}</label>
          ))}
        </div>
        {err && <div className="alert">{err}</div>}
      </div>
    </Modal>
  );
}
