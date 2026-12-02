$ErrorActionPreference = 'Stop'

$scriptRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$publisherRoot = Split-Path -Parent $scriptRoot
$url = 'http://localhost:5678'
$n8nCommand = Join-Path $env:APPDATA 'npm\n8n.cmd'
$tempRoot = Join-Path $scriptRoot 'temp\local-subtitles'
New-Item -ItemType Directory -Path $tempRoot -Force | Out-Null
$env:NODE_OPTIONS = '--use-system-ca'
$env:NODES_EXCLUDE = '[]'
$env:N8N_BLOCK_ENV_ACCESS_IN_NODE = 'false'
$env:N8N_PROJECT_ROOT = $scriptRoot
$env:PUBLISHER_PROJECT_ROOT = $publisherRoot
$env:N8N_RESTRICT_FILE_ACCESS_TO = $tempRoot
# n8n validates this as a positive 32-bit integer; use its maximum to avoid a practical caption wait ceiling.
$env:N8N_ENGINE_WEBHOOK_RESPONSE_TIMEOUT = '2147483647'
# Load integration settings from the Windows User environment before spawning n8n.
foreach ($name in @('N8N_LARK_APP_ID', 'N8N_LARK_APP_SECRET', 'N8N_LARK_BASE_TOKEN', 'N8N_LARK_TABLE_ID', 'N8N_LARK_VIDEO_FIELD_ID', 'N8N_LARK_CAPTION_FIELD_ID', 'N8N_LARK_TITLE_FIELD_ID', 'N8N_LARK_SCRIPT_FIELD_ID', 'N8N_LARK_ACTOR_FIELD_ID', 'N8N_LARK_TAGS_FIELD_ID', 'N8N_LARK_SYNC_STATUS_FIELD_ID', 'N8N_LARK_SCHEDULE_ID_FIELD_ID', 'N8N_LARK_ORIGIN_FIELD_ID', 'N8N_LARK_ERROR_FIELD_ID', 'N8N_LARK_SYNCED_AT_FIELD_ID', 'N8N_LARK_PUBLISH_AT_FIELD_ID', 'N8N_LARK_SYNC_DETAIL_FIELD_ID', 'N8N_LARK_SYNC_BEFORE_FIELD_ID', 'N8N_LARK_SYNC_AFTER_FIELD_ID', 'N8N_LARK_PLATFORM_FIELD_ID', 'N8N_LARK_BRIDGE_SECRET', 'N8N_DRIVE_LARK_HOST', 'N8N_DRIVE_PUBLISHER_URL', 'N8N_DRIVE_PROCESS_MODE', 'N8N_DRIVE_CLASSIFIER_MODEL', 'N8N_DRIVE_BASE_TOKEN', 'N8N_DRIVE_TABLE_ID', 'N8N_DRIVE_ROOT_FOLDER_TOKEN', 'N8N_DRIVE_PENDING_FOLDER_TOKEN', 'N8N_DRIVE_COMPANY_FOLDER_TOKEN', 'N8N_DRIVE_PERSONAL_FOLDER_TOKEN', 'N8N_DRIVE_REVIEW_FOLDER_TOKEN', 'N8N_DRIVE_TOFU_FOLDER_TOKEN', 'N8N_DRIVE_CONVERSION_FOLDER_TOKEN', 'N8N_DRIVE_TESTIMONY_FOLDER_TOKEN', 'N8N_DRIVE_ACCESSORIES_FOLDER_TOKEN', 'N8N_DRIVE_EDUCATIONAL_FOLDER_TOKEN', 'N8N_DRIVE_COMPARISON_FOLDER_TOKEN', 'N8N_DRIVE_BEAUTY_SHOT_FOLDER_TOKEN', 'N8N_DRIVE_POSTED_FOLDER_TOKEN', 'N8N_DRIVE_TITLE_FIELD_ID', 'N8N_DRIVE_LINK_FIELD_ID', 'N8N_DRIVE_FOLDER_FIELD_ID', 'N8N_DRIVE_FOLDER_PATH_FIELD_ID', 'N8N_DRIVE_STATUS_FIELD_ID', 'N8N_DRIVE_THEME_FIELD_ID', 'N8N_DRIVE_EXPLANATION_FIELD_ID', 'N8N_DRIVE_MOTOR_MODEL_FIELD_ID', 'N8N_DRIVE_FILE_TOKEN_FIELD_ID', 'N8N_DRIVE_SOURCE_HASH_FIELD_ID', 'N8N_DRIVE_AUTOMATION_STATUS_FIELD_ID', 'N8N_DRIVE_LAST_ERROR_FIELD_ID', 'N8N_DRIVE_CAPTION_FIELD_ID', 'N8N_DRIVE_SCRIPT_FIELD_ID', 'N8N_DRIVE_TAGS_FIELD_ID', 'N8N_DRIVE_ACTOR_FIELD_ID', 'N8N_DRIVE_AI_CONFIDENCE_FIELD_ID', 'N8N_DRIVE_PROCESSED_AT_FIELD_ID')) {
    $value = [Environment]::GetEnvironmentVariable($name, 'User')
    if ($null -ne $value) { Set-Item -Path ("Env:{0}" -f $name) -Value $value }
}
# Keep the bridge's non-secret video limit aligned with the Publisher .env when it is not set in the User environment.
if ([string]::IsNullOrWhiteSpace($env:PUBLISHER_MAX_VIDEO_MB)) {
    $publisherEnvFile = Join-Path $publisherRoot '.env'
    if (Test-Path -LiteralPath $publisherEnvFile) {
        $limitLine = Select-String -LiteralPath $publisherEnvFile -Pattern '^\s*PUBLISHER_MAX_VIDEO_MB\s*=\s*(.+?)\s*$' | Select-Object -First 1
        if ($limitLine) {
            $value = $limitLine.Matches[0].Groups[1].Value.Trim().Trim('"').Trim("'")
            if ($value -match '^\d+$') { $env:PUBLISHER_MAX_VIDEO_MB = $value }
        }
    }
}

function Test-N8nReady {
    try {
        $response = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 2
        return $response.StatusCode -ge 200 -and $response.StatusCode -lt 500
    } catch {
        return $false
    }
}

function Get-ProjectN8nProcessIds {
    $listenerIds = @(Get-NetTCPConnection -LocalPort 5678 -State Listen -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique)
    $ids = [System.Collections.Generic.HashSet[int]]::new()
    foreach ($listenerId in $listenerIds) {
        $process = Get-CimInstance Win32_Process -Filter "ProcessId = $listenerId" -ErrorAction SilentlyContinue
        if (-not $process -or $process.CommandLine -notmatch '(?i)(^|[\\/ ])n8n(?:\.cmd)?([\\" ]|$)') { continue }
        [void]$ids.Add([int]$process.ProcessId)
        if ($process.ParentProcessId) {
            $parent = Get-CimInstance Win32_Process -Filter "ProcessId = $($process.ParentProcessId)" -ErrorAction SilentlyContinue
            if ($parent -and $parent.CommandLine -match '(?i)n8n(?:\.cmd)?') { [void]$ids.Add([int]$parent.ProcessId) }
        }
    }
    return @($ids | ForEach-Object { $_ })
}

function Stop-ProjectN8n {
    foreach ($processId in @(Get-ProjectN8nProcessIds)) {
        Stop-Process -Id $processId -Force -ErrorAction SilentlyContinue
    }
    for ($attempt = 0; $attempt -lt 15 -and (Test-N8nReady); $attempt++) {
        Start-Sleep -Milliseconds 250
    }
    if (Test-N8nReady) { throw 'Unable to stop the n8n process listening on port 5678.' }
}

if (Test-N8nReady) { Stop-ProjectN8n }

# Always start a fresh process so file access uses this project's allowlist.
Start-Process -FilePath $n8nCommand -WorkingDirectory $scriptRoot -WindowStyle Hidden

$ready = $false
for ($attempt = 0; $attempt -lt 60 -and -not $ready; $attempt++) {
    Start-Sleep -Seconds 1
    $ready = Test-N8nReady
}
if (-not $ready) { throw 'n8n did not become ready within 60 seconds.' }

Start-Process $url
