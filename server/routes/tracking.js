const express = require('express');
const crypto = require('crypto');
const db = require('../db');
const rastrekService = require('../rastrekService');
const trackingCache = require('../trackingCache');

const router = express.Router();

const DEFAULT_MARKER_COLOR = '#3388ff';
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

// Nome/cor customizados ficam so aqui, nunca sao mandados pra Rastrek — a
// API deles e usada somente pra leitura da posicao dos veiculos. A posicao
// em si vem do cache (trackingCache), atualizado em segundo plano placa por
// placa — nao consulta a Rastrek na hora, pra essa rota responder rapido.
router.get('/vehicles', (req, res) => {
  if (!rastrekService.isConfigured()) {
    return res.status(503).json({ error: 'Integracao com a Rastrek nao configurada (falta RASTREK_API_KEY).' });
  }

  const vehicles = trackingCache.getVehicles();
  const overrides = db.get('vehicleOverrides').value();
  const overrideById = new Map(overrides.map((o) => [o.id, o]));

  const merged = vehicles.map((v) => {
    const o = overrideById.get(v.id);
    return {
      ...v,
      descricaoOriginal: v.descricao,
      descricao: (o && o.name) || v.descricao,
      color: (o && o.color) || DEFAULT_MARKER_COLOR,
    };
  });

  res.json(merged);
});

// Define nome/cor customizados de exibicao pra um veiculo (so nesse
// sistema). name vazio ou color null volta pro padrao.
router.patch('/vehicles/:id', (req, res) => {
  const { id } = req.params;
  const { name, color } = req.body || {};

  const updates = {};
  if (name !== undefined) {
    if (typeof name !== 'string') return res.status(400).json({ error: 'name invalido' });
    updates.name = name.trim() || null;
  }
  if (color !== undefined) {
    if (color !== null && !HEX_COLOR_RE.test(color)) {
      return res.status(400).json({ error: 'color deve ser um hex tipo #3388ff' });
    }
    updates.color = color || null;
  }

  const existing = db.get('vehicleOverrides').find({ id }).value();
  if (existing) {
    db.get('vehicleOverrides').find({ id }).assign(updates).write();
  } else {
    db.get('vehicleOverrides')
      .push({ id, name: null, color: null, ...updates })
      .write();
  }

  const saved = db.get('vehicleOverrides').find({ id }).value();
  res.json({ id, name: saved.name || null, color: saved.color || DEFAULT_MARKER_COLOR });
});

// Lista TODAS as placas que a Rastrek conhece (nao so as monitoradas), pra
// popular a tela de configuracao de quais monitorar. Vem do roster que o
// trackingCache ja mantem atualizado, sem bater na Rastrek na hora.
router.get('/roster', (req, res) => {
  if (!rastrekService.isConfigured()) {
    return res.status(503).json({ error: 'Integracao com a Rastrek nao configurada (falta RASTREK_API_KEY).' });
  }

  const overrides = db.get('vehicleOverrides').value();
  const overrideById = new Map(overrides.map((o) => [o.id, o]));

  const roster = trackingCache.getFullRoster().map((r) => {
    const o = overrideById.get(r.id);
    return {
      id: r.id,
      placa: r.placa,
      descricao: (o && o.name) || r.descricao,
      monitored: !o || o.monitored !== false,
    };
  });

  res.json(roster);
});

// Define quais placas ficam ativas no rastreamento (o resto so fica de fora
// do ciclo de consulta e do mapa, mas continua cadastrado na Rastrek —
// isso e so uma preferencia de exibicao deste painel).
router.put('/monitored', (req, res) => {
  const { ids } = req.body || {};
  if (!Array.isArray(ids)) return res.status(400).json({ error: 'ids deve ser uma lista' });

  const monitoredIds = new Set(ids);
  const newlyMonitored = [];

  for (const { id } of trackingCache.getFullRoster()) {
    const monitored = monitoredIds.has(id);
    const existing = db.get('vehicleOverrides').find({ id }).value();
    const wasMonitored = !existing || existing.monitored !== false;
    if (monitored && !wasMonitored) newlyMonitored.push(id);

    if (existing) {
      db.get('vehicleOverrides').find({ id }).assign({ monitored }).write();
    } else if (!monitored) {
      // so precisa de um registro pra quem foi desmarcado; monitorado e o padrao implicito
      db.get('vehicleOverrides').push({ id, name: null, color: null, monitored: false }).write();
    }
  }

  trackingCache.pruneUnmonitored();
  res.status(204).end();

  // Placa recem-reativada busca a posicao na hora, em vez de esperar o
  // proximo ciclo de ate 5 minutos — dispara depois de responder, sem
  // segurar a requisicao do usuario esperando isso.
  if (newlyMonitored.length) {
    trackingCache.refreshNow(newlyMonitored).catch((err) => {
      console.error('[tracking] falha ao atualizar placas recem-monitoradas:', err.message);
    });
  }
});

// Pontos de referencia marcados a mao no mapa (sede, filial, cliente etc) —
// nao vem da Rastrek, sao so marcadores locais deste painel.
router.get('/points', (req, res) => {
  res.json(db.get('mapPoints').value());
});

router.post('/points', (req, res) => {
  const { name, lat, lng } = req.body || {};
  if (!name || !String(name).trim()) return res.status(400).json({ error: 'Nome e obrigatorio' });
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return res.status(400).json({ error: 'lat/lng invalidos' });
  }

  const point = { id: crypto.randomUUID(), name: String(name).trim(), lat, lng };
  db.get('mapPoints').push(point).write();
  res.status(201).json(point);
});

router.patch('/points/:id', (req, res) => {
  const point = db.get('mapPoints').find({ id: req.params.id }).value();
  if (!point) return res.status(404).json({ error: 'Ponto nao encontrado' });

  const { name, lat, lng } = req.body || {};
  const updates = {};
  if (name !== undefined) {
    if (!String(name).trim()) return res.status(400).json({ error: 'Nome nao pode ser vazio' });
    updates.name = String(name).trim();
  }
  if (lat !== undefined || lng !== undefined) {
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      return res.status(400).json({ error: 'lat/lng invalidos' });
    }
    updates.lat = lat;
    updates.lng = lng;
  }

  db.get('mapPoints').find({ id: point.id }).assign(updates).write();
  res.json(db.get('mapPoints').find({ id: point.id }).value());
});

router.delete('/points/:id', (req, res) => {
  const point = db.get('mapPoints').find({ id: req.params.id }).value();
  if (!point) return res.status(404).json({ error: 'Ponto nao encontrado' });

  db.get('mapPoints').remove({ id: point.id }).write();
  res.status(204).end();
});

module.exports = router;
