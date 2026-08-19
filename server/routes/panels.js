const express = require('express');
const crypto = require('crypto');
const db = require('../db');
const { nextScreenOrder } = require('../orderUtil');

const router = express.Router();

router.get('/', (req, res) => {
  res.json(db.get('panels').value());
});

router.post('/', (req, res) => {
  const { name, cameraIds } = req.body || {};
  if (!name || !name.trim()) return res.status(400).json({ error: 'Nome e obrigatorio' });

  const ids = Array.isArray(cameraIds) ? cameraIds : [];
  const knownIds = new Set(db.get('cameras').value().map((c) => c.id));
  const validIds = ids.filter((id) => knownIds.has(id));
  if (!validIds.length) return res.status(400).json({ error: 'Selecione ao menos uma camera' });

  const panel = {
    id: crypto.randomUUID(),
    name: name.trim(),
    cameraIds: validIds,
    order: nextScreenOrder(),
  };

  db.get('panels').push(panel).write();
  res.status(201).json(panel);
});

router.patch('/:id', (req, res) => {
  const panel = db.get('panels').find({ id: req.params.id }).value();
  if (!panel) return res.status(404).json({ error: 'Painel nao encontrado' });

  const { name, cameraIds } = req.body || {};
  const updates = {};

  if (name !== undefined) {
    if (!name.trim()) return res.status(400).json({ error: 'Nome nao pode ser vazio' });
    updates.name = name.trim();
  }

  if (cameraIds !== undefined) {
    if (!Array.isArray(cameraIds)) return res.status(400).json({ error: 'cameraIds deve ser uma lista' });
    const knownIds = new Set(db.get('cameras').value().map((c) => c.id));
    const validIds = cameraIds.filter((id) => knownIds.has(id));
    if (!validIds.length) return res.status(400).json({ error: 'Selecione ao menos uma camera' });
    updates.cameraIds = validIds;
  }

  db.get('panels').find({ id: panel.id }).assign(updates).write();
  res.json(db.get('panels').find({ id: panel.id }).value());
});

router.delete('/:id', (req, res) => {
  const panel = db.get('panels').find({ id: req.params.id }).value();
  if (!panel) return res.status(404).json({ error: 'Painel nao encontrado' });

  db.get('panels').remove({ id: panel.id }).write();
  res.status(204).end();
});

module.exports = router;
