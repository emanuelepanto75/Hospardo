import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useApi } from '../lib/useApi';
import { hoursForDate, hasException } from '../lib/schedule';
import { useAuth } from '../lib/auth';
import { DateTime, hmToMin, minToHm } from '../lib/time';
import { STATUS, doctorName } from '../lib/constants';
import AppointmentModal from '../components/AppointmentModal';
import DoctorSelect from '../components/DoctorSelect';
import PatientQuickSearch from '../components/PatientQuickSearch';
import WhatsAppButton from '../components/WhatsAppButton';
import { api, download, errorMessage } from '../lib/api';

const PX_PER_MIN = 1.3;
const SNAP = 15;

function readPref(key, fallback) {
  try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; } catch { return fallback; }
}
function writePref(key, v) {
  try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* ignore */ }
}

/** Distribuisce gli appuntamenti sovrapposti su più corsie */
function layoutLanes(items) {
  const sorted = [...items].sort((a, b) => a.startMin - b.startMin || b.endMin - a.endMin);
  const out = [];
  let group = [];
  let groupEnd = -1;
  const flush = () => {
    const lanes = [];
    for (const it of group) {
      let lane = lanes.findIndex((end) => end <= it.startMin);
      if (lane === -1) { lane = lanes.length; lanes.push(0); }
      lanes[lane] = it.endMin;
      it.lane = lane;
    }
    group.forEach((it) => { it.lanes = lanes.length; out.push(it); });
    group = [];
  };
  for (const it of sorted) {
    if (it.startMin >= groupEnd && group.length) flush();
    group.push(it);
    groupEnd = Math.max(groupEnd, it.endMin);
  }
  if (group.length) flush();
  return out;
}

export default function Agenda() {
  const { user } = useAuth();
  const [view, setView] = useState(() => readPref('agenda.view', 'day'));
  const [date, setDate] = useState(() => DateTime.now().startOf('day'));
  // medici aggiunti a mano alla vista giorno (oltre a quelli con appuntamenti)
  const [extraIds, setExtraIds] = useState([]);
  const [weekDoctor, setWeekDoctor] = useState(() => readPref('agenda.weekDoctor', user.doctorId ?? null));
  const [showCancelled, setShowCancelled] = useState(false);
  const [modal, setModal] = useState(null);
  const [waNotice, setWaNotice] = useState(null);
  const [exporting, setExporting] = useState(false);
  const [now, setNow] = useState(DateTime.now());

  const { data: doctors } = useApi('/doctors');
  const { data: locations } = useApi('/locations');
  const { data: services } = useApi('/services');

  useEffect(() => { writePref('agenda.view', view); }, [view]);
  useEffect(() => { setExtraIds([]); }, [date.toISODate()]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (weekDoctor) writePref('agenda.weekDoctor', weekDoctor); }, [weekDoctor]);
  useEffect(() => { const t = setInterval(() => setNow(DateTime.now()), 60000); return () => clearInterval(t); }, []);

  // il medico vede solo la propria agenda
  const activeDoctors = useMemo(
    () => (doctors || []).filter((d) => d.active && (user.role !== 'MEDICO' || d.id === user.doctorId)),
    [doctors, user.role, user.doctorId],
  );

  const rangeStart = view === 'day' ? date : date.startOf('week');
  const rangeEnd = view === 'day' ? date.plus({ days: 1 }) : rangeStart.plus({ days: 7 });

  // medici con appuntamenti nel periodo visualizzato
  const { data: busy, reload: reloadBusy } = useApi('/appointments/busy-doctors', { from: rangeStart.toUTC().toISO(), to: rangeEnd.toUTC().toISO() });
  const busyCount = useMemo(() => Object.fromEntries((busy || []).map((b) => [b.doctorId, b.count])), [busy]);

  // vista giorno: solo i medici con appuntamenti (più quelli aggiunti a mano); il medico vede sempre la propria colonna
  const dayDoctors = useMemo(() => {
    if (user.role === 'MEDICO') return activeDoctors;
    return activeDoctors.filter((d) => busyCount[d.id] || extraIds.includes(d.id));
  }, [activeDoctors, busyCount, extraIds, user.role]);
  const otherDoctors = activeDoctors.filter((d) => !dayDoctors.includes(d));

  // vista settimana: un medico alla volta, proposti per primi quelli con appuntamenti
  const weekDoc = activeDoctors.find((d) => d.id === weekDoctor)
    || activeDoctors.find((d) => busyCount[d.id]) || activeDoctors[0];

  const query = useMemo(() => ({
    from: rangeStart.toUTC().toISO(),
    to: rangeEnd.toUTC().toISO(),
    doctorId: view === 'week' ? weekDoc?.id : undefined,
  }), [rangeStart.toMillis(), rangeEnd.toMillis(), view, weekDoc?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const { data: appointments, reload } = useApi(doctors ? '/appointments' : null, query);
  const { data: timeOff } = useApi('/doctors/time-off', { from: query.from, to: query.to });

  // Colonne della griglia
  const columns = useMemo(() => {
    if (!doctors) return [];
    if (view === 'day') return dayDoctors.map((d) => ({ key: `d${d.id}`, date, doctor: d, title: doctorName(d), sub: d.specialty }));
    if (!weekDoc) return [];
    const days = [];
    for (let i = 0; i < 7; i++) {
      const day = rangeStart.plus({ days: i });
      if (day.weekday === 7 && !hoursForDate(weekDoc, day).length) continue;
      days.push({ key: day.toISODate(), date: day, doctor: weekDoc, title: day.toFormat('ccc d'), sub: day.toFormat('LLLL') });
    }
    return days;
  }, [doctors, view, dayDoctors, weekDoc, date, rangeStart.toMillis()]); // eslint-disable-line react-hooks/exhaustive-deps

  // Fascia oraria visibile: dagli orari di lavoro, con margine
  const [minMin, maxMin] = useMemo(() => {
    let lo = 8 * 60;
    let hi = 19 * 60;
    for (const c of columns) {
      for (const h of hoursForDate(c.doctor, c.date)) {
        lo = Math.min(lo, hmToMin(h.startTime));
        hi = Math.max(hi, hmToMin(h.endTime));
      }
    }
    for (const a of appointments || []) {
      const s = DateTime.fromISO(a.start);
      const e = DateTime.fromISO(a.end);
      lo = Math.min(lo, s.hour * 60 + s.minute);
      hi = Math.max(hi, e.hasSame(s, 'day') ? e.hour * 60 + e.minute : 24 * 60);
    }
    return [Math.max(0, Math.floor(lo / 60) * 60 - 60), Math.min(24 * 60, Math.ceil(hi / 60) * 60 + 60)];
  }, [columns, appointments]);
  const height = (maxMin - minMin) * PX_PER_MIN;
  const y = (m) => (m - minMin) * PX_PER_MIN;

  const visibleAppts = (appointments || []).filter((a) => showCancelled || a.status !== 'ANNULLATO');

  function columnItems(col) {
    const dayStart = col.date.startOf('day');
    const dayEnd = dayStart.plus({ days: 1 });
    const items = visibleAppts
      .filter((a) => a.doctorId === col.doctor.id && DateTime.fromISO(a.start) < dayEnd && DateTime.fromISO(a.end) > dayStart)
      .map((a) => {
        const s = DateTime.fromISO(a.start);
        const e = DateTime.fromISO(a.end);
        return { a, startMin: Math.max(0, s.diff(dayStart, 'minutes').minutes), endMin: Math.min(24 * 60, e.diff(dayStart, 'minutes').minutes) };
      });
    return layoutLanes(items);
  }

  function columnOff(col) {
    const dayStart = col.date.startOf('day');
    const dayEnd = dayStart.plus({ days: 1 });
    return (timeOff || [])
      .filter((t) => t.doctorId === col.doctor.id && DateTime.fromISO(t.start) < dayEnd && DateTime.fromISO(t.end) > dayStart)
      .map((t) => ({
        ...t,
        startMin: Math.max(minMin, DateTime.fromISO(t.start).diff(dayStart, 'minutes').minutes),
        endMin: Math.min(maxMin, DateTime.fromISO(t.end).diff(dayStart, 'minutes').minutes),
      }));
  }

  function onColumnClick(e, col) {
    if (e.target !== e.currentTarget && !e.target.classList.contains('work-block')) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const m = Math.floor((e.clientY - rect.top) / PX_PER_MIN / SNAP) * SNAP + minMin;
    if (user.role === 'MEDICO' && user.doctorId !== col.doctor.id) return;
    setModal({ draft: { doctorId: col.doctor.id, start: col.date.startOf('day').plus({ minutes: m }).toISO() } });
  }

  const move = (dir) => setDate(date.plus(view === 'day' ? { days: dir } : { weeks: dir }));
  const byName = (a, b) => a.lastName.localeCompare(b.lastName) || (a.firstName || '').localeCompare(b.firstName || '');
  const printDoctor = view === 'week' ? weekDoc : dayDoctors.length === 1 ? dayDoctors[0] : null;

  if (!doctors || !services) return <div className="page"><p className="muted">Caricamento…</p></div>;
  if (activeDoctors.length === 0) {
    return <div className="page"><h1>Agenda</h1><div className="empty">Nessun medico attivo. Aggiungi un medico e i suoi orari dalla sezione <b>Medici e orari</b>.</div></div>;
  }

  const hours = [];
  for (let m = minMin; m < maxMin; m += 60) hours.push(m);
  const isToday = (d) => d.hasSame(now, 'day');
  const count = visibleAppts.filter((a) => a.status !== 'ANNULLATO').length;

  return (
    <div className="page page-agenda">
      {user.role === 'MEDICO' && <PatientCancellationsNotice />}
      {user.role === 'MEDICO' && user.dental && <DraftsNotice />}
      <div className="toolbar">
        <div className="toolbar-group">
          <button className="btn" onClick={() => setDate(DateTime.now().startOf('day'))}>Oggi</button>
          <button className="btn btn-icon" onClick={() => move(-1)} aria-label="Precedente">‹</button>
          <button className="btn btn-icon" onClick={() => move(1)} aria-label="Successivo">›</button>
          <input type="date" value={date.toISODate()} onChange={(e) => e.target.value && setDate(DateTime.fromISO(e.target.value))} />
          <h1 className="agenda-title">
            {view === 'day' ? date.toFormat('cccc d LLLL yyyy') : `${rangeStart.toFormat('d LLL')} – ${rangeEnd.minus({ days: 1 }).toFormat('d LLL yyyy')}`}
          </h1>
        </div>
        <div className="toolbar-group">
          <PatientQuickSearch />
          <span className="muted small">{count} appuntamenti</span>
          <label className="check small"><input type="checkbox" checked={showCancelled} onChange={(e) => setShowCancelled(e.target.checked)} /> annullati</label>
          <div className="segmented">
            <button className={view === 'day' ? 'on' : ''} onClick={() => setView('day')}>Giorno</button>
            <button className={view === 'week' ? 'on' : ''} onClick={() => setView('week')}>Settimana</button>
          </div>
          {user.role !== 'MEDICO' && (
            <button className="btn" disabled={exporting} title="Excel degli appuntamenti dei prossimi 6 giorni (domenica esclusa)"
              onClick={() => { setExporting(true); download('/reports/agenda.xlsx', 'agenda.xlsx').catch((e) => alert(errorMessage(e))).finally(() => setExporting(false)); }}>
              {exporting ? 'Preparazione…' : 'Excel 6 giorni'}
            </button>
          )}
          <Link className="btn" title="Stampa o PDF dell'agenda di un medico (giorno o settimana)"
            to={`/stampa?${new URLSearchParams({ ...(printDoctor ? { doctorId: String(printDoctor.id) } : {}), date: date.toISODate(), period: view })}`}>
            Stampa
          </Link>
          <button className="btn btn-primary" onClick={() => setModal({ draft: { doctorId: view === 'week' ? weekDoc?.id : dayDoctors[0]?.id, start: date.set({ hour: 9 }).toISO() } })}>+ Appuntamento</button>
        </div>
      </div>

      {waNotice && <WaNotice {...waNotice} onClose={() => setWaNotice(null)} />}

      {user.role !== 'MEDICO' && (
        <div className="doctor-filter">
          {view === 'day' ? (
            <>
              {dayDoctors.map((d) => (
                <span key={d.id} className="chip chip-on" style={{ '--c': d.color }}>
                  <span className="dot" /> {doctorName(d)}
                  {busyCount[d.id] ? <span className="muted small">{busyCount[d.id]}</span> : (
                    <button className="chip-x" aria-label={`Nascondi ${doctorName(d)}`} onClick={() => setExtraIds(extraIds.filter((x) => x !== d.id))}>×</button>
                  )}
                </span>
              ))}
              {otherDoctors.length > 0 && (
                <div className="doctor-add">
                  <DoctorSelect value="" placeholder="+ Mostra un altro medico (scrivi il nome)…" doctors={otherDoctors.slice().sort(byName)}
                    onChange={(id) => setExtraIds([...extraIds, Number(id)])} />
                </div>
              )}
            </>
          ) : (
            <select className="doctor-add" value={weekDoc?.id || ''} onChange={(e) => setWeekDoctor(Number(e.target.value))} aria-label="Medico">
              {activeDoctors.some((d) => busyCount[d.id]) && (
                <optgroup label="Con appuntamenti in questa settimana">
                  {activeDoctors.filter((d) => busyCount[d.id]).sort(byName).map((d) => (
                    <option key={d.id} value={d.id}>{d.lastName} {d.firstName} ({busyCount[d.id]})</option>
                  ))}
                </optgroup>
              )}
              <optgroup label="Senza appuntamenti">
                {activeDoctors.filter((d) => !busyCount[d.id]).sort(byName).map((d) => <option key={d.id} value={d.id}>{d.lastName} {d.firstName}</option>)}
              </optgroup>
            </select>
          )}
        </div>
      )}

      {columns.length === 0 ? (
        <div className="empty">
          Nessun appuntamento {view === 'day' ? `per ${date.toFormat('cccc d LLLL')}` : 'in questa settimana'}.
          {' '}Per inserirne uno usa <b>+ Appuntamento</b>{view === 'day' && otherDoctors.length > 0 && <>, oppure apri l'agenda di un medico da <b>Mostra un altro medico</b></>}.
        </div>
      ) : (
      <div className="calendar" style={{ '--cols': columns.length }}>
        <div className="cal-head">
          <div className="cal-gutter" />
          {columns.map((c) => (
            <div key={c.key} className={`cal-col-head ${view === 'week' ? 'is-day' : ''} ${view === 'week' && isToday(c.date) ? 'today' : ''}`} style={{ borderTopColor: c.doctor.color }}>
              <div className="cal-col-title">{c.title}</div>
              {c.sub && <div className="muted small">{c.sub}</div>}
            </div>
          ))}
        </div>
        <div className="cal-body">
          <div className="cal-gutter" style={{ height }}>
            {hours.map((m) => <div key={m} className="hour-label" style={{ top: y(m) }}>{minToHm(m)}</div>)}
          </div>
          {columns.map((c) => {
            const blocks = hoursForDate(c.doctor, c.date);
            const nowMin = now.hour * 60 + now.minute;
            return (
              <div key={c.key} className="cal-col" style={{ height }} onClick={(e) => onColumnClick(e, c)}>
                {hours.map((m) => <div key={m} className="hour-line" style={{ top: y(m) }} />)}
                {blocks.map((b) => (
                  <div key={`${b.id}-${b.startTime}`} className={`work-block ${hasException(c.doctor, c.date) ? 'work-exception' : ''}`} style={{ top: y(hmToMin(b.startTime)), height: (hmToMin(b.endTime) - hmToMin(b.startTime)) * PX_PER_MIN }} />
                ))}
                {columnOff(c).map((t) => (
                  <div key={t.id} className="off-block" style={{ top: y(t.startMin), height: (t.endMin - t.startMin) * PX_PER_MIN }} title={t.reason || 'Assenza'}>
                    <span>{t.reason || 'Assenza'}</span>
                  </div>
                ))}
                {columnItems(c).map(({ a, startMin, endMin, lane, lanes }) => {
                  const h = Math.max((endMin - startMin) * PX_PER_MIN, 18);
                  const st = STATUS[a.status];
                  return (
                    <button
                      key={a.id}
                      className={`appt ${a.status === 'ANNULLATO' ? 'appt-cancelled' : ''} ${h < 34 ? 'appt-compact' : ''}`}
                      style={{
                        top: y(startMin), height: h,
                        left: `calc(${(lane / lanes) * 100}% + 2px)`, width: `calc(${100 / lanes}% - 4px)`,
                        // colore dello studio dell'appuntamento (se manca, quello del medico)
                        '--doc': a.location?.color || a.doctor.color, '--st': st.color,
                      }}
                      onClick={(e) => { e.stopPropagation(); setModal({ appointment: a }); }}
                      title={`${DateTime.fromISO(a.start).toFormat('HH:mm')} ${a.patient.lastName} ${a.patient.firstName} – ${a.service?.name || ''} (${st.label})`}
                    >
                      <div className="appt-line">
                        <b>{DateTime.fromISO(a.start).toFormat('HH:mm')}</b> {a.patient.lastName} {a.patient.firstName}
                        {a.source === 'ONLINE' && <span className="appt-tag" title="Prenotato online">web</span>}
                      </div>
                      {h >= 34 && <div className="appt-sub">{a.service?.name || 'Appuntamento'} · {st.label}</div>}
                      {h >= 48 && a.location && (c.doctor.locations || []).length > 1 && <div className="appt-place">📍 {a.location.name}</div>}
                    </button>
                  );
                })}
                {isToday(c.date) && nowMin >= minMin && nowMin <= maxMin && <div className="now-line" style={{ top: y(nowMin) }} />}
              </div>
            );
          })}
        </div>
      </div>

      )}

      <div className="legend">
        {Object.values(STATUS).map((s) => <span key={s.label}><span className="dot" style={{ background: s.color }} /> {s.label}</span>)}
        <span><span className="swatch-off" /> Assenza</span>
        <span><span className="swatch-closed" /> Fuori orario</span>
        <span><span className="swatch-exception" /> Orario straordinario</span>
        {(locations || []).filter((l) => l.active).length > 1 && (locations || []).filter((l) => l.active).map((l) => (
          <span key={`loc${l.id}`}><span className="swatch-loc" style={{ background: l.color }} /> {l.name}</span>
        ))}
      </div>

      {modal && (
        <AppointmentModal
          {...modal}
          doctors={doctors}
          services={services}
          onClose={() => setModal(null)}
          onSaved={(saved, waKind) => {
            setModal(null);
            reload();
            reloadBusy();
            setWaNotice(waKind ? { appt: saved, kind: waKind } : null);
          }}
        />
      )}
    </div>
  );
}


const WA_NOTICE_TEXT = {
  CONFERMA: { done: 'prenotato', action: 'Invia conferma su WhatsApp' },
  SPOSTAMENTO: { done: 'spostato', action: 'Avvisa su WhatsApp' },
  ANNULLAMENTO: { done: 'annullato', action: "Avvisa dell'annullamento su WhatsApp" },
};

/** Avviso dopo il salvataggio, con il pulsante per mandare il messaggio WhatsApp al paziente */
function WaNotice({ appt, kind, onClose }) {
  const t = WA_NOTICE_TEXT[kind];
  const link = appt.whatsappLinks?.[kind];
  return (
    <div className="wa-notice" role="status">
      <span>
        Appuntamento di <b>{appt.patient.lastName} {appt.patient.firstName}</b> {t.done}
        {' '}({DateTime.fromISO(appt.start).toFormat("ccc d LLL 'ore' HH:mm")}).
      </span>
      <WhatsAppButton appointmentId={appt.id} link={link} kind={kind} label={t.action} optIn={appt.patient.whatsappOptIn} onLogged={onClose} />
      <button className="icon-btn" aria-label="Chiudi" onClick={onClose}>×</button>
    </div>
  );
}

/** Promemoria per il dentista: materiali dei trattamenti ancora da confermare */
function DraftsNotice() {
  const { data } = useApi('/stock/summary');
  if (!data?.drafts) return null;
  return (
    <div className="notice drafts-notice">
      Hai <b>{data.drafts}</b> materiali dei trattamenti da confermare per lo scarico dal magazzino.{' '}
      <Link to="/magazzino?tab=daconfermare">Controlla e conferma</Link>
    </div>
  );
}

/** Per il medico: pazienti che hanno annullato dal link nel messaggio (restano finché non preme "Visto") */
function PatientCancellationsNotice() {
  const { data, reload } = useApi('/appointments/patient-cancellations');
  if (!data?.length) return null;
  const seen = () => api('/appointments/patient-cancellations/seen', { method: 'POST', body: { ids: data.map((a) => a.id) } }).then(reload).catch(() => {});
  return (
    <div className="alert cancel-notice">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <b>{data.length === 1 ? 'Un paziente ha annullato' : `${data.length} pazienti hanno annullato`} l'appuntamento</b>
        <button className="btn btn-sm" onClick={seen}>Visto</button>
      </div>
      <ul className="plain small">
        {data.map((a) => (
          <li key={a.id}>
            <b>{DateTime.fromISO(a.start).toFormat("ccc d LLL 'alle' HH:mm")}</b> – {a.patient}{a.service ? ` · ${a.service}` : ''}{a.location ? ` · ${a.location}` : ''}
            {a.reason && <span className="muted"> · motivo: {a.reason}</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}
