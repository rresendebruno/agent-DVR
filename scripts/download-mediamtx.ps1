# Baixa a ultima release do MediaMTX para Windows e extrai o mediamtx.exe
# em ./mediamtx (pasta usada pelo backend para spawnar o processo).

$ErrorActionPreference = 'Stop'

$repo = 'bluenviron/mediamtx'
$destDir = Join-Path $PSScriptRoot '..\mediamtx'
$zipPath = Join-Path $destDir 'mediamtx.zip'

Write-Host "Consultando a ultima release de $repo..."
$release = Invoke-RestMethod -Uri "https://api.github.com/repos/$repo/releases/latest" -Headers @{ 'User-Agent' = 'painel-dvr-setup' }

$asset = $release.assets | Where-Object { $_.name -match 'windows_amd64\.zip$' } | Select-Object -First 1
if (-not $asset) {
    throw "Nao encontrei um asset windows_amd64.zip na release $($release.tag_name)."
}

New-Item -ItemType Directory -Force -Path $destDir | Out-Null

Write-Host "Baixando $($asset.name) ($($release.tag_name))..."
Invoke-WebRequest -Uri $asset.browser_download_url -OutFile $zipPath

# Extrai so o mediamtx.exe para uma pasta temporaria: o zip da release vem
# com um mediamtx.yml de exemplo que nao pode sobrescrever a nossa config.
Write-Host 'Extraindo...'
$tmpDir = Join-Path $destDir '_extract_tmp'
Expand-Archive -Path $zipPath -DestinationPath $tmpDir -Force
Copy-Item (Join-Path $tmpDir 'mediamtx.exe') (Join-Path $destDir 'mediamtx.exe') -Force
Remove-Item $tmpDir -Recurse -Force
Remove-Item $zipPath

if (Test-Path (Join-Path $destDir 'mediamtx.exe')) {
    Write-Host "OK: mediamtx.exe pronto em $destDir"
} else {
    throw 'mediamtx.exe nao apareceu apos a extracao — verifique o conteudo do zip baixado.'
}
