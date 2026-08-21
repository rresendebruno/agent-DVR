const emptyStateEl = document.getElementById('empty-state');
const viewerEl = document.getElementById('viewer');
const viewerHeaderEl = document.getElementById('viewer-header');
const viewerGridEl = document.getElementById('viewer-grid');
const viewerDotEl = document.getElementById('viewer-dot');
const viewerNameEl = document.getElementById('viewer-name');
const viewerIndexEl = document.getElementById('viewer-index');
const btnPrevDvr = document.getElementById('btn-prev-dvr');
const btnNextDvr = document.getElementById('btn-next-dvr');
const btnFullscreen = document.getElementById('btn-fullscreen');
const btnRemoveDvr = document.getElementById('btn-remove-dvr');
const btnEditPanelCameras = document.getElementById('btn-edit-panel-cameras');
const btnEditTrackingPlates = document.getElementById('btn-edit-tracking-plates');
const btnAddMapPoint = document.getElementById('btn-add-map-point');

// Preferencias de exibicao (rotacao automatica de pagina). Ficam no
// navegador mesmo, e nao no banco, porque sao preferencia de quem esta
// olhando o painel naquele dispositivo/TV, nao do DVR em si.
const SETTINGS_KEY = 'painel-dvr-settings';
const DEFAULT_SETTINGS = { autoRotate: true, rotateSeconds: 12 };

function loadSettings() {
  try {
    const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}');
    return { ...DEFAULT_SETTINGS, ...saved };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

let settings = loadSettings();

const settingsDialog = document.getElementById('settings-dialog');
const settingsForm = document.getElementById('settings-form');
const autoRotateCheckbox = document.getElementById('settings-autorotate');
const rotateSecondsInput = document.getElementById('settings-rotate-seconds');
const screenOrderListEl = document.getElementById('screen-order-list');

document.getElementById('btn-settings').addEventListener('click', () => {
  autoRotateCheckbox.checked = settings.autoRotate;
  rotateSecondsInput.value = settings.rotateSeconds;
  rotateSecondsInput.disabled = !settings.autoRotate;
  loadScreenOrderList();
  settingsDialog.showModal();
});

// Lista de screens (DVRs + paineis personalizados) pra reordenar,
// independente do screenList do viewer (que so atualiza no refresh).
let orderedScreens = [];

async function loadScreenOrderList() {
  try {
    orderedScreens = await api.listScreens();
  } catch {
    orderedScreens = [];
  }
  renderScreenOrderList();
}

function renderScreenOrderList() {
  screenOrderListEl.innerHTML = '';
  orderedScreens.forEach((screen, index) => {
    const li = document.createElement('li');
    li.className = 'dvr-order-item';

    const nameSpan = document.createElement('span');
    nameSpan.textContent = screen.type === 'panel' ? `${screen.name} (painel)` : screen.name;
    li.appendChild(nameSpan);

    const upBtn = document.createElement('button');
    upBtn.type = 'button';
    upBtn.className = 'btn';
    upBtn.textContent = '↑';
    upBtn.title = 'Mover pra cima';
    upBtn.disabled = index === 0;
    upBtn.addEventListener('click', () => moveScreenOrder(index, -1));
    li.appendChild(upBtn);

    const downBtn = document.createElement('button');
    downBtn.type = 'button';
    downBtn.className = 'btn';
    downBtn.textContent = '↓';
    downBtn.title = 'Mover pra baixo';
    downBtn.disabled = index === orderedScreens.length - 1;
    downBtn.addEventListener('click', () => moveScreenOrder(index, 1));
    li.appendChild(downBtn);

    screenOrderListEl.appendChild(li);
  });
}

async function moveScreenOrder(index, delta) {
  const newIndex = index + delta;
  if (newIndex < 0 || newIndex >= orderedScreens.length) return;

  const reordered = orderedScreens.slice();
  const [moved] = reordered.splice(index, 1);
  reordered.splice(newIndex, 0, moved);
  orderedScreens = reordered;
  renderScreenOrderList();

  try {
    await api.reorderScreens(orderedScreens.map((s) => ({ type: s.type, id: s.id })));
    await refresh(true);
  } catch (err) {
    alert(err.message);
    await loadScreenOrderList();
  }
}

document.getElementById('btn-settings-cancel').addEventListener('click', () => settingsDialog.close());

autoRotateCheckbox.addEventListener('change', () => {
  rotateSecondsInput.disabled = !autoRotateCheckbox.checked;
});

settingsForm.addEventListener('submit', (ev) => {
  ev.preventDefault();
  settings = {
    autoRotate: autoRotateCheckbox.checked,
    rotateSeconds: Math.max(3, Number(rotateSecondsInput.value) || DEFAULT_SETTINGS.rotateSeconds),
  };
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  startAutoRotateTimer();
  settingsDialog.close();
});

const dialog = document.getElementById('dvr-dialog');
const form = document.getElementById('dvr-form');
const errorEl = document.getElementById('dvr-error');
const submitBtn = document.getElementById('btn-submit');

const modeSelect = document.getElementById('dvr-mode');
const onvifFieldsEl = document.getElementById('onvif-fields');
const rtspFieldsEl = document.getElementById('rtsp-fields');

function applyModeFields() {
  const isRtsp = modeSelect.value === 'rtsp';
  onvifFieldsEl.hidden = isRtsp;
  rtspFieldsEl.hidden = !isRtsp;

  onvifFieldsEl.querySelector('input[name="ip"]').required = !isRtsp;
  rtspFieldsEl.querySelector('input[name="rtspIp"]').required = isRtsp;
  rtspFieldsEl.querySelector('input[name="channelCount"]').required = isRtsp;
}

modeSelect.addEventListener('change', applyModeFields);

document.getElementById('btn-add-dvr').addEventListener('click', () => {
  errorEl.hidden = true;
  form.reset();
  applyModeFields();
  dialog.showModal();
});

document.getElementById('btn-cancel').addEventListener('click', () => dialog.close());

form.addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const data = Object.fromEntries(new FormData(form).entries());

  if (data.mode === 'rtsp') {
    data.ip = data.rtspIp;
    data.port = data.rtspPort;
    data.username = data.rtspUsername;
    data.password = data.rtspPassword;
    delete data.rtspIp;
    delete data.rtspPort;
    delete data.rtspUsername;
    delete data.rtspPassword;
    // Campo avancado vazio = deixa o backend detectar o padrao automaticamente.
    if (!data.urlTemplate) delete data.urlTemplate;
  }

  submitBtn.disabled = true;
  submitBtn.textContent = 'Conectando...';
  errorEl.hidden = true;
  try {
    await api.addDvr(data);
    dialog.close();
    await refresh(true);
  } catch (err) {
    errorEl.textContent = err.message;
    errorEl.hidden = false;
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = 'Conectar e adicionar';
  }
});

// Dialogo de painel personalizado: cria ou edita um agrupamento de cameras
// escolhidas a dedo, de DVRs diferentes ja cadastrados.
const panelDialog = document.getElementById('panel-dialog');
const panelForm = document.getElementById('panel-form');
const panelDialogTitleEl = document.getElementById('panel-dialog-title');
const panelNameInput = document.getElementById('panel-name');
const panelCameraListEl = document.getElementById('panel-camera-list');
const panelCameraCountEl = document.getElementById('panel-camera-count');
const panelErrorEl = document.getElementById('panel-error');
const panelSubmitBtn = document.getElementById('btn-panel-submit');

let panelEditingId = null;
let allCamerasForPicker = [];

async function openPanelDialog(editingScreen) {
  panelEditingId = editingScreen ? editingScreen.id : null;
  panelDialogTitleEl.textContent = editingScreen ? 'Editar painel' : 'Novo painel';
  panelNameInput.value = editingScreen ? editingScreen.name : '';
  panelErrorEl.hidden = true;

  const selectedIds = editingScreen ? editingScreen.cameras.map((c) => c.id) : [];
  allCamerasForPicker = await api.listCameras();
  renderPanelCameraPicker(new Set(selectedIds));

  panelDialog.showModal();
}

function renderPanelCameraPicker(selectedIds) {
  const byDvr = new Map();
  for (const cam of allCamerasForPicker) {
    if (!byDvr.has(cam.dvrName)) byDvr.set(cam.dvrName, []);
    byDvr.get(cam.dvrName).push(cam);
  }

  panelCameraListEl.innerHTML = '';
  for (const [dvrName, cams] of byDvr) {
    const group = document.createElement('div');
    group.className = 'panel-camera-group';

    const groupName = document.createElement('div');
    groupName.className = 'panel-camera-group-name';
    groupName.textContent = dvrName;
    group.appendChild(groupName);

    for (const cam of cams) {
      const item = document.createElement('label');
      item.className = 'panel-camera-item';

      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.value = cam.id;
      checkbox.checked = selectedIds.has(cam.id);
      checkbox.addEventListener('change', updatePanelCameraCount);
      item.appendChild(checkbox);

      const text = document.createElement('span');
      text.textContent = cam.label;
      item.appendChild(text);

      group.appendChild(item);
    }

    panelCameraListEl.appendChild(group);
  }

  updatePanelCameraCount();
}

function panelCameraCheckboxes() {
  return Array.from(panelCameraListEl.querySelectorAll('input[type="checkbox"]'));
}

function updatePanelCameraCount() {
  const count = panelCameraCheckboxes().filter((cb) => cb.checked).length;
  panelCameraCountEl.textContent = `${count} câmera${count === 1 ? '' : 's'} selecionada${count === 1 ? '' : 's'}`;
}

document.getElementById('btn-add-panel').addEventListener('click', () => openPanelDialog(null));

btnEditPanelCameras.addEventListener('click', () => {
  const screen = currentScreen();
  if (!screen || screen.type !== 'panel') return;
  openPanelDialog(screen);
});

document.getElementById('btn-panel-select-all').addEventListener('click', () => {
  panelCameraCheckboxes().forEach((cb) => {
    cb.checked = true;
  });
  updatePanelCameraCount();
});

document.getElementById('btn-panel-select-none').addEventListener('click', () => {
  panelCameraCheckboxes().forEach((cb) => {
    cb.checked = false;
  });
  updatePanelCameraCount();
});

document.getElementById('btn-panel-cancel').addEventListener('click', () => panelDialog.close());

panelForm.addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const name = panelNameInput.value.trim();
  const cameraIds = panelCameraCheckboxes()
    .filter((cb) => cb.checked)
    .map((cb) => cb.value);

  if (!name) {
    panelErrorEl.textContent = 'Informe um nome pro painel.';
    panelErrorEl.hidden = false;
    return;
  }
  if (!cameraIds.length) {
    panelErrorEl.textContent = 'Selecione pelo menos uma câmera.';
    panelErrorEl.hidden = false;
    return;
  }

  panelSubmitBtn.disabled = true;
  panelErrorEl.hidden = true;
  try {
    if (panelEditingId) {
      await api.updatePanel(panelEditingId, { name, cameraIds });
    } else {
      const created = await api.createPanel({ name, cameraIds });
      currentScreenId = created.id;
    }
    panelDialog.close();
    await refresh(true);
  } catch (err) {
    panelErrorEl.textContent = err.message;
    panelErrorEl.hidden = false;
  } finally {
    panelSubmitBtn.disabled = false;
  }
});

// players[cameraId] = { hls, observer, video }
const players = {};
let lastSignature = '';

function destroyPlayer(id) {
  const p = players[id];
  if (!p) return;
  if (p.observer) p.observer.disconnect();
  if (p.hls) p.hls.destroy();
  delete players[id];
}

// Mostra/esconde um aviso no proprio tile (canto do video) pra dar pra ver
// direto na tela quando uma camera esta falhando/reconectando, sem precisar
// abrir o DevTools.
function setTileStatus(id, text) {
  const p = players[id];
  if (!p || !p.statusEl) return;
  if (text) {
    p.statusEl.textContent = text;
    p.statusEl.hidden = false;
  } else {
    p.statusEl.hidden = true;
  }
}

function startPlayback(video, hlsUrl, id) {
  if (window.Hls && Hls.isSupported()) {
    // Sem isso o hls.js so acompanha o "ao vivo" enquanto tudo corre bem; se o
    // player atrasar por qualquer motivo (rede, aba em segundo plano, muitas
    // cameras disputando CPU), ele fica pra sempre tocando de onde parou em
    // vez de voltar sozinho pro ao vivo — so um F5 (que recria o player do
    // zero) resolvia. liveSyncDuration/liveMaxLatencyDuration fazem o hls.js
    // pular de volta pro ao vivo automaticamente quando o atraso cresce.
    // lowLatencyMode fica desligado de proposito: pra um painel de cameras de
    // seguranca alguns segundos de atraso nao importam, e o modo de baixa
    // latencia deixa o player bem mais "tagarela" com o servidor (pede
    // pedacinho de video com muito mais frequencia), o que amplifica
    // qualquer instabilidade de rede — vimos isso causar "Reconectando"
    // com frequencia em DVRs que sempre foram estaveis, numa rede com VPN.
    const hls = new Hls({
      maxBufferLength: 6,
      lowLatencyMode: false,
      liveSyncDuration: 3,
      liveMaxLatencyDuration: 6,
    });
    hls.loadSource(hlsUrl);
    hls.attachMedia(video);
    players[id].hls = hls;
    setTileStatus(id, 'Carregando...');

    // Sem isso, um erro transitorio (rede, decodificador sobrecarregado com
    // muitas cameras ao mesmo tempo) mata o player silenciosamente e o tile
    // fica preto pra sempre. Recupera nos casos recuperaveis; nos outros,
    // reconstroi o player do zero apos um pequeno atraso.
    hls.on(Hls.Events.ERROR, (event, data) => {
      if (!data.fatal) return;
      if (!players[id] || players[id].hls !== hls) return;
      console.error(`[camera ${id}] erro fatal no hls.js:`, data.type, data.details);
      switch (data.type) {
        case Hls.ErrorTypes.NETWORK_ERROR:
          setTileStatus(id, 'Reconectando...');
          hls.startLoad();
          break;
        case Hls.ErrorTypes.MEDIA_ERROR:
          setTileStatus(id, 'Recuperando video...');
          hls.recoverMediaError();
          break;
        default:
          setTileStatus(id, 'Falha, tentando de novo...');
          hls.destroy();
          if (players[id]) players[id].hls = null;
          setTimeout(() => {
            if (players[id] && !players[id].hls) startPlayback(video, hlsUrl, id);
          }, 3000);
          break;
      }
    });

    video.play().catch(() => {});
  } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
    video.src = hlsUrl;
    video.play().catch(() => {});
  }
}

function stopPlayback(video, id) {
  const p = players[id];
  if (p && p.hls) {
    p.hls.destroy();
    p.hls = null;
  }
  video.removeAttribute('src');
  video.load();
}

// Espaca o inicio de cada player: abrir 16 streams no mesmo instante
// sobrecarrega o decodificador de video do navegador e o DVR, causando
// falhas que derrubam tiles silenciosamente.
let pendingStarts = 0;
function schedulePlayback(video, hlsUrl, id) {
  const delay = pendingStarts * 200;
  pendingStarts++;
  setTimeout(() => {
    pendingStarts = Math.max(0, pendingStarts - 1);
    if (players[id] && !players[id].hls && !video.src) {
      startPlayback(video, hlsUrl, id);
    }
  }, delay);
}

function attachLazyPlayer(video, camera, statusEl) {
  players[camera.id] = { hls: null, observer: null, video, statusEl };

  video.addEventListener('playing', () => setTileStatus(camera.id, null));

  // Decodificacao pode falhar direto no elemento <video> (ex: navegador sem
  // decodificador de hardware disponivel) sem passar pelo evento de erro do
  // hls.js. Sem isso, esses casos ficam mudos.
  video.addEventListener('error', () => {
    const err = video.error;
    console.error(`[camera ${camera.id}] erro no elemento de video:`, err && err.code, err && err.message);
    setTileStatus(camera.id, 'Erro de video');
  });

  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          if (!players[camera.id].hls && !video.src) {
            schedulePlayback(video, camera.hlsUrl, camera.id);
          }
        } else {
          stopPlayback(video, camera.id);
          setTileStatus(camera.id, null);
        }
      });
    },
    { threshold: 0.15 }
  );
  observer.observe(video);
  players[camera.id].observer = observer;
}

// O painel mostra UMA "screen" por vez, com todas as cameras dela juntas
// (estilo "quadro" de DVR tradicional). Uma screen e um DVR inteiro OU um
// painel personalizado (cameras escolhidas a dedo, de DVRs diferentes).
// screenList guarda todas as screens conhecidas; currentScreenId decide
// qual esta em exibicao.
let screenList = []; // [{ id, type: 'dvr'|'panel'|'tracking', name, status, cameras }]
let currentScreenId = null;
let currentScreenType = null;
let currentCameraIdsSignature = null;
let lastManualNavAt = 0;

function destroyViewerPlayers() {
  viewerGridEl.querySelectorAll('video').forEach((video) => {
    if (video.dataset.cameraId) destroyPlayer(video.dataset.cameraId);
  });
}

function currentScreen() {
  return screenList.find((s) => s.id === currentScreenId) || null;
}

// Reconstroi todos os tiles (e players) da screen em exibicao.
function rebuildViewerGrid(cameras) {
  destroyViewerPlayers();
  viewerGridEl.innerHTML = '';

  for (const cam of cameras) {
    const tile = document.createElement('div');
    tile.className = 'tile';
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.autoplay = true;
    video.dataset.cameraId = cam.id;
    tile.appendChild(video);

    const status = document.createElement('div');
    status.className = 'tile-status';
    status.hidden = true;
    tile.appendChild(status);

    const label = document.createElement('div');
    label.className = 'tile-label';
    label.textContent = cam.label;
    label.title = 'Clique para renomear';
    label.addEventListener('click', () => {
      startEdit(label, label.textContent, (value) => api.renameCamera(cam.id, value), 'tile-label-edit');
    });
    tile.appendChild(label);

    viewerGridEl.appendChild(tile);
    attachLazyPlayer(video, cam, status);
  }
}

function escapeHtml(value) {
  return String(value == null ? '' : value).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
  );
}

// Painel de rastreamento (Rastrek): mapa Leaflet com um marcador por
// veiculo, atualizado periodicamente enquanto essa screen esta em
// exibicao. Diferente das cameras, os veiculos sao buscados so aqui (nao
// em /api/screens), pra nao acoplar a confiabilidade da API deles com a
// listagem local de DVRs/paineis.
let trackingMap = null;
let trackingClusterGroup = null;
let trackingMarkers = new Map();
let trackingRefreshTimer = null;
let trackingFitDone = false;
let mapPointsLayer = null;
let mapPointMarkers = new Map();
let addingMapPoint = false;

function destroyTrackingMap() {
  if (trackingRefreshTimer) {
    clearInterval(trackingRefreshTimer);
    trackingRefreshTimer = null;
  }
  if (trackingMap) {
    trackingMap.remove();
    trackingMap = null;
  }
  trackingClusterGroup = null;
  trackingMarkers.clear();
  trackingFitDone = false;
  mapPointsLayer = null;
  mapPointMarkers.clear();
  addingMapPoint = false;
  if (btnAddMapPoint) btnAddMapPoint.textContent = '+ Ponto';
}

function renderTrackingScreen() {
  viewerGridEl.innerHTML = '';
  viewerGridEl.style.gridTemplateColumns = '';
  viewerGridEl.style.justifyContent = '';
  // #viewer-grid normalmente e um grid (pras cameras); com um unico filho o
  // grid cria colunas vazias e o mapa fica espremido numa faixa estreita.
  // Modo bloco normal deixa o mapa ocupar a largura toda.
  viewerGridEl.style.display = 'block';

  const mapContainer = document.createElement('div');
  mapContainer.id = 'tracking-map';
  viewerGridEl.appendChild(mapContainer);

  trackingMap = L.map(mapContainer).setView([-15.78, -47.93], 4);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
  }).addTo(trackingMap);

  // Varios veiculos parados no mesmo patio ficam com coordenadas quase
  // identicas; sem agrupar, os marcadores empilham e alguns ficam
  // inacessiveis (escondidos atras de outro). O cluster vira uma bolha com
  // o total, que expande ao clicar/dar zoom.
  trackingClusterGroup = L.markerClusterGroup({
    maxClusterRadius: 45,
    spiderfyOnMaxZoom: true,
    // Sem isso, um veiculo parado ha mais de 1h vira invisivel dentro de um
    // cluster (so o marcador individual dele tem o selo piscando). Aqui a
    // bolha do cluster tambem ganha um aviso se tiver algum veiculo parado
    // ali dentro.
    iconCreateFunction: (cluster) => {
      const childMarkers = cluster.getAllChildMarkers();
      const count = childMarkers.length;
      const hasStale = childMarkers.some((m) => m.isStale);
      const sizeClass = count < 10 ? 'small' : count < 100 ? 'medium' : 'large';
      return L.divIcon({
        html: `<div>${count}</div>${hasStale ? '<span class="tracking-marker-stale tracking-cluster-stale"></span>' : ''}`,
        className: `marker-cluster marker-cluster-${sizeClass}${hasStale ? ' marker-cluster-has-stale' : ''}`,
        iconSize: L.point(40, 40),
      });
    },
  });
  trackingClusterGroup.addTo(trackingMap);

  // Pontos de referencia marcados a mao (sede, filial, cliente etc) ficam
  // numa camada separada dos veiculos, mas tambem agrupam quando estao
  // proximos — senao varios pontos perto um do outro (ex: tudo perto da
  // sede) ficam com os rotulos se sobrepondo, ilegveis. Cor diferente do
  // cluster de veiculos (laranja em vez de azul) pra nao confundir os dois.
  mapPointsLayer = L.markerClusterGroup({
    maxClusterRadius: 45,
    spiderfyOnMaxZoom: true,
    iconCreateFunction: (cluster) => {
      const count = cluster.getAllChildMarkers().length;
      const sizeClass = count < 10 ? 'small' : count < 100 ? 'medium' : 'large';
      return L.divIcon({
        html: `<div>${count}</div>`,
        className: `marker-cluster marker-cluster-points marker-cluster-${sizeClass}`,
        iconSize: L.point(40, 40),
      });
    },
  });
  mapPointsLayer.addTo(trackingMap);
  loadMapPoints();

  fetchAndRenderVehicles();
  trackingRefreshTimer = setInterval(fetchAndRenderVehicles, 15000);
}

async function loadMapPoints() {
  try {
    const points = await api.listMapPoints();
    points.forEach(renderMapPoint);
  } catch (err) {
    console.error('[tracking] erro ao buscar pontos de referencia:', err.message);
  }
}

// Popup com nome editavel + excluir, pra um ponto ja existente.
function buildMapPointPopup(point) {
  const container = document.createElement('div');
  container.className = 'tracking-popup';

  const nameLabel = document.createElement('label');
  nameLabel.textContent = 'Nome';
  const nameInput = document.createElement('input');
  nameInput.type = 'text';
  nameInput.value = point.name;
  nameLabel.appendChild(nameInput);
  container.appendChild(nameLabel);

  const actions = document.createElement('div');
  actions.className = 'tracking-popup-actions';

  const deleteBtn = document.createElement('button');
  deleteBtn.type = 'button';
  deleteBtn.className = 'btn btn-danger';
  deleteBtn.textContent = 'Excluir';
  deleteBtn.addEventListener('click', async () => {
    deleteBtn.disabled = true;
    try {
      await api.removeMapPoint(point.id);
      const marker = mapPointMarkers.get(point.id);
      if (marker) {
        mapPointsLayer.removeLayer(marker);
        mapPointMarkers.delete(point.id);
      }
    } catch (err) {
      alert(err.message);
      deleteBtn.disabled = false;
    }
  });
  actions.appendChild(deleteBtn);

  const saveBtn = document.createElement('button');
  saveBtn.type = 'button';
  saveBtn.className = 'btn btn-primary';
  saveBtn.textContent = 'Salvar';
  saveBtn.addEventListener('click', async () => {
    const name = nameInput.value.trim();
    if (!name) return;
    saveBtn.disabled = true;
    try {
      const updated = await api.updateMapPoint(point.id, { name });
      point.name = updated.name;
      const marker = mapPointMarkers.get(point.id);
      if (marker) {
        marker.setTooltipContent(point.name);
        marker.closePopup();
      }
    } catch (err) {
      alert(err.message);
    } finally {
      saveBtn.disabled = false;
    }
  });
  actions.appendChild(saveBtn);
  container.appendChild(actions);

  return container;
}

// Icone padrao do Leaflet (o "pin" classico), de proposito diferente do
// circulo colorido dos veiculos — assim da pra distinguir de cara um ponto
// fixo de um veiculo no mapa.
function renderMapPoint(point) {
  const marker = L.marker([point.lat, point.lng])
    .bindTooltip(point.name, { permanent: true, direction: 'top', className: 'tracking-tooltip', offset: [0, -34] })
    .bindPopup(() => buildMapPointPopup(point));
  marker.addTo(mapPointsLayer);
  mapPointMarkers.set(point.id, marker);
}

// Popup com nome pra um ponto novo, aberto na posicao clicada.
function openNewMapPointPopup(latlng) {
  const container = document.createElement('div');
  container.className = 'tracking-popup';

  const title = document.createElement('div');
  title.className = 'tracking-popup-plate';
  title.textContent = 'Novo ponto';
  container.appendChild(title);

  const nameLabel = document.createElement('label');
  nameLabel.textContent = 'Nome';
  const nameInput = document.createElement('input');
  nameInput.type = 'text';
  nameInput.placeholder = 'Ex: Posto Central';
  nameLabel.appendChild(nameInput);
  container.appendChild(nameLabel);

  const actions = document.createElement('div');
  actions.className = 'tracking-popup-actions';

  const cancelBtn = document.createElement('button');
  cancelBtn.type = 'button';
  cancelBtn.className = 'btn';
  cancelBtn.textContent = 'Cancelar';
  cancelBtn.addEventListener('click', () => trackingMap.closePopup());
  actions.appendChild(cancelBtn);

  const saveBtn = document.createElement('button');
  saveBtn.type = 'button';
  saveBtn.className = 'btn btn-primary';
  saveBtn.textContent = 'Salvar';
  saveBtn.addEventListener('click', async () => {
    const name = nameInput.value.trim();
    if (!name) {
      nameInput.focus();
      return;
    }
    saveBtn.disabled = true;
    try {
      const point = await api.createMapPoint({ name, lat: latlng.lat, lng: latlng.lng });
      trackingMap.closePopup();
      renderMapPoint(point);
    } catch (err) {
      alert(err.message);
      saveBtn.disabled = false;
    }
  });
  actions.appendChild(saveBtn);
  container.appendChild(actions);

  L.popup().setLatLng(latlng).setContent(container).openOn(trackingMap);
  setTimeout(() => nameInput.focus(), 50);
}

function handleMapClickForNewPoint(e) {
  stopAddingMapPoint();
  openNewMapPointPopup(e.latlng);
}

function startAddingMapPoint() {
  if (!trackingMap || addingMapPoint) return;
  addingMapPoint = true;
  btnAddMapPoint.textContent = '✕ Cancelar';
  document.getElementById('tracking-map').classList.add('tracking-map-picking');
  trackingMap.on('click', handleMapClickForNewPoint);
}

function stopAddingMapPoint() {
  if (!addingMapPoint) return;
  addingMapPoint = false;
  btnAddMapPoint.textContent = '+ Ponto';
  const mapEl = document.getElementById('tracking-map');
  if (mapEl) mapEl.classList.remove('tracking-map-picking');
  if (trackingMap) trackingMap.off('click', handleMapClickForNewPoint);
}

btnAddMapPoint.addEventListener('click', () => {
  if (addingMapPoint) stopAddingMapPoint();
  else startAddingMapPoint();
});

const TRACKING_DEFAULT_COLOR = '#3388ff';
const TRACKING_STALE_MS = 60 * 60 * 1000; // 1h sem comunicacao

// Sem ultima comunicacao nenhuma tambem conta como parado ha muito tempo.
function isVehicleStale(v) {
  if (!v.ultimaComunicacao) return true;
  const diff = Date.now() - new Date(v.ultimaComunicacao).getTime();
  return !Number.isFinite(diff) || diff > TRACKING_STALE_MS;
}

// Icone e um circulo colorido via divIcon (nao imagem), pra poder mudar a
// cor livremente por veiculo sem precisar de um arquivo por cor — com um
// caminhao dentro (a frota toda e de caminhoes). Um ponto vermelho piscando
// avisa quando o veiculo esta ha mais de 1h sem reportar posicao (a posicao
// mostrada, nesse caso, pode estar bem desatualizada).
function buildVehicleIcon(color, stale) {
  const staleBadge = stale ? '<span class="tracking-marker-stale" title="Sem comunicação há mais de 1h"></span>' : '';
  return L.divIcon({
    className: 'tracking-marker',
    html: `<span class="tracking-marker-dot" style="background:${escapeHtml(color)}">🚚</span>${staleBadge}`,
    iconSize: [22, 22],
    iconAnchor: [11, 11],
    popupAnchor: [0, -11],
  });
}

// Monta o conteudo do popup como elementos de verdade (nao string), pra dar
// pra editar nome/cor ali mesmo — isso e so exibicao local, nunca manda
// nada de volta pra Rastrek, so guarda no nosso proprio banco.
function buildVehiclePopup(v) {
  const container = document.createElement('div');
  container.className = 'tracking-popup';

  const plate = document.createElement('div');
  plate.className = 'tracking-popup-plate';
  plate.textContent = v.placa;
  container.appendChild(plate);

  const nameLabel = document.createElement('label');
  nameLabel.textContent = 'Nome';
  const nameInput = document.createElement('input');
  nameInput.type = 'text';
  nameInput.value = v.descricao;
  nameInput.placeholder = v.descricaoOriginal;
  nameLabel.appendChild(nameInput);
  container.appendChild(nameLabel);

  const colorLabel = document.createElement('label');
  colorLabel.textContent = 'Cor do marcador';
  const colorInput = document.createElement('input');
  colorInput.type = 'color';
  colorInput.value = v.color;
  colorLabel.appendChild(colorInput);
  container.appendChild(colorLabel);

  const actions = document.createElement('div');
  actions.className = 'tracking-popup-actions';

  const resetBtn = document.createElement('button');
  resetBtn.type = 'button';
  resetBtn.className = 'btn';
  resetBtn.textContent = 'Restaurar padrão';
  resetBtn.addEventListener('click', async () => {
    resetBtn.disabled = true;
    try {
      const updated = await api.updateVehicleMarker(v.id, { name: '', color: null });
      applyVehicleUpdate(v, updated);
      nameInput.value = v.descricao;
      colorInput.value = v.color;
    } catch (err) {
      alert(err.message);
    } finally {
      resetBtn.disabled = false;
    }
  });
  actions.appendChild(resetBtn);

  const saveBtn = document.createElement('button');
  saveBtn.type = 'button';
  saveBtn.className = 'btn btn-primary';
  saveBtn.textContent = 'Salvar';
  saveBtn.addEventListener('click', async () => {
    saveBtn.disabled = true;
    try {
      const updated = await api.updateVehicleMarker(v.id, { name: nameInput.value, color: colorInput.value });
      applyVehicleUpdate(v, updated);
      const marker = trackingMarkers.get(v.id);
      if (marker) marker.closePopup();
    } catch (err) {
      alert(err.message);
    } finally {
      saveBtn.disabled = false;
    }
  });
  actions.appendChild(saveBtn);
  container.appendChild(actions);

  const info = document.createElement('div');
  info.className = 'tracking-popup-info';
  info.innerHTML = `Status: ${escapeHtml(v.status || '-')}<br>Última comunicação: ${escapeHtml(formatRelativeTime(v.ultimaComunicacao))}${v.endereco ? `<br>${escapeHtml(v.endereco)}` : ''}`;
  container.appendChild(info);

  return container;
}

// A posicao mostrada e sempre a ultima que o rastreador transmitiu, nao uma
// localizacao "ao vivo" — isso deixa claro na hora quando aquilo pode estar
// desatualizado (veiculo desligado/sem sinal ha tempo).
function formatRelativeTime(isoString) {
  if (!isoString) return 'desconhecida';
  const diffMs = Date.now() - new Date(isoString).getTime();
  if (!Number.isFinite(diffMs) || diffMs < 0) return 'desconhecida';

  const minutes = Math.floor(diffMs / 60000);
  if (minutes < 1) return 'agora mesmo';
  if (minutes < 60) return `há ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `há ${hours}h`;
  const days = Math.floor(hours / 24);
  return `há ${days} dia${days === 1 ? '' : 's'}`;
}

// Aplica o resultado salvo (nome/cor resolvidos) no objeto do veiculo e no
// marcador correspondente, sem esperar o proximo poll de 15s.
function applyVehicleUpdate(v, updated) {
  v.descricao = updated.name || v.descricaoOriginal;
  v.color = updated.color || TRACKING_DEFAULT_COLOR;
  const marker = trackingMarkers.get(v.id);
  if (!marker) return;
  marker.isStale = isVehicleStale(v);
  marker.setIcon(buildVehicleIcon(v.color, marker.isStale));
  marker.setTooltipContent(v.descricao);
}

async function fetchAndRenderVehicles() {
  if (!trackingMap) return;

  let vehicles;
  try {
    const res = await fetch('/api/tracking/vehicles');
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Falha ao buscar veiculos');
    vehicles = data;
  } catch (err) {
    console.error('[tracking] erro ao buscar veiculos:', err.message);
    return;
  }

  const seenIds = new Set();
  let positionsChanged = false;
  for (const v of vehicles) {
    seenIds.add(v.id);

    const stale = isVehicleStale(v);

    if (trackingMarkers.has(v.id)) {
      const marker = trackingMarkers.get(v.id);
      marker.isStale = stale;
      marker.setLatLng([v.lat, v.lng]);
      marker.setIcon(buildVehicleIcon(v.color, stale));
      marker.setTooltipContent(v.descricao);
      // Nao mexe no popup se o usuario esta com ele aberto (provavelmente
      // editando) — senao o formulario zera no meio da edicao.
      if (!marker.isPopupOpen()) marker.setPopupContent(buildVehiclePopup(v));
      positionsChanged = true;
    } else {
      const marker = L.marker([v.lat, v.lng], { icon: buildVehicleIcon(v.color, stale) })
        .bindTooltip(v.descricao, { permanent: true, direction: 'top', className: 'tracking-tooltip', offset: [0, -10] })
        .bindPopup(buildVehiclePopup(v));
      marker.isStale = stale;
      trackingClusterGroup.addLayer(marker);
      trackingMarkers.set(v.id, marker);
    }
  }

  for (const [id, marker] of trackingMarkers) {
    if (!seenIds.has(id)) {
      trackingClusterGroup.removeLayer(marker);
      trackingMarkers.delete(id);
    }
  }

  // O plugin de cluster nao reagrupa sozinho quando um marcador ja existente
  // so muda de posicao (setLatLng) — precisa avisar explicitamente.
  if (positionsChanged) trackingClusterGroup.refreshClusters();

  // So enquadra os veiculos automaticamente na primeira carga: depois disso
  // o usuario pode ter dado zoom/pan manual, e nao queremos atropelar isso
  // a cada atualizacao de 15s.
  if (!trackingFitDone && trackingMarkers.size) {
    trackingMap.fitBounds(trackingClusterGroup.getBounds().pad(0.2));
    trackingFitDone = true;
  }
}

// Dialogo de configuracao de quais placas ficam ativas no rastreamento.
// Lista TODAS as placas conhecidas na Rastrek (nao so as monitoradas
// atualmente), com checkbox — as desmarcadas somem do mapa e param de ser
// consultadas, mas continuam cadastradas na Rastrek normalmente.
const trackingSettingsDialog = document.getElementById('tracking-settings-dialog');
const trackingSettingsForm = document.getElementById('tracking-settings-form');
const trackingPlateListEl = document.getElementById('tracking-plate-list');
const trackingPlateCountEl = document.getElementById('tracking-plate-count');
const trackingSettingsErrorEl = document.getElementById('tracking-settings-error');
const btnTrackingSettingsSubmit = document.getElementById('btn-tracking-settings-submit');

function trackingPlateCheckboxes() {
  return Array.from(trackingPlateListEl.querySelectorAll('input[type="checkbox"]'));
}

function updateTrackingPlateCount() {
  const count = trackingPlateCheckboxes().filter((cb) => cb.checked).length;
  trackingPlateCountEl.textContent = `${count} placa${count === 1 ? '' : 's'} selecionada${count === 1 ? '' : 's'}`;
}

function renderTrackingPlateList(roster) {
  trackingPlateListEl.innerHTML = '';
  for (const vehicle of roster) {
    const item = document.createElement('label');
    item.className = 'panel-camera-item';

    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.value = vehicle.id;
    checkbox.checked = vehicle.monitored;
    checkbox.addEventListener('change', updateTrackingPlateCount);
    item.appendChild(checkbox);

    const text = document.createElement('span');
    text.textContent = `${vehicle.placa} — ${vehicle.descricao}`;
    item.appendChild(text);

    trackingPlateListEl.appendChild(item);
  }
  updateTrackingPlateCount();
}

btnEditTrackingPlates.addEventListener('click', async () => {
  trackingSettingsErrorEl.hidden = true;
  trackingPlateListEl.innerHTML = '';
  trackingSettingsDialog.showModal();
  try {
    const roster = await api.getTrackingRoster();
    renderTrackingPlateList(roster);
  } catch (err) {
    trackingSettingsErrorEl.textContent = err.message;
    trackingSettingsErrorEl.hidden = false;
  }
});

document.getElementById('btn-tracking-select-all').addEventListener('click', () => {
  trackingPlateCheckboxes().forEach((cb) => {
    cb.checked = true;
  });
  updateTrackingPlateCount();
});

document.getElementById('btn-tracking-select-none').addEventListener('click', () => {
  trackingPlateCheckboxes().forEach((cb) => {
    cb.checked = false;
  });
  updateTrackingPlateCount();
});

document.getElementById('btn-tracking-settings-cancel').addEventListener('click', () => trackingSettingsDialog.close());

trackingSettingsForm.addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const ids = trackingPlateCheckboxes()
    .filter((cb) => cb.checked)
    .map((cb) => cb.value);

  btnTrackingSettingsSubmit.disabled = true;
  trackingSettingsErrorEl.hidden = true;
  try {
    await api.setMonitoredVehicles(ids);
    trackingSettingsDialog.close();
    // Atualiza o mapa na hora, sem esperar o proximo poll de 15s.
    if (trackingMap) fetchAndRenderVehicles();
  } catch (err) {
    trackingSettingsErrorEl.textContent = err.message;
    trackingSettingsErrorEl.hidden = false;
  } finally {
    btnTrackingSettingsSubmit.disabled = false;
  }
});

// Atualiza cabecalho (nome/status/indicador) e reconstroi o grid so se o
// conjunto de cameras da screen em exibicao realmente mudou (trocou de
// screen, ou ela ganhou/perdeu cameras) — assim um refresh periodico nao
// interrompe os videos que ja estao tocando à toa.
function renderViewer() {
  const screen = currentScreen();
  if (!screen) return;

  viewerDotEl.hidden = screen.type !== 'dvr';
  if (screen.type === 'dvr') {
    viewerDotEl.className = `status-dot ${screen.status === 'online' ? 'online' : ''}`;
  }
  viewerNameEl.textContent = screen.name;
  btnEditPanelCameras.hidden = screen.type !== 'panel';
  btnEditTrackingPlates.hidden = screen.type !== 'tracking';
  btnAddMapPoint.hidden = screen.type !== 'tracking';
  btnRemoveDvr.hidden = screen.type === 'tracking';

  const total = screenList.length;
  const index = screenList.findIndex((s) => s.id === screen.id);
  const showNav = total > 1;
  btnPrevDvr.hidden = !showNav;
  btnNextDvr.hidden = !showNav;
  viewerIndexEl.hidden = !showNav;
  viewerIndexEl.textContent = `${index + 1} / ${total}`;

  if (screen.type === 'tracking') {
    if (currentScreenType !== 'tracking') {
      destroyViewerPlayers();
      currentCameraIdsSignature = null;
      renderTrackingScreen();
    }
  } else {
    if (currentScreenType === 'tracking') {
      destroyTrackingMap();
      viewerGridEl.innerHTML = '';
      viewerGridEl.style.display = '';
    }
    const newIds = screen.cameras.map((c) => c.id).join(',');
    if (newIds !== currentCameraIdsSignature) {
      currentCameraIdsSignature = newIds;
      rebuildViewerGrid(screen.cameras);
    }
  }
  currentScreenType = screen.type;

  applyLayout();
}

function goToScreen(delta) {
  if (screenList.length === 0) return;
  const index = Math.max(0, screenList.findIndex((s) => s.id === currentScreenId));
  const nextIndex = (index + delta + screenList.length) % screenList.length;
  currentScreenId = screenList[nextIndex].id;
  lastManualNavAt = Date.now();
  renderViewer();
}

btnPrevDvr.addEventListener('click', () => goToScreen(-1));
btnNextDvr.addEventListener('click', () => goToScreen(1));

viewerNameEl.addEventListener('click', () => {
  const screen = currentScreen();
  if (!screen || screen.type === 'tracking') return;
  const { id, type } = screen;
  startEdit(viewerNameEl, viewerNameEl.textContent, (value) =>
    type === 'panel' ? api.updatePanel(id, { name: value }) : api.renameDvr(id, value)
  );
});

btnRemoveDvr.addEventListener('click', async () => {
  const screen = currentScreen();
  if (!screen || screen.type === 'tracking') return;
  btnRemoveDvr.disabled = true;
  try {
    if (screen.type === 'panel') {
      await api.removePanel(screen.id);
    } else {
      await api.removeDvr(screen.id);
    }
    await refresh(true);
  } catch (err) {
    alert(err.message);
  } finally {
    btnRemoveDvr.disabled = false;
  }
});

btnFullscreen.addEventListener('click', () => {
  if (document.fullscreenElement) {
    document.exitFullscreen();
  } else {
    document.documentElement.requestFullscreen().catch((err) => {
      alert('Não foi possível entrar em tela cheia: ' + err.message);
    });
  }
});

// Entrar/sair da tela cheia muda quanto espaco sobra (o topo do app some,
// as bordas vao pra zero via CSS), entao precisa recalcular o tamanho dos
// tiles pra usar o espaco novo. O layout so se acomoda de verdade depois
// que o navegador termina a transicao de tela cheia, daí o pequeno atraso.
document.addEventListener('fullscreenchange', () => {
  setTimeout(applyLayout, 100);
});

function render(screens) {
  screenList = screens;

  emptyStateEl.hidden = screenList.length > 0;
  viewerEl.hidden = screenList.length === 0;

  if (screenList.length === 0) {
    destroyViewerPlayers();
    destroyTrackingMap();
    viewerGridEl.innerHTML = '';
    currentScreenId = null;
    currentScreenType = null;
    currentCameraIdsSignature = null;
    return;
  }

  if (!screenList.some((s) => s.id === currentScreenId)) {
    currentScreenId = screenList[0].id;
  }

  renderViewer();
}

// Calcula quantas colunas/linhas fazem as N cameras (aspecto 16:9) caberem
// o maior possivel dentro do espaco disponivel, sem sobrar/faltar espaco.
function bestGrid(n, width, height, ratio) {
  if (n <= 0 || width <= 0 || height <= 0) return null;
  let best = null;
  for (let cols = 1; cols <= n; cols++) {
    const rows = Math.ceil(n / cols);
    let tileW = width / cols;
    let tileH = tileW / ratio;
    if (tileH * rows > height) {
      tileH = height / rows;
      tileW = tileH * ratio;
    }
    const area = tileW * tileH;
    if (!best || area > best.area) {
      best = { cols, rows, tileW, tileH, area };
    }
  }
  return best;
}

// A screen em exibicao ocupa todo o espaco disponivel na tela e mostra
// TODAS as suas cameras de uma vez (sem paginar), do jeito que um DVR
// tradicional mostra o quadro completo.
function applyLayout() {
  const screen = currentScreen();
  if (!screen) return;

  const mainStyle = getComputedStyle(document.querySelector('main'));
  const bottomPadding = parseFloat(mainStyle.paddingBottom || '0');
  const contentTop = viewerEl.getBoundingClientRect().top;
  const headerStyle = getComputedStyle(viewerHeaderEl);
  const chromeHeight = viewerHeaderEl.offsetHeight + parseFloat(headerStyle.marginBottom || '0');

  const availableWidth = viewerEl.clientWidth;
  const availableHeight = window.innerHeight - contentTop - bottomPadding - chromeHeight;

  if (screen.type === 'tracking') {
    const mapContainer = document.getElementById('tracking-map');
    if (mapContainer && availableHeight >= 50) {
      mapContainer.style.height = `${Math.floor(availableHeight)}px`;
    }
    if (trackingMap) trackingMap.invalidateSize();
    return;
  }

  const total = screen.cameras.length || 1;

  const layout = availableWidth >= 50 && availableHeight >= 50 ? bestGrid(total, availableWidth, availableHeight, 16 / 9) : null;

  if (layout) {
    viewerGridEl.style.gridTemplateColumns = `repeat(${layout.cols}, ${Math.floor(layout.tileW)}px)`;
    viewerGridEl.style.justifyContent = 'center';
  } else {
    viewerGridEl.style.gridTemplateColumns = '';
    viewerGridEl.style.justifyContent = '';
  }
}

let resizeTimer;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(applyLayout, 150);
});

// Troca pra proxima screen sozinho de tempos em tempos (util deixando
// rodando numa TV); se o usuario acabou de trocar na mao, nao atropela.
// Liga/desliga e o intervalo vem das configuracoes (⚙ no topo).
let autoRotateTimer = null;
function startAutoRotateTimer() {
  if (autoRotateTimer) clearInterval(autoRotateTimer);
  if (!settings.autoRotate) return;

  const intervalMs = settings.rotateSeconds * 1000;
  autoRotateTimer = setInterval(() => {
    if (screenList.length <= 1) return;
    if (Date.now() - lastManualNavAt < intervalMs) return;
    const index = Math.max(0, screenList.findIndex((s) => s.id === currentScreenId));
    currentScreenId = screenList[(index + 1) % screenList.length].id;
    renderViewer();
  }, intervalMs);
}
startAutoRotateTimer();

// Troca `el` por um <input> editavel; ao confirmar, chama onSave(novoValor)
// e restaura `el` com o texto atualizado (sem re-renderizar o grid inteiro,
// pra nao interromper os videos que ja estao tocando).
function startEdit(el, currentValue, onSave, extraClass) {
  const input = document.createElement('input');
  input.type = 'text';
  input.className = extraClass ? `inline-edit-input ${extraClass}` : 'inline-edit-input';
  input.value = currentValue;
  el.replaceWith(input);
  input.focus();
  input.select();

  let done = false;
  const finish = async (save) => {
    if (done) return;
    done = true;
    const newValue = input.value.trim();
    if (save && newValue && newValue !== currentValue) {
      try {
        await onSave(newValue);
        el.textContent = newValue;
      } catch (err) {
        alert(err.message);
      }
    }
    input.replaceWith(el);
  };

  input.addEventListener('blur', () => finish(true));
  input.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') {
      ev.preventDefault();
      input.blur();
    } else if (ev.key === 'Escape') {
      ev.preventDefault();
      finish(false);
    }
  });
}

async function refresh(force) {
  const screens = await api.listScreens();
  const signature = JSON.stringify(
    screens
      .map((s) => [s.id, s.status, s.cameras.map((c) => c.id).join(',')])
      .sort((a, b) => (a[0] > b[0] ? 1 : -1))
  );
  if (!force && signature === lastSignature) return;
  lastSignature = signature;
  render(screens);
}

refresh(true);
setInterval(() => refresh(false), 15000);
