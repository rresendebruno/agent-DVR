const { Cam } = require('onvif');
const config = require('./config');

function call(cam, method, args) {
  return new Promise((resolve, reject) => {
    const cb = (err, result) => (err ? reject(err) : resolve(result));
    if (args === undefined) cam[method](cb);
    else cam[method](args, cb);
  });
}

function connect({ ip, port, username, password }) {
  return new Promise((resolve, reject) => {
    const cam = new Cam(
      {
        hostname: ip,
        port: port || 80,
        username,
        password,
        timeout: config.onvifTimeoutMs,
        // Alguns DVRs Intelbras/Hikvision devolvem o IP interno/errado nas
        // respostas (GetStreamUri etc). preserveAddress forca a lib a manter
        // o endereco que de fato usamos para conectar.
        preserveAddress: true,
      },
      (err) => (err ? reject(err) : resolve(cam))
    );
  });
}

// Garante que a URI RTSP devolvida pelo DVR aponta para o IP cadastrado
// (mesmo se a lib/preserveAddress nao cobrir esse campo especifico) e que
// vem com usuario/senha embutidos: a autenticacao RTSP e separada da
// autenticacao ONVIF (WS-Security), entao o GetStreamUri normalmente
// devolve a URI sem credenciais e o DVR recusa a conexao RTSP com 401.
function buildRtspUri(uri, { ip, username, password }) {
  try {
    const url = new URL(uri);
    url.hostname = ip;
    if (!url.username && username) url.username = encodeURIComponent(username);
    if (!url.password && password) url.password = encodeURIComponent(password);
    return url.toString();
  } catch {
    return uri;
  }
}

function resolution(profile) {
  const res = profile.videoEncoderConfiguration && profile.videoEncoderConfiguration.resolution;
  if (!res) return null;
  return { width: res.width, height: res.height };
}

function sourceTokenOf(profile) {
  const vsc = profile.videoSourceConfiguration;
  if (!vsc) return profile.$.token;
  return vsc.sourceToken || (vsc.$ && vsc.$.token) || profile.$.token;
}

// Descobre todos os canais/cameras de um DVR: agrupa os media profiles por
// canal (videoSourceConfiguration.sourceToken) e escolhe, por canal, o
// profile de menor resolucao (substream) para manter o painel leve.
async function discoverCameras({ ip, port, username, password }) {
  const cam = await connect({ ip, port, username, password });

  const [videoSources, profiles] = await Promise.all([
    call(cam, 'getVideoSources').catch(() => []),
    call(cam, 'getProfiles'),
  ]);

  const sourceOrder = (Array.isArray(videoSources) ? videoSources : [videoSources])
    .filter(Boolean)
    .map((vs) => vs.$ && vs.$.token);

  const groups = new Map();
  for (const profile of profiles) {
    const token = sourceTokenOf(profile);
    if (!groups.has(token)) groups.set(token, []);
    groups.get(token).push(profile);
  }

  const channelTokens = sourceOrder.length ? sourceOrder : [...groups.keys()];

  const cameras = [];
  let index = 0;
  for (const token of channelTokens) {
    const groupProfiles = groups.get(token);
    if (!groupProfiles || !groupProfiles.length) continue;
    index += 1;

    const chosen = groupProfiles.reduce((best, p) => {
      const r = resolution(p);
      const bestR = resolution(best);
      if (!bestR) return p;
      if (r && r.width * r.height < bestR.width * bestR.height) return p;
      return best;
    }, groupProfiles[0]);

    const stream = await call(cam, 'getStreamUri', {
      protocol: 'RTSP',
      profileToken: chosen.$.token,
    });

    cameras.push({
      label: `Canal ${index}`,
      videoSourceToken: token,
      profileToken: chosen.$.token,
      resolution: resolution(chosen),
      rtspUri: buildRtspUri(stream.uri, { ip, username, password }),
    });
  }

  return cameras;
}

async function checkOnline({ ip, port, username, password }) {
  try {
    const cam = await connect({ ip, port, username, password });
    await call(cam, 'getSystemDateAndTime');
    return true;
  } catch {
    return false;
  }
}

module.exports = { discoverCameras, checkOnline };
