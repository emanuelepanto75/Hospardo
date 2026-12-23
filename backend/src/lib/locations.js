/**
 * Studi (sedi): quale studio vale per un appuntamento e come mostrarlo ai pazienti.
 * Lo studio di un appuntamento è quello della fascia oraria del medico che contiene l'orario;
 * se l'orario è fuori fascia, il primo studio del medico, altrimenti la sede principale.
 */
const prisma = require('./prisma');
const config = require('./config');
const { DateTime, TZ, hmToMin } = require('./time');
const { hoursForDate, dateOnly } = require('./schedule');

/** Nome, indirizzo e telefono da mostrare: se lo studio non li ha, quelli generali dello studio medico */
function locationInfo(loc) {
  return {
    name: loc?.name && !(loc.isMain && loc.name === 'Sede principale') ? loc.name : config.clinic.name,
    address: loc?.address || config.clinic.address || '',
    phone: loc?.phone || config.clinic.phone || '',
    email: loc?.email || config.clinic.email || '',
    notes: loc?.notes || '',
  };
}

/** Riga "Nome – indirizzo" per i messaggi */
function locationLine(loc) {
  const i = locationInfo(loc);
  return [i.name !== config.clinic.name || !i.address ? i.name : null, i.address].filter(Boolean).join(' – ');
}

async function mainLocationId(tx = prisma) {
  const main = await tx.location.findFirst({ where: { isMain: true }, select: { id: true } })
    || await tx.location.findFirst({ where: { active: true }, orderBy: { id: 'asc' }, select: { id: true } });
  return main?.id ?? null;
}

/** Studio per un medico in un certo orario */
async function resolveLocationId(doctorId, start, tx = prisma) {
  const local = DateTime.fromJSDate(start).setZone(TZ);
  const iso = local.toISODate();
  const minutes = local.hour * 60 + local.minute;
  const [weekly, exceptions, links] = await Promise.all([
    tx.workingHours.findMany({ where: { doctorId, weekday: local.weekday } }),
    tx.scheduleException.findMany({ where: { doctorId, date: dateOnly(iso) } }),
    tx.doctorLocation.findMany({ where: { doctorId }, orderBy: { locationId: 'asc' } }),
  ]);
  const block = hoursForDate(weekly, exceptions, iso, local.weekday)
    .find((b) => minutes >= hmToMin(b.startTime) && minutes < hmToMin(b.endTime));
  if (block?.locationId) return block.locationId;
  if (links.length) {
    const main = await mainLocationId(tx);
    return links.find((l) => l.locationId === main)?.locationId ?? links[0].locationId;
  }
  return mainLocationId(tx);
}

module.exports = { locationInfo, locationLine, resolveLocationId, mainLocationId };
