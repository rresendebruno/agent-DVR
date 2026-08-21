# Painel de Câmeras (Intelbras/Hikvision via ONVIF)

Painel web leve, somente para **visualização** (sem áudio, sem PTZ, sem gravação). Você cadastra um DVR só pelo IP (+ porta ONVIF, usuário e senha), o sistema descobre todos os canais/câmeras automaticamente via ONVIF e monta um grid com todas elas.

## Como funciona

- O backend (Node/Express) fala ONVIF com o DVR para descobrir os canais e a URI RTSP de cada um.
- Como navegador não toca RTSP direto, o [MediaMTX](https://github.com/bluenviron/mediamtx) roda localmente e converte cada câmera para HLS sob demanda (só puxa do DVR quando alguém está de fato vendo aquele tile).
- O frontend é uma página única (sem build) que mostra o grid e toca cada câmera com `hls.js`.

## Instalação

1. Instale as dependências:

   ```
   npm install
   ```

2. Baixe o binário do MediaMTX (uma vez só):

   No Windows:
   ```
   powershell -ExecutionPolicy Bypass -File scripts/download-mediamtx.ps1
   ```

   No Linux:
   ```
   bash scripts/download-mediamtx.sh
   ```

   Isso baixa a última release e extrai o binário do MediaMTX em `mediamtx/`.

3. Suba o servidor:

   ```
   npm start
   ```

   Ele já sobe o Express e spawna o MediaMTX junto.

4. Abra `http://localhost:3000`, clique em **+ Adicionar DVR**, informe IP / porta ONVIF / usuário / senha. As câmeras aparecem automaticamente no grid.

## Rastreamento de frota (Rastrek, opcional)

Se você tiver uma chave de integração da [Rastrek](https://painel.rastrek.com.br), o painel mostra um mapa ao vivo
com a frota como mais uma tela na navegação (‹ ›), junto dos DVRs.

1. Copie `.env.example` para `.env`.
2. Preencha `RASTREK_API_KEY` com a chave de integração.
3. Reinicie o servidor.

Sem essa variável configurada, a tela de rastreamento simplesmente não aparece — o resto do painel funciona normal.
O mapa usa tiles do OpenStreetMap, então precisa de acesso à internet (além do acesso à rede/VPN dos DVRs).

## Rodar automaticamente no boot (Linux, systemd)

1. Copie o projeto pra máquina que vai rodar 24/7 (ex: `/home/painel/agent-DVR`) e rode os passos de instalação acima nela.
2. Copie o service de exemplo e ajuste `User` e `WorkingDirectory` pro seu caso:
   ```
   sudo cp scripts/painel-dvr.service /etc/systemd/system/painel-dvr.service
   sudo nano /etc/systemd/system/painel-dvr.service
   ```
3. Habilite e suba:
   ```
   sudo systemctl daemon-reload
   sudo systemctl enable --now painel-dvr
   ```
4. Acompanhar logs: `journalctl -u painel-dvr -f`. Reiniciar depois de alguma mudança: `sudo systemctl restart painel-dvr`.

## Notas

- Porta ONVIF: varia por fabricante/firmware (comum: 80, 8000 ou 8899). Se a conexão falhar, tente outra porta.
- O painel reconecta automaticamente (`sourceOnDemand`) — se ninguém estiver olhando uma câmera, o MediaMTX não fica consumindo canal RTSP do DVR à toa (a maioria dos DVRs limita conexões simultâneas por canal).
- Para redescobrir canais de um DVR já cadastrado (ex.: DVR trocou de canal), use `POST /api/dvrs/:id/rescan`.
- Áudio, PTZ, gravação e autenticação de usuários ficam fora de escopo por enquanto.
