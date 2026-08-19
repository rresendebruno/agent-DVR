#!/usr/bin/env bash
# Baixa a ultima release do MediaMTX para Linux (amd64) e extrai o binario
# em ./mediamtx (pasta usada pelo backend pra spawnar o processo).
set -euo pipefail

repo="bluenviron/mediamtx"
script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
dest_dir="$script_dir/../mediamtx"
tmp_dir="$dest_dir/_extract_tmp"

echo "Consultando a ultima release de $repo..."
release_json=$(curl -sSL -H "User-Agent: painel-dvr-setup" "https://api.github.com/repos/$repo/releases/latest")

asset_url=$(echo "$release_json" | grep -o '"browser_download_url": *"[^"]*linux_amd64\.tar\.gz"' | head -n1 | sed -E 's/.*"(https[^"]+)"/\1/')
tag_name=$(echo "$release_json" | grep -o '"tag_name": *"[^"]*"' | head -n1 | sed -E 's/.*"([^"]+)"$/\1/')

if [ -z "$asset_url" ]; then
  echo "Nao encontrei um asset linux_amd64.tar.gz na release mais recente." >&2
  exit 1
fi

mkdir -p "$dest_dir"
tar_path="$dest_dir/mediamtx.tar.gz"

echo "Baixando $(basename "$asset_url") ($tag_name)..."
curl -sSL -o "$tar_path" "$asset_url"

# Extrai so o binario pra uma pasta temporaria: o tar.gz vem com um
# mediamtx.yml de exemplo que nao pode sobrescrever a nossa config.
echo "Extraindo..."
mkdir -p "$tmp_dir"
tar -xzf "$tar_path" -C "$tmp_dir"
cp "$tmp_dir/mediamtx" "$dest_dir/mediamtx"
chmod +x "$dest_dir/mediamtx"
rm -rf "$tmp_dir" "$tar_path"

if [ -x "$dest_dir/mediamtx" ]; then
  echo "OK: mediamtx pronto em $dest_dir"
else
  echo "mediamtx nao apareceu apos a extracao — verifique o conteudo do tar.gz baixado." >&2
  exit 1
fi
