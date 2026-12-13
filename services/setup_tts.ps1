$ErrorActionPreference = "Stop"

$servicesDir = $PSScriptRoot
$venvDir = Join-Path $servicesDir "venv"
$venvPy = Join-Path $venvDir "Scripts\python.exe"

if (-not (Test-Path $venvPy)) {
    Write-Host "Creating Python virtual environment in $venvDir..."
    $py312 = "C:\Python312\python.exe"
    if (Test-Path $py312) {
        & $py312 -m venv $venvDir
    } else {
        python -m venv $venvDir
    }
    if ($LASTEXITCODE -ne 0) { throw "Failed to create venv" }
}

Write-Host "Installing EGTTS dependencies into $venvDir..."
& $venvPy -m pip install --upgrade pip
& $venvPy -m pip install torch==2.5.1 torchaudio==2.5.1 --index-url https://download.pytorch.org/whl/cu121
& $venvPy -m pip install fastapi "uvicorn[standard]" soundfile psutil six "transformers>=4.57,<5.0" coqui-tts --no-deps
& $venvPy -m pip install fastapi "uvicorn[standard]" soundfile psutil six "transformers>=4.57,<5.0" coqui-tts

Write-Host "Verifying EGTTS imports..."
& $venvPy -c "import torch, torchaudio, fastapi, uvicorn, soundfile, transformers; from TTS.tts.configs.xtts_config import XttsConfig; from TTS.tts.models.xtts import Xtts; print('Ready! torch:', torch.__version__, 'cuda:', torch.cuda.is_available())"
