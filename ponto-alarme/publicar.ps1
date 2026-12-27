# Gera o APK do Ponto Alarme.
#   .\publicar.ps1            gera dist\Ponto-Alarme-<versão>.apk
#   .\publicar.ps1 -Release   além do APK, cria a release "ponto-v<versão>" no GitHub (precisa do GitHub CLI: gh)
# Requisitos: Node, JDK 17+ (JAVA_HOME) e Android SDK (ANDROID_HOME). A chave de assinatura fica fora do Git, em
# %USERPROFILE%\.ponto-alarme\keystore.properties; sem ela o build de release usa a chave debug (só para testes).
param([switch]$Release, [string]$Notas = "")
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

$cfg = Get-Content "app.json" -Raw | ConvertFrom-Json
$versao = $cfg.expo.version
$env:NODE_ENV = "production"

if (-not (Test-Path "$env:USERPROFILE\.ponto-alarme\keystore.properties")) {
    Write-Warning "Sem chave de assinatura em ~\.ponto-alarme: o build usará a chave debug. Um APK assim não atualiza por cima de um instalado com a chave própria."
}

# Gera a pasta android a partir do app.json e dos plugins (ela não vai para o Git).
npx expo prebuild -p android --clean --no-install
if ($LASTEXITCODE -ne 0) { throw "O prebuild falhou." }
if ($env:ANDROID_HOME) { "sdk.dir=$($env:ANDROID_HOME -replace '\\','/')" | Set-Content "android\local.properties" -Encoding ascii }

Push-Location android
try {
    & .\gradlew.bat assembleRelease "-PreactNativeArchitectures=arm64-v8a,armeabi-v7a"
    if ($LASTEXITCODE -ne 0) { throw "O build falhou." }
} finally { Pop-Location }

New-Item -ItemType Directory -Force dist | Out-Null
$apk = "dist\Ponto-Alarme-$versao.apk"
Copy-Item "android\app\build\outputs\apk\release\app-release.apk" $apk -Force
Write-Host "Pronto: $apk"

if ($Release) {
    $tag = "ponto-v$versao"
    if (-not (Get-Command gh -ErrorAction SilentlyContinue)) { throw "GitHub CLI (gh) não encontrado." }
    if (-not $Notas) { $Notas = "Ponto Alarme $versao" }
    # --latest=false: a release "mais recente" do repositório continua sendo a do V-Bucks Monitor.
    gh release create $tag $apk --repo ejuanoli/apps-android --title "Ponto Alarme $versao" --notes $Notas --latest=false
}
