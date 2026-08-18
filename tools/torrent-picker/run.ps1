param([switch]$SetupOnly)

$ErrorActionPreference = 'Stop'
$pickerRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$runtimeRoot = Join-Path $pickerRoot '.venv'
$pythonPath = Join-Path $runtimeRoot 'Scripts\python.exe'
$configTemplate = Join-Path $pickerRoot 'config.example.json'
$configPath = Join-Path $pickerRoot 'config.json'

try {
  if (-not (Test-Path -LiteralPath $configPath)) {
    if (-not (Test-Path -LiteralPath $configTemplate)) {
      throw 'config.example.json non trovato.'
    }
    Copy-Item -LiteralPath $configTemplate -Destination $configPath
    Write-Host "Creato: $configPath" -ForegroundColor Green
  }

  if (-not (Test-Path -LiteralPath $pythonPath)) {
    py -3 -m venv $runtimeRoot
    if ($LASTEXITCODE -ne 0 -or -not (Test-Path -LiteralPath $pythonPath)) {
      throw 'Creazione dell’ambiente Python non riuscita.'
    }
  }

  # La verifica restituisce sempre exit code 0, evitando che ErrorActionPreference
  # interrompa il primo avvio quando requests non è ancora installato.
  $hasRequests = & $pythonPath -c "import importlib.util; print('yes' if importlib.util.find_spec('requests') else 'no')"
  if (($hasRequests | Select-Object -Last 1).Trim() -ne 'yes') {
    Write-Host 'Installo la dipendenza requests nell’ambiente isolato…' -ForegroundColor Cyan
    & $pythonPath -m pip install --disable-pip-version-check -r (Join-Path $pickerRoot 'requirements.txt')
    if ($LASTEXITCODE -ne 0) { throw 'Installazione di requests non riuscita.' }
  }

  if ($SetupOnly) {
    Write-Host 'Configurazione iniziale completata.' -ForegroundColor Green
    return
  }

  & $pythonPath (Join-Path $pickerRoot 'torrent_batch_v2.py')
  if ($LASTEXITCODE -ne 0) { throw "Torrent Picker terminato con codice $LASTEXITCODE." }
} catch {
  Write-Host "ERRORE: $($_.Exception.Message)" -ForegroundColor Red
  Write-Host 'Correggi il problema indicato e avvia nuovamente run.ps1.' -ForegroundColor Yellow
  exit 1
}
