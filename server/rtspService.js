const net = require('net');
const crypto = require('crypto');
const config = require('./config');
const mediamtx = require('./mediamtxManager');

// Padroes de URL RTSP dos fabricantes mais comuns em DVR antigo sem ONVIF.
// {ch} e substituido pelo numero do canal na hora de registrar cada camera.
// Hikvision testa o substream (...02) antes do stream principal (...01):
// alem de mais leve, muitos modelos gravam o stream principal em H.265, que
// a maioria dos navegadores nao decodifica.
const CANDIDATE_TEMPLATES = [
  ({ ip, port, cred }) => `rtsp://${cred}${ip}:${port}/cam/realmonitor?channel={ch}&subtype=1`,
  ({ ip, port, cred }) => `rtsp://${cred}${ip}:${port}/Streaming/Channels/{ch}02`,
  ({ ip, port, cred }) => `rtsp://${cred}${ip}:${port}/Streaming/Channels/{ch}01`,
];

// Codecs de video que o hls.js/navegador tocam de forma confiavel. H.265,
// MJPEG etc ficam de fora: o MediaMTX ate remuxa pra HLS sem reclamar, mas o
// navegador nao decodifica, e o tile fica preto pra sempre sem erro claro.
const COMPATIBLE_VIDEO_CODECS = ['H264'];

function credentialsPart(username, password) {
  if (!username && !password) return '';
  return `${encodeURIComponent(username || '')}:${encodeURIComponent(password || '')}@`;
}

// Registra a URI num path temporario do MediaMTX e espera o HLS ficar
// disponivel (isso forca o pull RTSP de verdade, sourceOnDemand nao pula
// direto pra "ready" so por ter sido cadastrado). Devolve tambem o codec de
// video detectado, pra quem chama decidir se o navegador consegue tocar.
async function probeRtspUri(rtspUri) {
  const testName = `probe_${crypto.randomUUID().slice(0, 8)}`;
  try {
    await mediamtx.addPath(testName, rtspUri);
  } catch {
    return { ok: false, videoCodec: null };
  }

  const hlsUrl = `http://127.0.0.1:${config.mediamtxHlsPort}/${testName}/index.m3u8`;
  const deadline = Date.now() + 8000;
  let ok = false;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(hlsUrl);
      if (res.ok) {
        ok = true;
        break;
      }
    } catch {
      // ainda conectando no DVR, tenta de novo
    }
    await new Promise((r) => setTimeout(r, 700));
  }

  let videoCodec = null;
  if (ok) {
    const status = await mediamtx.getPathStatus(testName);
    const tracks = (status && status.tracks) || [];
    videoCodec = tracks.find((t) => !['G711', 'G726', 'MPEG4-audio', 'Opus', 'Generic'].includes(t)) || null;
  }

  await mediamtx.deletePath(testName).catch(() => {});
  return { ok, videoCodec };
}

// Tenta os padroes conhecidos, um de cada vez, contra o canal informado.
// So aceita um candidato se o video vier num codec que o navegador toca; se
// algum candidato conectar mas so tiver codec incompativel (H.265 etc),
// continua tentando os outros e, no fim, avisa especificamente sobre isso
// em vez do erro generico de "nao detectou nada".
async function detectUrlTemplate({ ip, port, username, password, testChannel }) {
  const cred = credentialsPart(username, password);
  const p = port || 554;
  let incompatibleCodec = null;

  for (const build of CANDIDATE_TEMPLATES) {
    const template = build({ ip, port: p, cred });
    const testUri = template.split('{ch}').join(String(testChannel || 1));
    const { ok, videoCodec } = await probeRtspUri(testUri);
    if (!ok) continue;
    if (COMPATIBLE_VIDEO_CODECS.includes(videoCodec)) return { template };
    incompatibleCodec = videoCodec || incompatibleCodec;
  }

  if (incompatibleCodec) {
    return {
      template: null,
      error: `O DVR respondeu, mas o video esta em ${incompatibleCodec}, que a maioria dos navegadores nao consegue tocar. No proprio DVR, mude a codificacao do canal pra H.264 (Configuracao de Video) ou habilite um substream em H.264, e tente de novo.`,
    };
  }
  return { template: null, error: null };
}

// Sem ONVIF nao ha como perguntar ao DVR se ele esta online. Em vez disso,
// so testamos se a porta RTSP aceita conexao TCP.
function checkOnline(dvr) {
  return new Promise((resolve) => {
    let hostname;
    let port;
    try {
      const sample = dvr.urlTemplate.split('{ch}').join(String(dvr.startChannel || 1));
      const url = new URL(sample);
      hostname = url.hostname;
      port = url.port ? Number(url.port) : 554;
    } catch {
      resolve(false);
      return;
    }

    const socket = new net.Socket();
    const finish = (result) => {
      socket.destroy();
      resolve(result);
    };
    socket.setTimeout(4000);
    socket.once('connect', () => finish(true));
    socket.once('timeout', () => finish(false));
    socket.once('error', () => finish(false));
    socket.connect(port, hostname);
  });
}

function buildChannels({ urlTemplate, channelCount, startChannel }) {
  const start = startChannel || 1;
  const channels = [];
  for (let i = 0; i < channelCount; i += 1) {
    const ch = start + i;
    channels.push({ ch, rtspUri: urlTemplate.split('{ch}').join(String(ch)) });
  }
  return channels;
}

module.exports = { checkOnline, buildChannels, detectUrlTemplate };
