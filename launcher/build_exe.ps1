$ErrorActionPreference = "Stop"

$repoRoot = Split-Path -Parent $PSScriptRoot
$makeIconScript = Join-Path $PSScriptRoot "make_icon.ps1"
$iconPath = Join-Path $PSScriptRoot "icon.ico"
$sourcePath = Join-Path $PSScriptRoot "LanguageGamesLauncher.cs"
$outExe = Join-Path $repoRoot "Language Games.exe"

Write-Host "Generating icon..."
& $makeIconScript
if (-not (Test-Path $iconPath)) {
    throw "make_icon.ps1 did not produce $iconPath"
}

$cscPath = Get-ChildItem "C:\Windows\Microsoft.NET\Framework64\v4.0*\csc.exe" -ErrorAction SilentlyContinue |
    Sort-Object FullName -Descending |
    Select-Object -First 1 -ExpandProperty FullName

if (-not $cscPath) {
    throw "Could not find .NET Framework v4.0 csc.exe"
}

Write-Host "Compiling with $cscPath..."
& $cscPath `
    /nologo `
    /optimize+ `
    /platform:anycpu `
    /target:winexe `
    "/win32icon:$iconPath" `
    "/out:$outExe" `
    /reference:System.Windows.Forms.dll `
    /reference:System.Drawing.dll `
    "$sourcePath"

if ($LASTEXITCODE -ne 0) {
    throw "csc.exe failed with exit code $LASTEXITCODE"
}

$info = Get-Item $outExe
Write-Host ("Built {0} ({1} bytes)" -f $info.FullName, $info.Length)
