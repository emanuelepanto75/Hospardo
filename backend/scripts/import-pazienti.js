/**
 * Importa pazienti da un file JSON (es. preparato dall'elenco di un vecchio gestionale).
 * Uso:  npm run import:pazienti -- percorso/pazienti.json [--prova]
 *   --prova  mostra cosa verrebbe fatto senza modificare nulla
 *
 * Formato: [ { "lastName", "firstName", "email"?, "phone"?, "fiscalCode"?, "lastVisit"? ("YYYY-MM-DDTHH:mm", ora locale) } ]
 *
 * Un paziente già presente in agenda viene riconosciuto per codice fiscale, oppure per nome e cognome
 * insieme a telefono o email: in quel caso si completano solo i dati mancanti (nulla viene sovrascritto).
 * Si può rilanciare senza creare doppioni. La data dell'ultimo appuntamento va nelle note del paziente.
 */
require('dotenv').config();
const fs = require('fs');
const { PrismaClient } = require('@prisma/client');

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith('--'));
const dryRun = args.includes('--prova');
const sourceArg = args.find((a) => a.startsWith('--origine='));
const SOURCE = sourceArg ? sourceArg.split('=')[1] : 'MioDottore';
if (!file) {
  console.error('Uso: npm run import:pazienti -- percorso/pazienti.json [--prova]');
  process.exit(1);
}

const prisma = new PrismaClient();
const key = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z]/g, '');
const phoneKey = (p) => String(p || '').replace(/\D/g, '').slice(-9);
const NOTE_TAG = `Ultimo appuntamento nel vecchio gestionale (${SOURCE})`;
const visitNote = (iso) => {
  const [d, t] = iso.split('T');
  const [y, m, g] = d.split('-');
  return `${NOTE_TAG}: ${g}/${m}/${y}${t ? ` alle ${t}` : ''}.`;
};

async function main() {
  const list = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!Array.isArray(list)) throw new Error('Il file deve contenere un elenco di pazienti');
  const existing = await prisma.patient.findMany({ select: { id: true, firstName: true, lastName: true, email: true, phone: true, fiscalCode: true, notes: true } });
  const byCf = new Map(existing.filter((p) => p.fiscalCode).map((p) => [p.fiscalCode, p]));
  const byName = new Map();
  for (const p of existing) {
    const k = key(p.lastName) + '|' + key(p.firstName);
    if (!byName.has(k)) byName.set(k, []);
    byName.get(k).push(p);
  }
  const usedCf = new Set(byCf.keys());
  const stats = { nuovi: 0, aggiornati: 0, giaPresenti: 0, saltati: 0 };

  for (const r of list) {
    if (!r.lastName || !r.firstName) { stats.saltati++; continue; }
    const email = r.email ? String(r.email).trim().toLowerCase() : null;
    const phone = r.phone ? String(r.phone).trim() : null;
    const cf = r.fiscalCode ? String(r.fiscalCode).trim().toUpperCase() : null;
    const k = key(r.lastName) + '|' + key(r.firstName);
    let match = cf && byCf.get(cf);
    if (!match) {
      const same = byName.get(k) || [];
      match = same.find((p) => (phone && phoneKey(p.phone) && phoneKey(p.phone) === phoneKey(phone))
        || (email && p.email && p.email.toLowerCase() === email))
        // senza recapiti si può riconoscere solo per nome e cognome
        || (!phone && !email ? same[0] : undefined);
    }
    const note = r.lastVisit ? visitNote(r.lastVisit) : null;

    if (match) {
      const data = {};
      if (!match.email && email) data.email = email;
      if (!match.phone && phone) data.phone = phone;
      if (!match.fiscalCode && cf && !usedCf.has(cf)) { data.fiscalCode = cf; usedCf.add(cf); }
      if (note && !(match.notes || '').includes(NOTE_TAG)) data.notes = [match.notes, note].filter(Boolean).join('\n');
      if (Object.keys(data).length) {
        stats.aggiornati++;
        if (!dryRun) await prisma.patient.update({ where: { id: match.id }, data });
        Object.assign(match, data);
      } else stats.giaPresenti++;
      continue;
    }

    const data = {
      lastName: r.lastName, firstName: r.firstName, email, phone,
      fiscalCode: cf && !usedCf.has(cf) ? cf : null,
      notes: note,
      privacyConsent: false, remindersOptIn: true, whatsappOptIn: true,
    };
    if (data.fiscalCode) usedCf.add(data.fiscalCode);
    stats.nuovi++;
    const created = dryRun ? { id: -stats.nuovi, ...data } : await prisma.patient.create({ data });
    if (!byName.has(k)) byName.set(k, []);
    byName.get(k).push(created);
    if (created.fiscalCode) byCf.set(created.fiscalCode, created);
  }

  console.log(`${dryRun ? '[PROVA – nessuna modifica] ' : ''}Pazienti nel file: ${list.length}`);
  console.log(`  nuovi:              ${stats.nuovi}`);
  console.log(`  già presenti, completati con i dati mancanti: ${stats.aggiornati}`);
  console.log(`  già presenti, nulla da aggiungere:           ${stats.giaPresenti}`);
  if (stats.saltati) console.log(`  saltati (senza nome o cognome): ${stats.saltati}`);
}

main()
  .catch((e) => { console.error('Errore:', e.message); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
