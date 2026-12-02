/** Studi (sedi): consultazione per tutti, gestione per amministratori e segreteria */
const router = require('express').Router();
const { z } = require('zod');
const prisma = require('../lib/prisma');
const { ah, HttpError, notFound } = require('../lib/errors');
const { requireRole } = require('../middleware/auth');

const schema = z.object({
  name: z.string().trim().min(1, 'Nome obbligatorio').max(120),
  address: z.string().trim().max(250).default(''),
  phone: z.string().trim().max(40).nullable().optional(),
  email: z.string().trim().email('Email non valida').nullable().optional().or(z.literal('').transform(() => null)),
  notes: z.string().trim().max(500).nullable().optional(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).default('#0e7490'),
  active: z.boolean().default(true),
  doctorIds: z.array(z.number().int()).optional(),
});

const include = { doctors: { include: { doctor: { select: { id: true, title: true, firstName: true, lastName: true, color: true, active: true, archivedAt: true } } } } };
const out = (l) => ({ ...l, doctors: l.doctors.map((d) => d.doctor), doctorIds: l.doctors.map((d) => d.doctorId) });

router.get('/', ah(async (req, res) => {
  const list = await prisma.location.findMany({ include, orderBy: [{ isMain: 'desc' }, { name: 'asc' }] });
  res.json(list.map(out));
}));

const manage = requireRole('ADMIN', 'SEGRETERIA');
const clean = ({ doctorIds, ...d }) => ({ ...d, phone: d.phone || null, email: d.email || null, notes: d.notes || null });

router.post('/', manage, ah(async (req, res) => {
  const data = schema.parse(req.body);
  const loc = await prisma.location.create({
    data: { ...clean(data), doctors: data.doctorIds ? { create: data.doctorIds.map((doctorId) => ({ doctorId })) } : undefined },
    include,
  });
  res.status(201).json(out(loc));
}));

router.put('/:id', manage, ah(async (req, res) => {
  const id = Number(req.params.id);
  const data = schema.parse(req.body);
  const loc = await prisma.$transaction(async (tx) => {
    if (data.doctorIds) {
      await tx.doctorLocation.deleteMany({ where: { locationId: id, doctorId: { notIn: data.doctorIds } } });
      await tx.doctorLocation.createMany({ data: data.doctorIds.map((doctorId) => ({ doctorId, locationId: id })), skipDuplicates: true });
    }
    return tx.location.update({ where: { id }, data: clean(data), include });
  }).catch((e) => { if (e.code === 'P2025') throw notFound('Studio'); throw e; });
  res.json(out(loc));
}));

/** Sede principale: usata per le fasce senza studio indicato */
router.post('/:id/main', requireRole('ADMIN'), ah(async (req, res) => {
  const id = Number(req.params.id);
  await prisma.$transaction([
    prisma.location.updateMany({ data: { isMain: false } }),
    prisma.location.update({ where: { id }, data: { isMain: true, active: true } }),
  ]);
  res.json({ ok: true });
}));

/** Eliminazione solo se mai usato; altrimenti si disattiva (lo storico resta) */
router.delete('/:id', requireRole('ADMIN'), ah(async (req, res) => {
  const id = Number(req.params.id);
  const loc = await prisma.location.findUnique({ where: { id } });
  if (!loc) throw notFound('Studio');
  if (loc.isMain) throw new HttpError(409, 'La sede principale non si può eliminare: prima scegline un\'altra come principale');
  const used = await prisma.appointment.count({ where: { locationId: id } });
  if (used) {
    await prisma.location.update({ where: { id }, data: { active: false } });
    return res.json({ archived: true, appointments: used });
  }
  await prisma.location.delete({ where: { id } });
  res.status(204).end();
}));

module.exports = router;
