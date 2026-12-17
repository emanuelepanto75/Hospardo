/**
 * Calendario (.ics, RFC 5545): funzioni comuni e l'evento che il paziente aggiunge al proprio calendario
 * (telefono, Google, Outlook, Apple) dal link nei messaggi o dall'allegato dell'email di conferma.
 */
const config = require('./config');
const { locationInfo, locationLine } = require('./locations');

const icsEscape = (s) => String(s ?? '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const icsDate = (d) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

/** Righe ICS lunghe al massimo 75 byte (RFC 5545) */
function fold(line) {
  const out = [];
  let cur = '';
  for (const ch of line) {
    if (Buffer.byteLength(cur + ch) > (out.length ? 74 : 75)) { out.push(cur); cur = ''; }
    cur += ch;
  }
  out.push(cur);
  return out.join('\r\n ');
}

const host = () => { try { return new URL(config.publicUrl).hostname; } catch { return 'hospardo'; } };
/** cresce a ogni modifica, così i calendari aggiornano l'evento aggiunto in precedenza */
const sequenceOf = (updatedAt) => Math.max(0, Math.floor(((updatedAt || new Date()).getTime() - Date.UTC(2025, 0, 1)) / 60000));

const doctorName = (d) => [d.title, d.firstName, d.lastName].filter(Boolean).join(' ');
const manageUrl = (appt) => `${config.publicUrl}/appuntamento/${appt.manageToken}`;
/** link diretto al file .ics (pubblico, protetto dal codice dell'appuntamento come la pagina di gestione) */
const calendarUrl = (appt) => `${config.publicUrl}/api/public/appointment/${appt.manageToken}/calendario.ics`;

/** Titolo e descrizione dell'evento: niente nome del paziente (i calendari possono essere condivisi) */
function eventText(appt) {
  const place = locationInfo(appt.location);
  const service = appt.service ? appt.service.name : 'Visita';
  const phone = place.phone;
  return {
    title: `${service} – ${place.name || config.clinic.name}`,
    location: locationLine(appt.location) || place.address || '',
    description: [
      `${service} con ${doctorName(appt.doctor)}`,
      phone ? `Per informazioni: ${phone}` : null,
      `Per visualizzare, spostare o annullare: ${manageUrl(appt)}`,
    ].filter(Boolean).join('\n'),
  };
}

/** File .ics con l'appuntamento e un promemoria il giorno prima. Se annullato, l'evento risulta annullato. */
function buildPatientIcs(appt) {
  const t = eventText(appt);
  const cancelled = appt.status === 'ANNULLATO' || appt.status === 'NON_PRESENTATO';
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Hospardo//Appuntamento paziente//IT', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:hospardo-paziente-${appt.id}@${host()}`,
    `DTSTAMP:${icsDate(new Date())}`,
    `SEQUENCE:${sequenceOf(appt.updatedAt)}`,
    `DTSTART:${icsDate(appt.start)}`,
    `DTEND:${icsDate(appt.end)}`,
    `SUMMARY:${icsEscape(t.title)}`,
    `DESCRIPTION:${icsEscape(t.description)}`,
    t.location ? `LOCATION:${icsEscape(t.location)}` : null,
    `URL:${manageUrl(appt)}`,
    `STATUS:${cancelled ? 'CANCELLED' : 'CONFIRMED'}`,
    'TRANSP:OPAQUE',
  ];
  if (!cancelled) {
    lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsEscape(`Domani: ${t.title}`)}`, 'TRIGGER:-P1D', 'END:VALARM');
  }
  lines.push('END:VEVENT', 'END:VCALENDAR');
  return lines.filter(Boolean).map(fold).join('\r\n') + '\r\n';
}

/** Link che apre Google Calendar con l'appuntamento già compilato */
function googleCalendarUrl(appt) {
  const t = eventText(appt);
  const q = new URLSearchParams({
    action: 'TEMPLATE',
    text: t.title,
    dates: `${icsDate(appt.start)}/${icsDate(appt.end)}`,
    details: t.description,
    location: t.location,
    ctz: config.timezone,
  });
  return `https://calendar.google.com/calendar/render?${q}`;
}

module.exports = { icsEscape, icsDate, fold, buildPatientIcs, googleCalendarUrl, calendarUrl, manageUrl };
