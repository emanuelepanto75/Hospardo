/**
 * Abbina un paziente esistente (per codice fiscale, altrimenti nome + cognome + email) o ne crea uno nuovo.
 * Dei pazienti esistenti completa solo i recapiti mancanti, senza sovrascrivere l'anagrafica.
 */
async function findOrCreatePatient(tx, data) {
  let patient = null;
  if (data.fiscalCode) patient = await tx.patient.findUnique({ where: { fiscalCode: data.fiscalCode } });
  // altrimenti nome + cognome + un recapito in comune (email o telefono: il paziente può averne indicato uno solo)
  if (!patient && (data.email || data.phone)) {
    patient = await tx.patient.findFirst({
      where: {
        firstName: { equals: data.firstName, mode: 'insensitive' },
        lastName: { equals: data.lastName, mode: 'insensitive' },
        OR: [
          ...(data.email ? [{ email: { equals: data.email, mode: 'insensitive' } }] : []),
          ...(data.phone ? [{ phone: data.phone }] : []),
        ],
      },
    });
  }
  if (!patient) {
    return tx.patient.create({
      data: {
        firstName: data.firstName,
        lastName: data.lastName,
        email: data.email || null,
        phone: data.phone || null,
        fiscalCode: data.fiscalCode ?? null,
        birthDate: data.birthDate ?? null,
        privacyConsent: true,
        whatsappOptIn: data.whatsappOptIn ?? true,
      },
    });
  }
  return tx.patient.update({
    where: { id: patient.id },
    data: {
      phone: patient.phone || data.phone || null,
      email: patient.email || data.email || null,
      privacyConsent: true,
      ...(data.whatsappOptIn !== undefined ? { whatsappOptIn: data.whatsappOptIn } : {}),
    },
  });
}

module.exports = { findOrCreatePatient };
