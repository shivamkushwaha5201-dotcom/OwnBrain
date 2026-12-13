param([Parameter(Mandatory=$true)][string]$OutputDir)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$repo = (Resolve-Path "$PSScriptRoot/../..").Path
$build = Join-Path $OutputDir 'build'
$package = Join-Path $build 'OwnBrain'
$native = Join-Path $package 'resources/ownbrain'
$bin = Join-Path $native 'bin'
New-Item -ItemType Directory -Path $build,$package,$native,$bin -Force | Out-Null
$env:PUPPETEER_SKIP_DOWNLOAD = 'true'
$env:CHECKPOINT_DISABLE = '1'

function Run([scriptblock]$Command) {
  & $Command
  if ($LASTEXITCODE -ne 0) { throw "Command failed with exit code ${LASTEXITCODE}: $Command" }
}
function Archive($url, $file, $hash) {
  Run { curl.exe --fail --location --retry 3 --silent --show-error $url -o $file }
  if ((Get-FileHash $file -Algorithm SHA256).Hash -ine $hash) { throw "SHA-256 mismatch for $file" }
}
function Mirror($source, $target, $extra) {
  robocopy $source $target /E /R:1 /W:1 /NFL /NDL /NJH /NJS /NP @extra
  if ($LASTEXITCODE -ge 8) { throw "Copy failed: $source" }
}

$electron = 'v45.7.0'
$electronZip = Join-Path $build 'electron.zip'
Archive "https://github.com/electron/electron/releases/download/$electron/electron-$electron-win32-x64.zip" $electronZip '911cf1d9f6f0af55971f53a3e316b5c22706eaba6c54095f976446932c3cfd82'
Expand-Archive $electronZip -DestinationPath $package -Force
Rename-Item "$package/electron.exe" 'OwnBrain.exe'
$llama = 'b13171'
$llamaZip = Join-Path $build 'llama.zip'
Archive "https://github.com/ggml-org/llama.cpp/releases/download/$llama/llama-$llama-bin-win-cpu-x64.zip" $llamaZip '5d91f747a77f5418ba825ec7f6b7a51c31fdbada720a51ad6ba3c3982525fbef'
Expand-Archive $llamaZip -DestinationPath "$build/llama" -Force
$llamaServer = Get-ChildItem "$build/llama" -Filter 'llama-server.exe' -Recurse -File | Select-Object -First 1
if (!$llamaServer) { throw 'llama-server.exe missing from the runtime archive.' }
Copy-Item $llamaServer.FullName "$bin/llama-server.exe"
Get-ChildItem $llamaServer.DirectoryName -Filter '*.dll' -File | Copy-Item -Destination $bin
Copy-Item (Get-Command node.exe).Source "$bin/node.exe"

$vswhere = "${env:ProgramFiles(x86)}/Microsoft Visual Studio/Installer/vswhere.exe"
$vs = & $vswhere -latest -products '*' -property installationPath
$crt = Get-ChildItem "$vs/VC/Redist/MSVC" -Recurse -Directory -Filter 'Microsoft.VC143.CRT' |
  Where-Object { $_.Parent.Name -eq 'x64' } | Sort-Object FullName -Descending | Select-Object -First 1
if (!$crt) { throw 'x64 Visual C++ redistributable files are missing from the build runner.' }
Copy-Item "$($crt.FullName)/*.dll" $bin

foreach ($component in 'server','collector','frontend') {
  Push-Location (Join-Path $repo $component)
  try { Run { yarn install --frozen-lockfile --non-interactive --network-timeout 240000 } }
  finally { Pop-Location }
}
Push-Location "$repo/server"
try { Run { node node_modules/prisma/build/index.js generate } } finally { Pop-Location }
Push-Location "$repo/frontend"
try {
  $env:VITE_API_BASE = '/api'
  $env:NODE_OPTIONS = '--max-old-space-size=6144'
  Run { yarn build }
} finally {
  Remove-Item Env:NODE_OPTIONS -ErrorAction SilentlyContinue
  Pop-Location
}
foreach ($component in 'server','collector') {
  $source = Join-Path $repo $component
  $dest = Join-Path $native $component
  Mirror $source $dest @('/XD', "$source/storage", "$source/hotdir", "$source/node_modules", "$source/__tests__", "$source/public", '/XF','.env*','*.log')
  Mirror "$source/node_modules" "$dest/node_modules" @('/XD',"$source/node_modules/flow-bin",'/XF','.yarn-integrity','*.log')
}
Mirror "$repo/frontend/dist" "$native/server/public" @()
Copy-Item "$repo/desktop/macos/bootstrap.cjs","$repo/local-only.cjs" $native
Copy-Item "$repo/frontend/public/ownbrain.png" "$native/logo.png"
New-Item -ItemType Directory "$package/resources/app","$native/licenses" -Force | Out-Null
Copy-Item "$PSScriptRoot/main.cjs","$PSScriptRoot/startup.html","$PSScriptRoot/package.json" "$package/resources/app"
Copy-Item "$repo/LICENSE","$repo/THIRD_PARTY_NOTICES.md","$PSScriptRoot/README.md" "$native/licenses"
Run { curl.exe -fsSL 'https://raw.githubusercontent.com/ggml-org/llama.cpp/b13171/LICENSE' -o "$native/licenses/llama-LICENSE.txt" }
$nodeVersion = & node -p process.version
Run { curl.exe -fsSL "https://raw.githubusercontent.com/nodejs/node/$nodeVersion/LICENSE" -o "$native/licenses/node-LICENSE.txt" }
if (Get-ChildItem $native -Recurse -File | Where-Object { $_.Name -match '^(\.env|ipc-.*\.pem)$|\.(gguf|db|sqlite|sqlite3)(-|$)' } | Select-Object -First 1) {
  throw 'Unexpected private runtime file or model weights in installer staging.'
}

# ICO with a PNG-compressed image. The icon is also used for the setup executable.
$png = [IO.File]::ReadAllBytes("$native/logo.png")
$ico = Join-Path $build 'OwnBrain.ico'
$writer = [IO.BinaryWriter]::new([IO.File]::Create($ico))
try {
  $writer.Write([uint16]0); $writer.Write([uint16]1); $writer.Write([uint16]1)
  $writer.Write([byte]192); $writer.Write([byte]192); $writer.Write([byte]0); $writer.Write([byte]0)
  $writer.Write([uint16]1); $writer.Write([uint16]32)
  $writer.Write([uint32]$png.Length); $writer.Write([uint32]22); $writer.Write($png)
} finally { $writer.Dispose() }
$nsis = "${env:ProgramFiles(x86)}/NSIS/makensis.exe"
if (!(Test-Path $nsis)) {
  Run { choco install nsis --yes --no-progress }
}
$out = Join-Path $OutputDir 'OwnBrain-v0.3.0-alpha-windows-x64-setup.exe'
Run { & $nsis "/DPAYLOAD=$package" "/DOUTPUT=$out" "/DICON=$ico" "$PSScriptRoot/installer.nsi" }
Write-Host "Installer: $out"
exit 0
