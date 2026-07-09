param(
  [Parameter(Mandatory = $false)]
  [string]$TunnelToken,

  [Parameter(Mandatory = $false)]
  [string]$WorkspacePath = "d:\project\DataGrid Analytics"
)

$ErrorActionPreference = "Stop"

function Set-Or-AddEnvValue {
  param(
    [string]$FilePath,
    [string]$Key,
    [string]$Value
  )

  $prefix = "$Key="
  $lines = @()
  if (Test-Path $FilePath) {
    $lines = Get-Content -Path $FilePath
  }

  $updated = $false
  for ($i = 0; $i -lt $lines.Count; $i++) {
    if ($lines[$i].StartsWith($prefix)) {
      $lines[$i] = "$prefix$Value"
      $updated = $true
      break
    }
  }

  if (-not $updated) {
    $lines += "$prefix$Value"
  }

  Set-Content -Path $FilePath -Value $lines -Encoding UTF8
}

Set-Location $WorkspacePath

$envPath = Join-Path $WorkspacePath ".env"
$productionTemplate = Join-Path $WorkspacePath ".env.production.example"

if (-not (Test-Path $envPath)) {
  if (Test-Path $productionTemplate) {
    Copy-Item -Path $productionTemplate -Destination $envPath
  } else {
    New-Item -Path $envPath -ItemType File | Out-Null
  }
}

if (-not $TunnelToken) {
  $TunnelToken = [Environment]::GetEnvironmentVariable("CF_TUNNEL_TOKEN", "Process")
}
if (-not $TunnelToken) {
  $TunnelToken = [Environment]::GetEnvironmentVariable("CF_TUNNEL_TOKEN", "User")
}
if (-not $TunnelToken) {
  $TunnelToken = [Environment]::GetEnvironmentVariable("CF_TUNNEL_TOKEN", "Machine")
}

if (-not $TunnelToken) {
  $secureToken = Read-Host -Prompt "Enter Cloudflare Tunnel Token" -AsSecureString
  if ($secureToken) {
    $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secureToken)
    try {
      $TunnelToken = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr)
    } finally {
      [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
    }
  }
}

if (-not $TunnelToken) {
  throw "Missing tunnel token. Provide -TunnelToken, set CF_TUNNEL_TOKEN, or enter it when prompted."
}

Set-Or-AddEnvValue -FilePath $envPath -Key "CF_TUNNEL_TOKEN" -Value $TunnelToken

# Ensure production-ish profile defaults remain explicit.
Set-Or-AddEnvValue -FilePath $envPath -Key "COMPOSE_PROFILES" -Value "cloudflare"

Write-Output "Starting cloudflare profile services..."
docker compose --profile cloudflare up -d

Write-Output "Validating cloudflared container state..."
$psOutput = docker compose ps cloudflared
Write-Output $psOutput

Write-Output "Tunnel configuration completed."
