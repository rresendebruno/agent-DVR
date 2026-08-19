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

2. Baixe o binário do MediaMTX para Windows (uma vez só):

   ```
   powershell -ExecutionPolicy Bypass -File scripts/download-mediamtx.ps1
   ```

   Isso baixa a última release e extrai `mediamtx.exe` em `mediamtx/`.

3. Suba o servidor:

   ```
   npm start
   ```

   Ele já sobe o Express e spawna o MediaMTX junto.

4. Abra `http://localhost:3000`, clique em **+ Adicionar DVR**, informe IP / porta ONVIF / usuário / senha. As câmeras aparecem automaticamente no grid.

## Notas

- Porta ONVIF: varia por fabricante/firmware (comum: 80, 8000 ou 8899). Se a conexão falhar, tente outra porta.
- O painel reconecta automaticamente (`sourceOnDemand`) — se ninguém estiver olhando uma câmera, o MediaMTX não fica consumindo canal RTSP do DVR à toa (a maioria dos DVRs limita conexões simultâneas por canal).
- Para redescobrir canais de um DVR já cadastrado (ex.: DVR trocou de canal), use `POST /api/dvrs/:id/rescan`.
- Áudio, PTZ, gravação e autenticação de usuários ficam fora de escopo por enquanto.
