const express = require('express');
const db = require('../db');
const config = require('../config');

const router = express.Router();

router.get('/', (req, res) => {
  // Ordena por dvr.order pra que a sequencia de DVRs no painel (setas ‹ ›,
  // rotacao automatica) reflita a ordem definida em Configuracoes.
  const dvrs = db
    .get('dvrs')
    .value()
    .slice()
    .sort((a, b) => (a.order || 0) - (b.order || 0));
  const cameras = db.get('cameras').value();

  const result = [];
  for (const dvr of dvrs) {
    for (const cam of cameras.filter((c) => c.dvrId === dvr.id)) {
      result.push({
        id: cam.id,
        dvrId: cam.dvrId,
        dvrName: dvr.name,
        dvrStatus: dvr.status,
        label: cam.label,
        resolution: cam.resolution,
        hlsUrl: `http://${req.hostname}:${config.mediamtxHlsPort}/${cam.mediamtxPath}/index.m3u8`,
      });
    }
  }

  res.json(result);
});

router.patch('/:id', (req, res) => {
  const cam = db.get('cameras').find({ id: req.params.id }).value();
  if (!cam) return res.status(404).json({ error: 'Camera nao encontrada' });

  const { label } = req.body || {};
  if (!label || !label.trim()) return res.status(400).json({ error: 'Nome nao pode ser vazio' });

  db.get('cameras').find({ id: cam.id }).assign({ label: label.trim() }).write();
  res.json(db.get('cameras').find({ id: cam.id }).value());
});

module.exports = router;
