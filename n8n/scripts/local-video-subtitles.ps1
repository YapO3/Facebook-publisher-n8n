[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [string]$ConfigPath
)

$ErrorActionPreference = 'Stop'

# [RULE: workflow.local-video-subtitles]

function Invoke-NativeTool {
    param(
        [Parameter(Mandatory = $true)]
        [string]$Executable,
        [Parameter(Mandatory = $true)]
        [string[]]$Arguments,
        [string]$Purpose = 'Native command',
        [string]$WorkingDirectory
    )

    $pushedLocation = $false
    try {
        if (-not [string]::IsNullOrWhiteSpace($WorkingDirectory)) {
            Push-Location -LiteralPath $WorkingDirectory
            $pushedLocation = $true
        }
        $lines = @(& $Executable @Arguments 2>&1)
        $exitCode = $LASTEXITCODE
    }
    finally {
        if ($pushedLocation) {
            Pop-Location
        }
    }
    $text = ($lines | ForEach-Object { $_.ToString() }) -join [Environment]::NewLine
    if ($exitCode -ne 0) {
        $details = if ([string]::IsNullOrWhiteSpace($text)) { "exit code $exitCode" } else { $text.Trim() }
        throw "$Purpose failed: $details"
    }
    return $text
}

function Get-SrtMilliseconds {
    param([Parameter(Mandatory = $true)][string]$Value)

    if ($Value -notmatch '^(?<hours>\d{2}):(?<minutes>\d{2}):(?<seconds>\d{2}),(?<milliseconds>\d{3})$') {
        throw "Invalid SRT timestamp: $Value"
    }

    return (([int]$Matches.hours * 3600000) + ([int]$Matches.minutes * 60000) + ([int]$Matches.seconds * 1000) + [int]$Matches.milliseconds)
}

function Test-SrtFile {
    param([Parameter(Mandatory = $true)][string]$Path)

    if (-not (Test-Path -LiteralPath $Path -PathType Leaf)) {
        throw "Whisper did not create an SRT file: $Path"
    }

    $bytes = [System.IO.File]::ReadAllBytes($Path)
    if ($bytes.Length -eq 0) {
        throw 'Whisper created an empty SRT file.'
    }

    $utf8 = [System.Text.UTF8Encoding]::new($false, $true)
    try {
        $text = $utf8.GetString($bytes)
    }
    catch {
        throw "SRT is not valid UTF-8: $($_.Exception.Message)"
    }

    $blocks = $text.Trim() -split '(?:\r?\n){2,}' | Where-Object { -not [string]::IsNullOrWhiteSpace($_) }
    if ($blocks.Count -eq 0) {
        throw 'Whisper produced an empty SRT transcript.'
    }

    $previousStartMs = -1
    $previousEndMs = -1
    foreach ($block in $blocks) {
        $lines = $block -split '\r?\n'
        if ($lines.Count -lt 3 -or $lines[0] -notmatch '^\d+$') {
            throw 'SRT structure is invalid: every block needs an index, time range and text.'
        }

        if ($lines[1] -notmatch '^(?<start>\d{2}:\d{2}:\d{2},\d{3})\s+-->\s+(?<end>\d{2}:\d{2}:\d{2},\d{3})$') {
            throw "SRT time range is invalid: $($lines[1])"
        }

        $startMs = Get-SrtMilliseconds -Value $Matches.start
        $endMs = Get-SrtMilliseconds -Value $Matches.end
        if ($endMs -le $startMs) {
            throw "SRT time range is not increasing: $($lines[1])"
        }
        if ($startMs -lt $previousStartMs -or $startMs -lt $previousEndMs) {
            throw "SRT time ranges are not chronological and non-overlapping: $($lines[1])"
        }
        $previousStartMs = $startMs
        $previousEndMs = $endMs

        if ([string]::IsNullOrWhiteSpace(($lines[2..($lines.Count - 1)] -join ' ').Trim())) {
            throw "SRT block $($lines[0]) has no text."
        }
    }

    return [ordered]@{
        text = $text
        bytes = $bytes.Length
        blocks = $blocks.Count
    }
}

function Normalize-SrtFile {
    param([Parameter(Mandatory = $true)][string]$Path)

    $utf8 = [System.Text.UTF8Encoding]::new($false, $true)
    $text = $utf8.GetString([System.IO.File]::ReadAllBytes($Path)).Trim()
    $blocks = $text -split '(?:\r?\n){2,}' | Where-Object { -not [string]::IsNullOrWhiteSpace($_) }
    $normalizedBlocks = for ($index = 0; $index -lt $blocks.Count; $index++) {
        $lines = $blocks[$index] -split '\r?\n'
        $lines[0] = [string]($index + 1)
        $lines -join "`r`n"
    }
    [System.IO.File]::WriteAllText($Path, (($normalizedBlocks -join "`r`n`r`n") + "`r`n"), [System.Text.UTF8Encoding]::new($false))
}

function Get-Sha256 {
    param([Parameter(Mandatory = $true)][string]$Path)
    $algorithm = [System.Security.Cryptography.SHA256]::Create()
    $stream = [System.IO.File]::OpenRead($Path)
    try {
        $hash = $algorithm.ComputeHash($stream)
    }
    finally {
        $stream.Dispose()
        $algorithm.Dispose()
    }
    return [BitConverter]::ToString($hash).Replace('-', '').ToLowerInvariant()
}

if (-not (Test-Path -LiteralPath $ConfigPath -PathType Leaf)) {
    throw "Configuration file was not found: $ConfigPath"
}

$config = Get-Content -LiteralPath $ConfigPath -Raw | ConvertFrom-Json
$requiredProperties = @('inputVideoPath', 'subtitleOutputDirectory', 'videoOutputDirectory', 'tempDirectory', 'whisperModelPath', 'ffmpegPath', 'ffprobePath', 'language')
foreach ($property in $requiredProperties) {
    if ([string]::IsNullOrWhiteSpace([string]$config.$property)) {
        throw "Configuration property is required: $property"
    }
}

$configDirectory = Split-Path -Parent (Resolve-Path -LiteralPath $ConfigPath)
function Resolve-ConfiguredPath {
    param([Parameter(Mandatory = $true)][string]$Value)
    $expanded = [Environment]::ExpandEnvironmentVariables($Value)
    if ([System.IO.Path]::IsPathRooted($expanded)) { return [System.IO.Path]::GetFullPath($expanded) }
    return [System.IO.Path]::GetFullPath((Join-Path $configDirectory $expanded))
}
$inputVideoPath = Resolve-ConfiguredPath ([string]$config.inputVideoPath)
$subtitleOutputDirectory = Resolve-ConfiguredPath ([string]$config.subtitleOutputDirectory)
$videoOutputDirectory = Resolve-ConfiguredPath ([string]$config.videoOutputDirectory)
$tempDirectory = Resolve-ConfiguredPath ([string]$config.tempDirectory)
$whisperModelPath = Resolve-ConfiguredPath ([string]$config.whisperModelPath)
$ffmpegPath = Resolve-ConfiguredPath ([string]$config.ffmpegPath)
$ffprobePath = Resolve-ConfiguredPath ([string]$config.ffprobePath)
$language = [string]$config.language
$whisperQueueSeconds = if ($null -eq $config.whisperQueueSeconds) { 30 } else { [int]$config.whisperQueueSeconds }
if ($whisperQueueSeconds -le 0) {
    throw 'whisperQueueSeconds must be greater than zero.'
}
$allowedExtensions = @('.mp4', '.m4v', '.mov', '.webm', '.mkv', '.avi')
$tempRunPath = $null
$cleanupError = $null
$result = $null

try {
    if (-not [System.IO.Path]::IsPathRooted($inputVideoPath)) {
        throw 'inputVideoPath must be an absolute Windows path.'
    }
    if (-not (Test-Path -LiteralPath $inputVideoPath -PathType Leaf)) {
        throw "Input video was not found: $inputVideoPath"
    }
    if ($allowedExtensions -notcontains ([System.IO.Path]::GetExtension($inputVideoPath).ToLowerInvariant())) {
        throw "Unsupported video extension. Allowed: $($allowedExtensions -join ', ')"
    }
    foreach ($tool in @(@{ path = $ffmpegPath; name = 'FFmpeg' }, @{ path = $ffprobePath; name = 'FFprobe' }, @{ path = $whisperModelPath; name = 'Whisper model' })) {
        if (-not (Test-Path -LiteralPath $tool.path -PathType Leaf)) {
            throw "$($tool.name) was not found: $($tool.path)"
        }
    }

    $modelSize = (Get-Item -LiteralPath $whisperModelPath).Length
    if ($modelSize -lt 100MB) {
        throw "Whisper model is unexpectedly small and may be incompatible: $whisperModelPath"
    }

    New-Item -ItemType Directory -Path $subtitleOutputDirectory, $videoOutputDirectory, $tempDirectory -Force | Out-Null

    $inputInfo = (Invoke-NativeTool -Executable $ffprobePath -Arguments @('-v', 'error', '-show_entries', 'format=duration,format_name', '-of', 'json', $inputVideoPath) -Purpose 'Input video probe') | ConvertFrom-Json
    $inputDuration = [double]$inputInfo.format.duration
    if ($inputDuration -le 0) {
        throw 'Input video duration is missing or invalid.'
    }

    $audioInfo = Invoke-NativeTool -Executable $ffprobePath -Arguments @('-v', 'error', '-select_streams', 'a:0', '-show_entries', 'stream=index', '-of', 'default=noprint_wrappers=1:nokey=1', $inputVideoPath) -Purpose 'Audio stream probe'
    if ([string]::IsNullOrWhiteSpace($audioInfo)) {
        throw 'Input video does not contain an audio stream.'
    }

    $sourceHashBefore = Get-Sha256 -Path $inputVideoPath
    $runId = (Get-Date -Format 'yyyyMMdd-HHmmss-fff') + '-' + [guid]::NewGuid().ToString('N').Substring(0, 8)
    $safeBaseName = [System.IO.Path]::GetFileNameWithoutExtension($inputVideoPath) -replace '[^A-Za-z0-9._-]', '_'
    if ($safeBaseName.Length -gt 60) {
        $safeBaseName = $safeBaseName.Substring(0, 60)
    }
    $subtitlePath = Join-Path $subtitleOutputDirectory "$safeBaseName-$runId.srt"
    $burnedVideoPath = Join-Path $videoOutputDirectory "$safeBaseName-$runId-subtitled.mp4"
    $tempRunPath = Join-Path $tempDirectory "run-$runId"
    New-Item -ItemType Directory -Path $tempRunPath -Force | Out-Null

    $modelLinkPath = Join-Path $tempRunPath 'whisper-model.bin'
    New-Item -ItemType HardLink -Path $modelLinkPath -Target $whisperModelPath | Out-Null
    $tempSrtPath = Join-Path $tempRunPath 'transcript.srt'

    $whisperFilter = "whisper=model=whisper-model.bin:queue=${whisperQueueSeconds}:format=srt:destination=transcript.srt:language=$language"
    Invoke-NativeTool -Executable $ffmpegPath -Arguments @('-hide_banner', '-nostdin', '-loglevel', 'error', '-i', $inputVideoPath, '-map', '0:a:0', '-af', $whisperFilter, '-f', 'null', '-') -Purpose 'Local whisper.cpp transcription' -WorkingDirectory $tempRunPath | Out-Null
    Test-SrtFile -Path $tempSrtPath | Out-Null
    Normalize-SrtFile -Path $tempSrtPath
    $srtInfo = Test-SrtFile -Path $tempSrtPath
    [System.IO.File]::Copy($tempSrtPath, $subtitlePath, $false)

    $subtitleFilter = 'subtitles=transcript.srt:charenc=UTF-8'
    Invoke-NativeTool -Executable $ffmpegPath -Arguments @('-hide_banner', '-nostdin', '-loglevel', 'error', '-i', $inputVideoPath, '-vf', $subtitleFilter, '-map', '0:v:0', '-map', '0:a?', '-c:v', 'libx264', '-preset', 'medium', '-crf', '23', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', '-n', $burnedVideoPath, '-f', 'mp4') -Purpose 'FFmpeg subtitle burn-in' -WorkingDirectory $tempRunPath | Out-Null

    if (-not (Test-Path -LiteralPath $burnedVideoPath -PathType Leaf)) {
        throw "FFmpeg did not create the burned-in MP4: $burnedVideoPath"
    }
    $burnedVideoInfo = (Invoke-NativeTool -Executable $ffprobePath -Arguments @('-v', 'error', '-show_entries', 'format=duration,format_name', '-of', 'json', $burnedVideoPath) -Purpose 'Burned MP4 probe') | ConvertFrom-Json
    if ([string]$burnedVideoInfo.format.format_name -notmatch 'mp4') {
        throw "Burned output is not an MP4: $burnedVideoPath"
    }
    Invoke-NativeTool -Executable $ffmpegPath -Arguments @('-hide_banner', '-nostdin', '-loglevel', 'error', '-i', $burnedVideoPath, '-map', '0:v:0', '-f', 'null', '-') -Purpose 'Burned MP4 playback decode' | Out-Null

    $sourceHashAfter = Get-Sha256 -Path $inputVideoPath
    if ($sourceHashBefore -ne $sourceHashAfter) {
        throw 'Original input video hash changed during processing.'
    }

    $result = [ordered]@{
        status = 'success'
        engine = 'FFmpeg whisper filter (whisper.cpp)'
        language = $language
        inputVideoPath = $inputVideoPath
        inputDurationSeconds = $inputDuration
        subtitlePath = $subtitlePath
        subtitleBytes = (Get-Item -LiteralPath $subtitlePath).Length
        subtitleBlocks = $srtInfo.blocks
        burnedVideoPath = $burnedVideoPath
        burnedVideoBytes = (Get-Item -LiteralPath $burnedVideoPath).Length
        burnedVideoDurationSeconds = [double]$burnedVideoInfo.format.duration
        originalSha256 = $sourceHashAfter
        processedAt = (Get-Date).ToString('o')
    }
}
catch {
    throw "Local video subtitle workflow failed: $($_.Exception.Message)"
}
finally {
    if ($null -ne $tempRunPath -and (Test-Path -LiteralPath $tempRunPath)) {
        try {
            Remove-Item -LiteralPath $tempRunPath -Recurse -Force
        }
        catch {
            $cleanupError = $_.Exception.Message
        }
    }
}

if ($null -ne $cleanupError) {
    throw "Temporary cleanup failed: $cleanupError"
}

$result.tempCleaned = $null -eq $tempRunPath -or -not (Test-Path -LiteralPath $tempRunPath)
$result | ConvertTo-Json -Compress
