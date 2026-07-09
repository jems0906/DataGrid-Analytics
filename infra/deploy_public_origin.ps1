param(
  [Parameter(Mandatory = $false)]
  [string]$WorkspacePath = "d:\project\DataGrid Analytics",

  [Parameter(Mandatory = $false)]
  [int]$PublicHttpPort = 80
)

$ErrorActionPreference = "Stop"
Set-Location $WorkspacePath

$envPath = Join-Path $WorkspacePath ".env"
$templatePath = Join-Path $WorkspacePath ".env.production.example"

if (-not (Test-Path $envPath) -and (Test-Path $templatePath)) {
  Copy-Item -Path $templatePath -Destination $envPath
  Write-Output "Created .env from .env.production.example"
}

if (Test-Path $envPath) {
  $filtered = Get-Content -Path $envPath | Where-Object { -not $_.StartsWith("COMPOSE_PROFILES=") }
  Set-Content -Path $envPath -Value $filtered -Encoding UTF8
}

$env:PUBLIC_HTTP_PORT = [string]$PublicHttpPort
$env:COMPOSE_PROFILES = ""

Write-Output "Starting public-origin deployment stack..."
docker compose -f docker-compose.yml -f docker-compose.public.yml up -d --build --remove-orphans

Write-Output "Compose status:"
docker compose -f docker-compose.yml -f docker-compose.public.yml ps

Write-Output "Public-origin deployment completed."
Write-Output "Next manual step: create Cloudflare DNS A record to this host and enable proxy."
Write-Output ("Origin is listening on port " + $PublicHttpPort)
Write-Output ("Optional local validation: powershell -ExecutionPolicy Bypass -File .\infra\validate_public_origin.ps1 -PublicHttpPort " + $PublicHttpPort)
