param(
  [Parameter(Mandatory = $false)]
  [string]$WorkspacePath = "d:\project\DataGrid Analytics",

  [Parameter(Mandatory = $false)]
  [int]$PublicHttpPort = 8080
)

$ErrorActionPreference = "Stop"
Set-Location $WorkspacePath

$envPath = Join-Path $WorkspacePath ".env"
if (Test-Path $envPath) {
  $filtered = Get-Content -Path $envPath | Where-Object { -not $_.StartsWith("COMPOSE_PROFILES=") }
  Set-Content -Path $envPath -Value $filtered -Encoding UTF8
}

$env:PUBLIC_HTTP_PORT = [string]$PublicHttpPort
$env:COMPOSE_PROFILES = ""

docker compose -f docker-compose.yml -f docker-compose.public.yml up -d --build --remove-orphans | Out-Null

$frontendUrl = "http://localhost:$PublicHttpPort"
$apiUrl = "$frontendUrl/api/health"

$ok = $false
for ($i = 0; $i -lt 30; $i++) {
  try {
    $health = Invoke-RestMethod -Method Get -Uri $apiUrl
    if ($health.status -eq "ok") {
      $ok = $true
      break
    }
  } catch {}
  Start-Sleep -Milliseconds 500
}

if (-not $ok) {
  throw "Backend health failed during public-origin validation."
}

$frontendStatus = (Invoke-WebRequest -UseBasicParsing $frontendUrl).StatusCode
if ($frontendStatus -ne 200) {
  throw "Frontend returned unexpected status $frontendStatus"
}

Write-Output ("frontend_status=" + $frontendStatus)
Write-Output "backend_health_via_frontend_proxy=ok"
Write-Output ("public_http_port=" + $PublicHttpPort)
