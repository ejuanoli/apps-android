# Gera o APK de release e, se o GitHub CLI (gh) estiver instalado e logado, publica a release.
# Uso: .\publicar.ps1 [-Notas "texto das novidades"]
param([string]$Notas = "")
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

$gradle = Get-Content "app\build.gradle" -Raw
$versao = [regex]::Match($gradle, "versionName\s+'([^']+)'").Groups[1].Value
if (-not $versao) { throw "versionName não encontrado em app\build.gradle" }

if (-not $env:JAVA_HOME) { Write-Warning "JAVA_HOME não definido: o Gradle usará o java do PATH." }
& .\gradlew.bat assembleRelease
if ($LASTEXITCODE -ne 0) { throw "O build falhou." }

New-Item -ItemType Directory -Force dist | Out-Null
$apk = "dist\V-Bucks-Monitor-$versao.apk"
Copy-Item "app\build\outputs\apk\release\app-release.apk" $apk -Force
Write-Host "APK pronto: $apk"

$tag = "v$versao"
if (Get-Command gh -ErrorAction SilentlyContinue) {
    if (-not $Notas) { $Notas = "V-Bucks Monitor $versao" }
    gh release create $tag $apk --title "V-Bucks Monitor $versao" --notes $Notas
    Write-Host "Release $tag publicada."
} else {
    Write-Host ""
    Write-Host "gh não encontrado. Crie a release manualmente:"
    Write-Host "  1. Abra https://github.com/ejuanoli/apps-android/releases/new"
    Write-Host "  2. Tag: $tag (só o número, sem prefixo)  |  Título: V-Bucks Monitor $versao"
    Write-Host "  3. Anexe $apk e publique."
}
