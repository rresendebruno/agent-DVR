const api = {
  async listCameras() {
    const res = await fetch('/api/cameras');
    return res.json();
  },
  async listScreens() {
    const res = await fetch('/api/screens');
    return res.json();
  },
  async reorderScreens(items) {
    const res = await fetch('/api/screens/order', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items }),
    });
    if (!res.ok && res.status !== 204) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || 'Falha ao reordenar');
    }
  },
  async createPanel(payload) {
    const res = await fetch('/api/panels', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Falha ao criar painel');
    return data;
  },
  async updatePanel(id, payload) {
    const res = await fetch(`/api/panels/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Falha ao atualizar painel');
    return data;
  },
  async removePanel(id) {
    const res = await fetch(`/api/panels/${id}`, { method: 'DELETE' });
    if (!res.ok && res.status !== 204) throw new Error('Falha ao remover painel');
  },
  async addDvr(payload) {
    const res = await fetch('/api/dvrs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Falha ao adicionar DVR');
    return data;
  },
  async removeDvr(id) {
    const res = await fetch(`/api/dvrs/${id}`, { method: 'DELETE' });
    if (!res.ok && res.status !== 204) throw new Error('Falha ao remover DVR');
  },
  async renameDvr(id, name) {
    const res = await fetch(`/api/dvrs/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name }),
    });
    if (!res.ok) throw new Error('Falha ao renomear DVR');
    return res.json();
  },
  async renameCamera(id, label) {
    const res = await fetch(`/api/cameras/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ label }),
    });
    if (!res.ok) throw new Error('Falha ao renomear camera');
    return res.json();
  },
};
