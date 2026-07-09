Set-Location "d:\project\DataGrid Analytics"

$apiBase = "http://localhost:8001"
$appBase = "http://localhost:5173"

$ok = $false
for ($i = 0; $i -lt 30; $i++) {
  try {
    $health = Invoke-RestMethod -Method Get -Uri "$apiBase/health"
    if ($health.status -eq "ok") {
      $ok = $true
      break
    }
  } catch {}
  Start-Sleep -Milliseconds 500
}

if (-not $ok) {
  throw "Backend is not healthy. Start stack first: docker compose up -d"
}

$user = "demo"
$password = "demo12345"
$registerBody = @{ username = $user; password = $password } | ConvertTo-Json

try {
  Invoke-RestMethod -Method Post -Uri "$apiBase/auth/register" -ContentType "application/json" -Body $registerBody | Out-Null
} catch {
  Write-Output "Register skipped (user may already exist): $user"
}

$login = Invoke-RestMethod -Method Post -Uri "$apiBase/auth/login" -ContentType "application/json" -Body $registerBody
$token = $login.access_token
$headers = @{ Authorization = "Bearer $token" }

$csvPath = "d:\project\DataGrid Analytics\infra\demo_sales.csv"
$uploadRes = curl.exe -s -X POST -H "Authorization: Bearer $token" -F "file=@$csvPath" "$apiBase/datasets/upload-csv?dataset_name=Demo%20Sales"
$dataset = $uploadRes | ConvertFrom-Json

$widgetId = "widget-1"
$layout = @(
  @{
    i = $widgetId
    x = 0
    y = 0
    w = 8
    h = 6
  }
)
$widgets = @(
  @{
    id = $widgetId
    title = "Revenue by Region"
    chartType = "bar"
    datasetId = $dataset.id
    xKey = "region"
    yKey = "revenue"
  }
)

$dashboard = Invoke-RestMethod -Method Post -Uri "$apiBase/dashboards" -Headers $headers -ContentType "application/json" -Body (@{ name = "Demo Dashboard"; layout = @(); widgets = @() } | ConvertTo-Json -Depth 6)
$updated = Invoke-RestMethod -Method Patch -Uri "$apiBase/dashboards/$($dashboard.id)" -Headers $headers -ContentType "application/json" -Body (@{ layout = $layout; widgets = $widgets } | ConvertTo-Json -Depth 10)

$shareUrl = "$appBase/?share=$($updated.share_token)"

Write-Output "demo_user=$user"
Write-Output "demo_dataset_id=$($dataset.id)"
Write-Output "demo_dashboard_id=$($updated.id)"
Write-Output "demo_share_url=$shareUrl"
