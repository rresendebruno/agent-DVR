const config = require('./config');

const BASE_URL = 'https://painel.rastrek.com.br/api';

// A API devolve datas no formato estendido do Mongo
// ({"$date":{"$numberLong":"..."}}), as vezes so como string. Normaliza
// pra ISO 8601 (ou null) pra nao vazar esse detalhe de implementacao deles
// pro frontend.
function parseDate(value) {
  if (!value) return null;
  if (typeof value === 'string') return value;
  if (typeof value === 'object' && value.$date) {
    const raw = typeof value.$date === 'object' ? value.$date.$numberLong : value.$date;
    const ms = Number(raw);
    if (!Number.isFinite(ms)) return null;
    return new Date(ms).toISOString();
  }
  return null;
}

// So os campos que o mapa de rastreamento precisa: posicao, identificacao
// do veiculo e status. O resto (chassi, renavam, dados do motorista etc)
// fica de fora, nao ha porque expor tudo isso pro frontend.
function simplifyVehicle(v) {
  const r = v.rastreamento || {};
  return {
    id: v.id_veiculo,
    placa: v.placa,
    descricao: v.descricao || [v.marca, v.modelo].filter(Boolean).join(' ') || v.placa,
    tipo: v.tipo || null,
    status: v.status || null,
    lat: r.ultima_latitude,
    lng: r.ultima_longitude,
    endereco: r.ultimo_endereco || null,
    ultimaComunicacao: parseDate(r.ultima_comunicacao),
  };
}

// So usada pra descobrir o "roster" (quais placas existem) — a posicao que
// esse endpoint devolve pode vir desatualizada/errada pra algum veiculo
// especifico (confirmado com a Rastrek: o endpoint de listagem as vezes
// diverge do endpoint individual). Posicao de verdade vem de
// getVehicleByPlate, uma placa por vez.
async function listVehicles() {
  if (!config.rastrekApiKey) {
    throw new Error('Integracao com a Rastrek nao configurada (falta RASTREK_API_KEY).');
  }

  const res = await fetch(`${BASE_URL}/veiculos`, {
    headers: { 'api-key': config.rastrekApiKey },
  });

  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || `Rastrek respondeu ${res.status}`);
  }

  const data = await res.json();
  const vehicles = data.veiculos || [];
  return vehicles.map(simplifyVehicle).filter((v) => Number.isFinite(v.lat) && Number.isFinite(v.lng));
}

async function getVehicleByPlate(placa) {
  if (!config.rastrekApiKey) {
    throw new Error('Integracao com a Rastrek nao configurada (falta RASTREK_API_KEY).');
  }

  const res = await fetch(`${BASE_URL}/veiculo/${encodeURIComponent(placa)}`, {
    headers: { 'api-key': config.rastrekApiKey },
  });

  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || `Rastrek respondeu ${res.status}`);
  }

  const data = await res.json();
  if (!data.veiculo) return null;
  return simplifyVehicle(data.veiculo);
}

module.exports = { listVehicles, getVehicleByPlate, isConfigured: () => Boolean(config.rastrekApiKey) };
