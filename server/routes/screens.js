const express = require('express');
const db = require('../db');
const config = require('../config');
const rastrekService = require('../rastrekService');

const router = express.Router();

const TRACKING_SCREEN_ID = 'tracking-rastrek';

function cameraView(cam, dvr, req) {
  return {
    id: cam.id,
    dvrId: cam.dvrId,
    dvrName: dvr ? dvr.name : '?',
    label: cam.label,
    hlsUrl: `http://${req.hostname}:${config.mediamtxHlsPort}/${cam.mediamtxPath}/index.m3u8`,
  };
}

// "Screen" = qualquer coisa navegavel com ‹ › no painel: um DVR (todas as
// cameras dele) ou um painel personalizado (cameras escolhidas a dedo, de
// DVRs diferentes). Os dois dividem o mesmo espaco de ordenacao (order).
router.get('/', (req, res) => {
  const dvrs = db.get('dvrs').value();
  const cameras = db.get('cameras').value();
  const panels = db.get('panels').value();
  const dvrById = new Map(dvrs.map((d) => [d.id, d]));
  const cameraById = new Map(cameras.map((c) => [c.id, c]));

  const screens = [];

  for (const dvr of dvrs) {
    const dvrCameras = cameras.filter((c) => c.dvrId === dvr.id).map((cam) => cameraView(cam, dvr, req));
    screens.push({
      id: dvr.id,
      type: 'dvr',
      name: dvr.name,
      status: dvr.status,
      order: dvr.order || 0,
      cameras: dvrCameras,
    });
  }

  for (const panel of panels) {
    // Cameras apagadas (DVR removido etc) somem silenciosamente do painel
    // personalizado, em vez de quebrar a exibicao.
    const panelCameras = panel.cameraIds
      .map((id) => cameraById.get(id))
      .filter(Boolean)
      .map((cam) => cameraView(cam, dvrById.get(cam.dvrId), req));
    screens.push({
      id: panel.id,
      type: 'panel',
      name: panel.name,
      status: null,
      order: panel.order || 0,
      cameras: panelCameras,
    });
  }

  // O mapa de rastreamento entra como mais uma screen, sem custo: so um
  // marcador aqui, os veiculos sao buscados na Rastrek so quando essa tela
  // de fato esta em exibicao (GET /api/tracking/vehicles), pra nao acoplar
  // a confiabilidade da API deles com a listagem local de cameras.
  if (rastrekService.isConfigured()) {
    const maxOrder = screens.length ? Math.max(...screens.map((s) => s.order)) : -1;
    screens.push({
      id: TRACKING_SCREEN_ID,
      type: 'tracking',
      name: 'Rastreamento',
      status: null,
      order: maxOrder + 1,
      cameras: [],
    });
  }

  screens.sort((a, b) => a.order - b.order);
  res.json(screens);
});

// Define a ordem de exibicao (DVRs e paineis misturados) no painel.
router.put('/order', (req, res) => {
  const { items } = req.body || {};
  if (!Array.isArray(items) || !items.length) {
    return res.status(400).json({ error: 'items deve ser uma lista de { type, id }' });
  }

  const dvrIds = new Set(db.get('dvrs').value().map((d) => d.id));
  const panelIds = new Set(db.get('panels').value().map((p) => p.id));

  for (const item of items) {
    if (!['dvr', 'panel', 'tracking'].includes(item.type)) {
      return res.status(400).json({ error: `Tipo invalido: ${item.type}` });
    }
    if (item.type === 'tracking') continue; // posicao fixa (sempre por ultimo), nada pra validar
    const known = item.type === 'dvr' ? dvrIds : panelIds;
    if (!known.has(item.id)) {
      return res.status(400).json({ error: `Id desconhecido: ${item.id}` });
    }
  }

  items.forEach((item, index) => {
    if (item.type === 'tracking') return; // sem coluna propria pra persistir ordem
    const collection = item.type === 'dvr' ? 'dvrs' : 'panels';
    db.get(collection).find({ id: item.id }).assign({ order: index }).write();
  });

  res.status(204).end();
});

module.exports = router;
