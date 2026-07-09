Set-Location "d:\project\DataGrid Analytics"

docker compose up -d | Out-Null

$ok = $false
for ($i = 0; $i -lt 30; $i++) {
  try {
    $h = Invoke-RestMethod -Method Get -Uri "http://localhost:8001/health"
    if ($h.status -eq "ok") {
      $ok = $true
      break
    }
  } catch {}
  Start-Sleep -Milliseconds 400
}

if (-not $ok) {
  throw "backend not healthy"
}

$frontendCode = (Invoke-WebRequest -UseBasicParsing "http://localhost:5173").StatusCode

$u = "fullsmoke" + [int](Get-Random -Minimum 1000 -Maximum 9999)
$pw = "demo12345"
$body = @{ username = $u; password = $pw } | ConvertTo-Json
Invoke-RestMethod -Method Post -Uri "http://localhost:8001/auth/register" -ContentType "application/json" -Body $body | Out-Null
$login = Invoke-RestMethod -Method Post -Uri "http://localhost:8001/auth/login" -ContentType "application/json" -Body $body
$headers = @{ Authorization = "Bearer " + $login.access_token }

$tmpCsv = Join-Path $env:TEMP ("dg-smoke-" + [guid]::NewGuid().ToString() + ".csv")
[System.IO.File]::WriteAllText($tmpCsv, "region,product,sales`nEast,A,100`nWest,A,120`nEast,B,90`nWest,B,110`n")

$uploadRes = curl.exe -s -X POST -H "Authorization: Bearer $($login.access_token)" -F "file=@$tmpCsv" "http://localhost:8001/datasets/upload-csv?dataset_name=smoke-sales"
$uploaded = $uploadRes | ConvertFrom-Json
$dataset = Invoke-RestMethod -Method Get -Uri ("http://localhost:8001/datasets/" + $uploaded.id) -Headers $headers

$pivotBody = @{ index = "region"; values = "sales"; aggfunc = "sum" } | ConvertTo-Json
$pivot = Invoke-RestMethod -Method Post -Uri ("http://localhost:8001/datasets/" + $uploaded.id + "/pivot") -Headers $headers -ContentType "application/json" -Body $pivotBody

$dash = Invoke-RestMethod -Method Post -Uri "http://localhost:8001/dashboards" -Headers $headers -ContentType "application/json" -Body (@{ name = "Smoke Dashboard"; layout = @(); widgets = @() } | ConvertTo-Json -Depth 5)
$shared = Invoke-RestMethod -Method Get -Uri ("http://localhost:8001/dashboards/shared/" + $dash.share_token)

$connBody = @{ name = "smoke-conn"; type = "postgresql"; config = @{ type = "postgresql"; host = "db"; port = 5432; username = "postgres"; password = "postgres"; database = "datagrid" } } | ConvertTo-Json -Depth 5
$conn = Invoke-RestMethod -Method Post -Uri "http://localhost:8001/connections" -Headers $headers -ContentType "application/json" -Body $connBody

$previewBody = @{ connection_id = $conn.id; sql = "SELECT 1 AS value" } | ConvertTo-Json
$p1 = Invoke-RestMethod -Method Post -Uri "http://localhost:8001/connections/preview" -Headers $headers -ContentType "application/json" -Body $previewBody
$p2 = Invoke-RestMethod -Method Post -Uri "http://localhost:8001/connections/preview" -Headers $headers -ContentType "application/json" -Body $previewBody

Invoke-RestMethod -Method Post -Uri "http://localhost:8001/analytics/events" -Headers $headers -ContentType "application/json" -Body (@{ event_name = "full_stack_smoke"; payload = @{ source = "terminal" } } | ConvertTo-Json -Depth 5) | Out-Null
$summary = Invoke-RestMethod -Method Get -Uri "http://localhost:8001/analytics/summary?hours=24" -Headers $headers

Write-Output ("frontend_status=" + $frontendCode)
Write-Output ("auth_token_present=" + [string]([bool]$login.access_token))
Write-Output ("dataset_rows=" + $dataset.rows.Count)
Write-Output ("pivot_records=" + $pivot.records.Count)
Write-Output ("shared_dashboard_name=" + $shared.name)
Write-Output ("preview1_cached=" + $p1.cached)
Write-Output ("preview2_cached=" + $p2.cached)
Write-Output ("analytics_total_events=" + $summary.total_events)

Remove-Item $tmpCsv -ErrorAction SilentlyContinue
