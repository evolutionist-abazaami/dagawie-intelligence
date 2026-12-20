# Wakes the GitHub Codespace that hosts the satellite analysis service,
# makes sure the API is running, and keeps its port public.
# Run before a demo:  powershell -ExecutionPolicy Bypass -File start-satellite-service.ps1
# Requires the GitHub CLI (gh) logged in with the "codespace" scope.

$ErrorActionPreference = "Stop"
$codespace = "literate-goldfish-q7g7q9xqq6r29wvg"
$url = "https://$codespace-8080.app.github.dev"

Write-Host "Waking codespace $codespace and starting the service (this can take a minute)..."
$started = $false
for ($attempt = 1; $attempt -le 3 -and -not $started; $attempt++) {
    gh codespace ssh -c $codespace -- "bash /workspaces/dagawie-satellite-api/.devcontainer/start-service.sh"
    if ($LASTEXITCODE -eq 0) { $started = $true } else { Write-Host "Attempt $attempt failed; retrying..."; Start-Sleep -Seconds 10 }
}
if (-not $started) { throw "Could not start the service inside the codespace." }

gh codespace ports visibility 8080:public -c $codespace | Out-Null

for ($i = 0; $i -lt 10; $i++) {
    try {
        $health = Invoke-RestMethod -Uri "$url/healthz" -TimeoutSec 20
        if ($health.status -eq "ok") {
            Write-Host "Satellite service is up at $url"
            Write-Host "It stays up while in use and stops after 4 hours idle; rerun this script to wake it."
            exit 0
        }
    } catch { Start-Sleep -Seconds 5 }
}
throw "The service did not respond at $url/healthz."
