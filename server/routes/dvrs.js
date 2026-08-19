const express = require('express');
const crypto = require('crypto');
const db = require('../db');
const onvifService = require('../onvifService');
const rtspService = require('../rtspService');
const mediamtx = require('../mediamtxManager');
const { nextScreenOrder } = require('../orderUtil');

const router = express.Router();

function pathNameFor(dvrId, index) {
  return `dvr_${dvrId}_ch${index}`;
}

function publicDvr(dvr) {
  const { password, urlTemplate, ...rest } = dvr;
  return rest;
}

router.get('/', (req, res) => {
  const sorted = db
    .get('dvrs')
    .value()
    .slice()
    .sort((a, b) => (a.order || 0) - (b.order || 0));
  res.json(sorted.map(publicDvr));
});

router.post('/', async (req, res) => {
  if ((req.body || {}).mode === 'rtsp') return addRtspDvr(req, res);
  return addOnvifDvr(req, res);
});

async function addRtspDvr(req, res) {
  const { name, ip, port, username, password, channelCount, startChannel } = req.body || {};
  let { urlTemplate } = req.body || {};

  const count = Number(channelCount);
  if (!count || count < 1 || count > 64) {
    return res.status(400).json({ error: 'Quantidade de canais invalida.' });
  }
  const start = startChannel ? Number(startChannel) : 1;

  if (urlTemplate) {
    if (!urlTemplate.includes('{ch}')) {
      return res.status(400).json({ error: 'A URL RTSP precisa conter {ch} no lugar do numero do canal.' });
    }
  } else {
    if (!ip) return res.status(400).json({ error: 'IP e obrigatorio' });
    const detection = await rtspService.detectUrlTemplate({
      ip,
      port: port ? Number(port) : 554,
      username,
      password,
      testChannel: start,
    });
    urlTemplate = detection.template;
    if (!urlTemplate) {
      return res.status(422).json({
        error:
          detection.error ||
          'Nao foi possivel detectar o padrao de video deste DVR automaticamente. Confira IP/usuario/senha, ou use "Avancado" para informar a URL RTSP manualmente.',
      });
    }
  }

  const dvrId = crypto.randomUUID();
  const dvr = {
    id: dvrId,
    name: name || 'DVR RTSP',
    mode: 'rtsp',
    urlTemplate,
    channelCount: count,
    startChannel: start,
    status: 'online',
    lastCheckedAt: new Date().toISOString(),
    order: nextScreenOrder(),
  };

  const cameras = [];
  for (const { ch, rtspUri } of rtspService.buildChannels(dvr)) {
    const camId = crypto.randomUUID();
    const mediamtxPath = pathNameFor(dvrId, ch - start + 1);
    try {
      await mediamtx.addPath(mediamtxPath, rtspUri);
    } catch (err) {
      console.error('[dvrs] falha ao registrar path no mediamtx:', err.message);
    }
    cameras.push({ id: camId, dvrId, label: `Canal ${ch}`, rtspUri, mediamtxPath });
  }

  db.get('dvrs').push(dvr).write();
  db.get('cameras').push(...cameras).write();

  res.status(201).json({ dvr: publicDvr(dvr), cameras });
}

async function addOnvifDvr(req, res) {
  const { name, ip, port, username, password } = req.body || {};
  if (!ip) return res.status(400).json({ error: 'IP e obrigatorio' });

  const dvrId = crypto.randomUUID();
  let discovered;
  try {
    discovered = await onvifService.discoverCameras({
      ip,
      port: port ? Number(port) : 80,
      username,
      password,
    });
  } catch (err) {
    return res.status(422).json({
      error:
        'Nao foi possivel conectar via ONVIF. Verifique IP, porta ONVIF, usuario e senha.',
      detail: err.message,
    });
  }

  if (!discovered.length) {
    return res.status(422).json({ error: 'Nenhum canal/camera encontrado neste DVR.' });
  }

  const dvr = {
    id: dvrId,
    name: name || ip,
    ip,
    port: port ? Number(port) : 80,
    username: username || '',
    password: password || '',
    status: 'online',
    lastCheckedAt: new Date().toISOString(),
    order: nextScreenOrder(),
  };

  const cameras = [];
  for (let i = 0; i < discovered.length; i += 1) {
    const cam = discovered[i];
    const camId = crypto.randomUUID();
    const mediamtxPath = pathNameFor(dvrId, i + 1);
    try {
      await mediamtx.addPath(mediamtxPath, cam.rtspUri);
    } catch (err) {
      console.error('[dvrs] falha ao registrar path no mediamtx:', err.message);
    }
    cameras.push({
      id: camId,
      dvrId,
      label: cam.label,
      videoSourceToken: cam.videoSourceToken,
      profileToken: cam.profileToken,
      resolution: cam.resolution,
      rtspUri: cam.rtspUri,
      mediamtxPath,
    });
  }

  db.get('dvrs').push(dvr).write();
  db.get('cameras').push(...cameras).write();

  res.status(201).json({ dvr: publicDvr(dvr), cameras });
}

router.patch('/:id', (req, res) => {
  const dvr = db.get('dvrs').find({ id: req.params.id }).value();
  if (!dvr) return res.status(404).json({ error: 'DVR nao encontrado' });

  const { name } = req.body || {};
  if (!name || !name.trim()) return res.status(400).json({ error: 'Nome nao pode ser vazio' });

  db.get('dvrs').find({ id: dvr.id }).assign({ name: name.trim() }).write();
  res.json(publicDvr(db.get('dvrs').find({ id: dvr.id }).value()));
});

router.post('/:id/rescan', async (req, res) => {
  const dvr = db.get('dvrs').find({ id: req.params.id }).value();
  if (!dvr) return res.status(404).json({ error: 'DVR nao encontrado' });

  let discovered;
  if (dvr.mode === 'rtsp') {
    discovered = rtspService.buildChannels(dvr).map(({ ch, rtspUri }) => ({ label: `Canal ${ch}`, rtspUri }));
  } else {
    try {
      discovered = await onvifService.discoverCameras(dvr);
    } catch (err) {
      return res.status(422).json({ error: 'Falha ao redescobrir canais.', detail: err.message });
    }
  }

  const oldCameras = db.get('cameras').filter({ dvrId: dvr.id }).value();
  for (const cam of oldCameras) {
    await mediamtx.deletePath(cam.mediamtxPath);
  }
  db.get('cameras').remove({ dvrId: dvr.id }).write();

  const cameras = [];
  for (let i = 0; i < discovered.length; i += 1) {
    const cam = discovered[i];
    const mediamtxPath = pathNameFor(dvr.id, i + 1);
    try {
      await mediamtx.addPath(mediamtxPath, cam.rtspUri);
    } catch (err) {
      console.error('[dvrs] falha ao registrar path no mediamtx:', err.message);
    }
    cameras.push({
      id: crypto.randomUUID(),
      dvrId: dvr.id,
      label: cam.label,
      videoSourceToken: cam.videoSourceToken,
      profileToken: cam.profileToken,
      resolution: cam.resolution,
      rtspUri: cam.rtspUri,
      mediamtxPath,
    });
  }
  db.get('cameras').push(...cameras).write();

  res.json({ dvr: publicDvr(dvr), cameras });
});

router.delete('/:id', async (req, res) => {
  const dvr = db.get('dvrs').find({ id: req.params.id }).value();
  if (!dvr) return res.status(404).json({ error: 'DVR nao encontrado' });

  const cameras = db.get('cameras').filter({ dvrId: dvr.id }).value();
  for (const cam of cameras) {
    await mediamtx.deletePath(cam.mediamtxPath);
  }

  db.get('cameras').remove({ dvrId: dvr.id }).write();
  db.get('dvrs').remove({ id: dvr.id }).write();

  res.status(204).end();
});

module.exports = router;
