import { useState } from 'react';
import { usePref } from '../lib/usePref';
import { Link, useNavigate } from 'react-router-dom';
import { useApi } from '../lib/useApi';
import { useAuth } from '../lib/auth';
import { WEEKDAYS } from '../lib/time';
import { doctorName, isAdmin } from '../lib/constants';

export default function Doctors() {
  const { user } = useAuth();
  const { data: doctors } = useApi('/doctors');
  const nav = useNavigate();
  const [showArchived, setShowArchived] = useState(false);
  const [showInactive, setShowInactive] = usePref('medici-non-attivi', false);
  const archivedCount = (doctors || []).filter((d) => d.archivedAt).length;
  const inactiveCount = (doctors || []).filter((d) => !d.archivedAt && !d.active).length;
  const list = (doctors || []).filter((d) => (d.archivedAt ? showArchived : d.active || showInactive));
  return (
    <div className="page">
      <div className="page-head">
        <h1>Medici e orari</h1>
        <div className="row">
          {inactiveCount > 0 && <label className="check small"><input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} /> mostra non attivi ({inactiveCount})</label>}
          {archivedCount > 0 && <label className="check small"><input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} /> mostra archiviati ({archivedCount})</label>}
          {isAdmin(user) && <button className="btn btn-primary" onClick={() => nav('/medici/nuovo')}>+ Nuovo medico</button>}
        </div>
      </div>
      {!doctors ? <p className="muted">Caricamento…</p> : list.length === 0 ? <div className="empty">{doctors.length ? 'Nessun medico attivo: spunta «mostra non attivi» per vedere gli altri.' : 'Nessun medico inserito.'}</div> : (
        <div className="doctor-cards">
          {list.map((d) => (
            <Link key={d.id} to={`/medici/${d.id}`} className={`card doctor-card ${d.active ? '' : 'inactive'}`} style={{ borderLeftColor: d.color }}>
              <div className="doctor-card-head">
                <b>{doctorName(d)}</b>
                {d.archivedAt ? <span className="badge badge-outline">archiviato</span> : !d.active && <span className="badge badge-outline">non attivo</span>}
                {d.active && d.bookableOnline && <span className="badge badge-outline">online</span>}
              </div>
              <div className="muted small">{d.specialty}{d.services.length > 0 && ` · ${d.services.length} prestazioni`}</div>
              <ul className="hours-summary">
                {WEEKDAYS.map((name, i) => {
                  const h = d.workingHours.filter((x) => x.weekday === i + 1);
                  if (!h.length) return null;
                  return <li key={i}><span>{name.slice(0, 3)}</span> {h.map((x) => `${x.startTime}–${x.endTime}`).join(', ')}</li>;
                })}
                {d.workingHours.length === 0 && <li className="muted">Orari non impostati</li>}
              </ul>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
