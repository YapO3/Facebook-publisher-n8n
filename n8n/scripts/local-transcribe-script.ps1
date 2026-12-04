[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [string]$InputVideoPath,
    [Parameter(Mandatory = $true)]
    [string]$OutputDirectory,
    [Parameter(Mandatory = $false)]
    [string]$ModelPath,
    [Parameter(Mandatory = $false)]
    [string]$FFmpegPath,
    [string]$Language = 'auto',
    [int]$QueueSeconds = 30
)

$ErrorActionPreference = 'Stop'

# [RULE: workflow.local-transcribe-script]

function Resolve-ConfiguredPath {
    param(
        [Parameter(Mandatory = $true)][AllowEmptyString()][string]$PathValue,
        [Parameter(Mandatory = $true)][string]$ConfigProperty,
        [Parameter(Mandatory = $true)][string]$DisplayName
    )

    if (-not [string]::IsNullOrWhiteSpace($PathValue)) { return $PathValue }

    $configPath = Join-Path (Split-Path -Parent $PSScriptRoot) 'config\local-video-subtitles.json'
    if (-not (Test-Path -LiteralPath $configPath -PathType Leaf)) {
        throw "$DisplayName was not provided and the local transcription config was not found: $configPath"
    }

    $config = Get-Content -LiteralPath $configPath -Raw | ConvertFrom-Json
    $configuredPath = [string]$config.$ConfigProperty
    if ([string]::IsNullOrWhiteSpace($configuredPath)) {
        throw "$DisplayName was not provided and config property '$ConfigProperty' is empty: $configPath"
    }
    return $configuredPath
}

function Invoke-NativeTool {
    param(
        [Parameter(Mandatory = $true)][string]$Executable,
        [Parameter(Mandatory = $true)][string[]]$Arguments,
        [Parameter(Mandatory = $true)][string]$Purpose,
        [Parameter(Mandatory = $true)][string]$WorkingDirectory
    )

    Push-Location -LiteralPath $WorkingDirectory
    try {
        $output = @(& $Executable @Arguments 2>&1)
        $exitCode = $LASTEXITCODE
    }
    finally {
        Pop-Location
    }

    if ($exitCode -ne 0) {
        $details = ($output | ForEach-Object { $_.ToString() }) -join [Environment]::NewLine
        throw "$Purpose failed: $($details.Trim())"
    }
}

function Get-SrtMilliseconds {
    param([Parameter(Mandatory = $true)][string]$Value)
    if ($Value -notmatch '^(?<hours>\d{2}):(?<minutes>\d{2}):(?<seconds>\d{2}),(?<milliseconds>\d{3})$') {
        throw "Invalid SRT timestamp: $Value"
    }
    return (([int]$Matches.hours * 3600000) + ([int]$Matches.minutes * 60000) + ([int]$Matches.seconds * 1000) + [int]$Matches.milliseconds)
}

function Read-SrtBlocks {
    param([Parameter(Mandatory = $true)][string]$Path)
    if (-not (Test-Path -LiteralPath $Path -PathType Leaf)) {
        throw "Whisper did not create an SRT file: $Path"
    }
    $utf8 = [System.Text.UTF8Encoding]::new($false, $true)
    try { $text = $utf8.GetString([System.IO.File]::ReadAllBytes($Path)) } catch { throw "SRT is not valid UTF-8: $($_.Exception.Message)" }
    $blocks = @($text.Trim() -split '(?:\r?\n){2,}' | Where-Object { -not [string]::IsNullOrWhiteSpace($_) })
    if ($blocks.Count -eq 0) { throw 'Whisper produced an empty SRT transcript.' }

    $previousStartMs = -1
    $previousEndMs = -1
    foreach ($block in $blocks) {
        $lines = $block -split '\r?\n'
        if ($lines.Count -lt 3 -or $lines[0] -notmatch '^\d+$') { throw 'SRT structure is invalid.' }
        if ($lines[1] -notmatch '^(?<start>\d{2}:\d{2}:\d{2},\d{3})\s+-->\s+(?<end>\d{2}:\d{2}:\d{2},\d{3})$') { throw "SRT time range is invalid: $($lines[1])" }
        $startMs = Get-SrtMilliseconds -Value $Matches.start
        $endMs = Get-SrtMilliseconds -Value $Matches.end
        if ($endMs -le $startMs -or $startMs -lt $previousStartMs) { throw "SRT time ranges are invalid: $($lines[1])" }
        if ([string]::IsNullOrWhiteSpace(($lines[2..($lines.Count - 1)] -join ' ').Trim())) { throw "SRT block $($lines[0]) has no text." }
        $previousStartMs = $startMs
        $previousEndMs = $endMs
    }
    return $blocks
}

function Convert-SrtToSegments {
    param([Parameter(Mandatory = $true)][object[]]$Blocks)

    foreach ($block in $Blocks) {
        $parts = @($block -split '\r?\n')
        if ($parts.Count -lt 3) { continue }
        $match = [regex]::Match($parts[1], '^(?<start>\d{2}:\d{2}:\d{2},\d{3})\s+-->\s+(?<end>\d{2}:\d{2}:\d{2},\d{3})$')
        if (-not $match.Success) { throw "SRT time range is invalid: $($parts[1])" }
        $text = (($parts[2..($parts.Count - 1)] -join ' ') -replace '\s+', ' ').Trim()
        if ([string]::IsNullOrWhiteSpace($text)) { continue }
        [pscustomobject]@{
            start = [double](Get-SrtMilliseconds -Value $match.Groups['start'].Value) / 1000
            end = [double](Get-SrtMilliseconds -Value $match.Groups['end'].Value) / 1000
            text = $text
        }
    }
}

function Normalize-Text {
    param([AllowNull()][string]$Text)
    $safeText = ([string]$Text -replace '[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]', '')
    return (($safeText -replace '\s+', ' ').Trim())
}

function Normalize-ComparisonText {
    param([AllowNull()][string]$Text)
    return ((Normalize-Text -Text $Text).ToLowerInvariant() -replace '[^\p{L}\p{Nd}]+', '')
}

function Select-FinalSegmentText {
    param(
        [AllowNull()][string]$OcrText,
        [AllowNull()][string]$AsrText
    )
    $ocr = Normalize-Text -Text $OcrText
    if (-not [string]::IsNullOrWhiteSpace($ocr)) { return $ocr }
    return (Normalize-Text -Text $AsrText)
}

function Get-VisualCorrectionPhrase {
    param([Parameter(Mandatory = $true)][string]$Text)

    $tokens = @([regex]::Matches((Normalize-Text -Text $Text), '[\p{L}\p{Nd},.-]+') | ForEach-Object { $_.Value })
    for ($index = 0; $index -lt $tokens.Count; $index++) {
        $digits = ($tokens[$index] -replace '[^\p{Nd}]', '')
        if ($digits.Length -lt 2) { continue }
        $start = $index
        if ($index -gt 0 -and $tokens[$index - 1] -match '^[\p{L}]{3,}$') { $start = $index - 1 }
        $end = $index
        while ($end + 1 -lt $tokens.Count -and $tokens[$end + 1] -match '^[A-Z]{1,4}\d*$') { $end++ }
        $hasAlphaNumericToken = $false
        foreach ($candidateToken in $tokens[$start..$end]) {
            if ($candidateToken -match '[\p{L}]+[\p{Nd}]+|[\p{Nd}]+[\p{L}]+') { $hasAlphaNumericToken = $true; break }
        }
        if (-not $hasAlphaNumericToken) { return $null }
        return [pscustomobject]@{
            phrase = ($tokens[$start..$end] -join ' ')
            digits = $digits
        }
    }
    return $null
}

function Apply-VisualCorrections {
    param(
        [Parameter(Mandatory = $true)][string]$AsrText,
        [Parameter(Mandatory = $true)][AllowEmptyCollection()][string[]]$OcrTexts
    )

    $result = Normalize-Text -Text $AsrText
    $numericCorrected = $false
    foreach ($ocrText in $OcrTexts) {
        if ($numericCorrected) { break }
        $candidate = Get-VisualCorrectionPhrase -Text $ocrText
        if ($null -eq $candidate) { continue }
        if ($result -notmatch '(?i)\b(next|ada|model|sport|voge|vos|sm|ex)\b') { continue }
        $words = @([regex]::Matches($result, '\S+') | ForEach-Object { $_.Value })
        for ($index = 0; $index -lt $words.Count; $index++) {
            $asrDigits = ($words[$index] -replace '[^\p{Nd}]', '')
            if ($asrDigits.Length -ge 2 -and ($asrDigits.Contains($candidate.digits) -or $candidate.digits.Contains($asrDigits))) {
                $words[$index] = $candidate.phrase
                $result = $words -join ' '
                $numericCorrected = $true
                break
            }
        }
    }
    foreach ($ocrText in $OcrTexts) {
        foreach ($ocrWord in @([regex]::Matches((Normalize-Text -Text $ocrText), '\b[\p{L}]{4,}\b') | ForEach-Object { $_.Value })) {
            $ocrLower = $ocrWord.ToLowerInvariant()
            $words = @([regex]::Matches($result, '\S+') | ForEach-Object { $_.Value })
            for ($index = 0; $index -lt $words.Count; $index++) {
                $word = $words[$index].Trim('.,!?')
                $wordLower = $word.ToLowerInvariant()
                if ($wordLower -eq $ocrLower -or $word.Length -lt 4 -or [math]::Abs($word.Length - $ocrWord.Length) -gt 2) { continue }
                $prefixLength = [math]::Min(4, [math]::Min($wordLower.Length, $ocrLower.Length))
                if ($wordLower.Substring(0, $prefixLength) -ne $ocrLower.Substring(0, $prefixLength)) { continue }
                $replacement = if ($word -cmatch '^[a-z]') { $ocrLower } else { $ocrWord }
                $words[$index] = $words[$index].Replace($word, $replacement)
                $result = $words -join ' '
                break
            }
        }
    }
    $ignoredBrandWords = @('baru', 'dapat', 'motor', 'first', 'kita', 'ada', 'bulanan', 'lebih', 'sesuai', 'sangat', 'untuk', 'tak', 'sampai', 'harga', 'minyak', 'pun', 'jimat', 'saja', 'tapi', 'nak', 'pakai')
    foreach ($ocrText in $OcrTexts) {
        foreach ($brand in @([regex]::Matches((Normalize-Text -Text $ocrText), '\b[\p{L}]{4,}\b') | ForEach-Object { $_.Value })) {
            $brandLower = $brand.ToLowerInvariant()
            $words = @([regex]::Matches($result, '\S+') | ForEach-Object { $_.Value })
            for ($index = 0; $index -lt $words.Count; $index++) {
                $word = $words[$index].Trim('.,!?')
                $wordLower = $word.ToLowerInvariant()
                if ($wordLower -eq $brandLower -or $ignoredBrandWords -contains $brandLower) { continue }
                if ($word.Length -le 5 -and $word.Length -ge 3 -and $wordLower.StartsWith($brandLower.Substring(0, 2)) -and [math]::Abs($word.Length - $brand.Length) -le 2) {
                    $words[$index] = $words[$index].Replace($word, $brand)
                    $result = $words -join ' '
                    break
                }
            }
        }
    }
    return (Normalize-Text -Text $result)
}

function Test-MergeRules {
    $cases = @(
        @{ ocr = 'SM SPORT 110 E N2'; asr = 'SM Sport 1100'; expected = 'SM SPORT 110 E N2' },
        @{ ocr = ''; asr = 'motor minyak jimat'; expected = 'motor minyak jimat' },
        @{ ocr = 'RM3,500'; asr = 'RM 3500'; expected = 'RM3,500' }
    )
    foreach ($case in $cases) {
        $actual = Select-FinalSegmentText -OcrText $case.ocr -AsrText $case.asr
        if ($actual -ne $case.expected) { throw 'OCR/ASR merge self-check failed.' }
    }
    $corrected = Apply-VisualCorrections -AsrText 'bulananan 100 lebih' -OcrTexts @('BULANAN 100 LEBIH')
    if ($corrected -ne 'bulanan 100 lebih') { throw 'OCR spelling correction self-check failed.' }

    $controlCharacterCleaned = Normalize-Text -Text ([string]::Concat('OCR', [char]7, 'text'))
    if ($controlCharacterCleaned -ne 'OCRtext') { throw 'OCR control-character cleanup self-check failed.' }

    $subtitleResult = Convert-OcrObservationsToScript -Observations @(
        [pscustomobject]@{ time = 0; region = 'top'; text = 'SM SPORT' },
        [pscustomobject]@{ time = 0; region = 'top'; text = '110 E N2' },
        [pscustomobject]@{ time = 0; region = 'bottom'; text = 'SESUAI SANGAT' },
        [pscustomobject]@{ time = 1; region = 'top'; text = 'SM SPORT' },
        [pscustomobject]@{ time = 1; region = 'top'; text = '110 E N2' },
        [pscustomobject]@{ time = 1; region = 'bottom'; text = 'SESUAI SANGAT' },
        [pscustomobject]@{ time = 2; region = 'bottom'; text = 'UNTUK' }
    )
    if ($subtitleResult.script -ne "SM SPORT 110 E N2`r`n`r`nSESUAI SANGAT`r`n`r`nUNTUK") { throw 'OCR subtitle script self-check failed.' }
}

function Await-WindowsRuntimeOperation {
    param(
        [Parameter(Mandatory = $true)][object]$Operation,
        [Parameter(Mandatory = $true)][Type]$ResultType
    )
    $task = $script:AsTaskMethod.MakeGenericMethod($ResultType).Invoke($null, @($Operation))
    $task.Wait()
    return $task.Result
}

function Initialize-WindowsOcr {
    Add-Type -AssemblyName System.Runtime.WindowsRuntime
    $script:AsTaskMethod = [System.WindowsRuntimeSystemExtensions].GetMethods() |
        Where-Object { $_.Name -eq 'AsTask' -and $_.IsGenericMethod -and $_.GetParameters().Count -eq 1 } |
        Select-Object -First 1
    if ($null -eq $script:AsTaskMethod) { throw 'Windows Runtime async bridge is unavailable.' }

    $script:StorageFileType = [Windows.Storage.StorageFile,Windows.Storage,ContentType=WindowsRuntime]
    $script:FileAccessModeType = [Windows.Storage.FileAccessMode,Windows.Storage,ContentType=WindowsRuntime]
    $script:RandomAccessStreamType = [Windows.Storage.Streams.IRandomAccessStream,Windows.Storage,ContentType=WindowsRuntime]
    $script:BitmapDecoderType = [Windows.Graphics.Imaging.BitmapDecoder,Windows.Graphics.Imaging,ContentType=WindowsRuntime]
    $script:SoftwareBitmapType = [Windows.Graphics.Imaging.SoftwareBitmap,Windows.Graphics.Imaging,ContentType=WindowsRuntime]
    $script:OcrEngineType = [Windows.Media.Ocr.OcrEngine,Windows.Media.Ocr,ContentType=WindowsRuntime]
    $script:LanguageType = [Windows.Globalization.Language,Windows.Globalization,ContentType=WindowsRuntime]
    $script:OcrResultType = [Windows.Media.Ocr.OcrResult,Windows.Media.Ocr,ContentType=WindowsRuntime]
    $script:OcrEngine = $script:OcrEngineType::TryCreateFromLanguage($script:LanguageType::new('en-US'))
    if ($null -eq $script:OcrEngine) { throw 'Windows OCR en-US recognizer is unavailable.' }
}

function Invoke-WindowsOcr {
    param([Parameter(Mandatory = $true)][string]$ImagePath)

    $file = Await-WindowsRuntimeOperation `
        ($script:StorageFileType::GetFileFromPathAsync((Resolve-Path -LiteralPath $ImagePath).Path)) `
        $script:StorageFileType
    $stream = Await-WindowsRuntimeOperation `
        ($file.OpenAsync($script:FileAccessModeType::Read)) `
        $script:RandomAccessStreamType
    try {
        $decoder = Await-WindowsRuntimeOperation `
            ($script:BitmapDecoderType::CreateAsync($stream)) `
            $script:BitmapDecoderType
        $bitmap = Await-WindowsRuntimeOperation ($decoder.GetSoftwareBitmapAsync()) $script:SoftwareBitmapType
        $result = Await-WindowsRuntimeOperation ($script:OcrEngine.RecognizeAsync($bitmap)) $script:OcrResultType
        $imageWidth = [double]$decoder.PixelWidth
        foreach ($line in @($result.Lines)) {
            $words = @($line.Words)
            if ($words.Count -eq 0) { continue }
            $left = [double]::PositiveInfinity
            $right = [double]::NegativeInfinity
            foreach ($word in $words) {
                $rect = $word.BoundingRect
                $left = [math]::Min($left, [double]$rect.X)
                $right = [math]::Max($right, [double]$rect.X + [double]$rect.Width)
            }
            $centerRatio = (($left + $right) / 2) / $imageWidth
            if ($centerRatio -lt 0.25 -or $centerRatio -gt 0.75) { continue }
            $text = Normalize-Text -Text ([string]$line.Text)
            if ($text.Length -ge 2) { $text }
        }
    }
    finally {
        $stream.Dispose()
    }
}

function Get-OcrObservations {
    param(
        [Parameter(Mandatory = $true)][string]$InputPath,
        [Parameter(Mandatory = $true)][string]$RunPath,
        [Parameter(Mandatory = $true)][string]$Ffmpeg
    )

    Initialize-WindowsOcr
    $frameRoot = Join-Path $RunPath 'ocr'
    $topDirectory = Join-Path $frameRoot 'top'
    $bottomDirectory = Join-Path $frameRoot 'bottom'
    New-Item -ItemType Directory -Path $topDirectory, $bottomDirectory -Force | Out-Null
    $topPattern = Join-Path $topDirectory 'frame-%04d.png'
    $bottomPattern = Join-Path $bottomDirectory 'frame-%04d.png'
    Invoke-NativeTool -Executable $Ffmpeg -Arguments @(
        '-y', '-hide_banner', '-nostdin', '-loglevel', 'error', '-i', $InputPath,
        '-vf', 'fps=1,crop=iw:ih*0.36:0:ih*0.06,scale=1920:-2,format=gray,eq=contrast=1.5:brightness=0.05,unsharp=5:5:1.0', $topPattern
    ) -Purpose 'Subtitle OCR top-frame extraction' -WorkingDirectory $RunPath | Out-Null
    Invoke-NativeTool -Executable $Ffmpeg -Arguments @(
        '-y', '-hide_banner', '-nostdin', '-loglevel', 'error', '-i', $InputPath,
        '-vf', 'fps=1,crop=iw:ih*0.38:0:ih*0.42,scale=1920:-2,format=gray,eq=contrast=1.5:brightness=0.05,unsharp=5:5:1.0', $bottomPattern
    ) -Purpose 'Subtitle OCR bottom-frame extraction' -WorkingDirectory $RunPath | Out-Null

    $observations = New-Object System.Collections.Generic.List[object]
    foreach ($directory in @($topDirectory, $bottomDirectory)) {
        $frameIndex = 0
        foreach ($frame in @(Get-ChildItem -LiteralPath $directory -Filter '*.png' -File | Sort-Object Name)) {
            foreach ($text in @(Invoke-WindowsOcr -ImagePath $frame.FullName)) {
                $observations.Add([pscustomobject]@{
                    time = [double]$frameIndex
                    region = $directory.Name
                    text = $text
                    source = 'ocr'
                })
            }
            $frameIndex++
        }
    }
    return $observations.ToArray()
}

function Merge-TranscriptionSegments {
    param(
        [Parameter(Mandatory = $true)][object[]]$AsrSegments,
        [Parameter(Mandatory = $true)][AllowEmptyCollection()][object[]]$OcrObservations
    )

    $merged = New-Object System.Collections.Generic.List[object]
    foreach ($segment in $AsrSegments) {
        $midpoint = ([double]$segment.start + [double]$segment.end) / 2
        $nearestDistance = [double]::PositiveInfinity
        $ocrTexts = New-Object System.Collections.Generic.List[string]
        foreach ($observation in $OcrObservations) {
            $time = [double]$observation.time
            if ($time -lt ([double]$segment.start - 0.75) -or $time -gt ([double]$segment.end + 0.75)) { continue }
            $distance = [math]::Abs($time - $midpoint)
            $text = Normalize-Text -Text ([string]$observation.text)
            if ([string]::IsNullOrWhiteSpace($text)) { continue }
            if ($distance -lt ($nearestDistance - 0.001)) {
                $nearestDistance = $distance
                $ocrTexts.Clear()
                $ocrTexts.Add($text)
            }
            elseif ([math]::Abs($distance - $nearestDistance) -le 0.001 -and -not $ocrTexts.Contains($text)) {
                $ocrTexts.Add($text)
            }
        }
        $ocrText = [string]::Join(' ', $ocrTexts.ToArray())
        $finalText = if ([string]::IsNullOrWhiteSpace([string]$segment.text)) {
            Select-FinalSegmentText -OcrText $ocrText -AsrText $segment.text
        }
        else {
            Apply-VisualCorrections -AsrText ([string]$segment.text) -OcrTexts $ocrTexts.ToArray()
        }
        if ([string]::IsNullOrWhiteSpace($finalText)) { continue }
        if ($merged.Count -gt 0 -and (Normalize-ComparisonText -Text $merged[$merged.Count - 1].finalText) -eq (Normalize-ComparisonText -Text $finalText)) {
            $merged[$merged.Count - 1].end = [math]::Max([double]$merged[$merged.Count - 1].end, [double]$segment.end)
            continue
        }
        $merged.Add([pscustomobject]@{
            start = [double]$segment.start
            end = [double]$segment.end
            ocrText = $ocrText
            asrText = [string]$segment.text
            finalText = $finalText
            source = if ([string]::IsNullOrWhiteSpace($ocrText)) { 'asr' } elseif ($finalText -eq $segment.text) { 'asr' } else { 'asr+ocr' }
            needsReview = -not [string]::IsNullOrWhiteSpace($ocrText) -and
                $finalText -eq $segment.text -and
                (Normalize-ComparisonText -Text $ocrText) -ne (Normalize-ComparisonText -Text $segment.text)
        })
    }
    return $merged.ToArray()
}

function Convert-SegmentsToScript {
    param([Parameter(Mandatory = $true)][object[]]$Segments)
    $lines = @($Segments | ForEach-Object { Normalize-Text -Text $_.finalText } | Where-Object { $_ })
    $script = $lines -join "`r`n`r`n"
    if ([string]::IsNullOrWhiteSpace($script)) { throw 'OCR and Whisper produced an empty script.' }
    return $script
}

function Convert-OcrObservationsToScript {
    param([Parameter(Mandatory = $true)][AllowEmptyCollection()][object[]]$Observations)

    $changedBlocks = New-Object System.Collections.Generic.List[object]
    foreach ($regionGroup in @($Observations | Group-Object -Property region)) {
        $lastFrameText = $null
        foreach ($frameGroup in @($regionGroup.Group | Group-Object { [int][double]$_.time } | Sort-Object { [int]$_.Name })) {
            $texts = @($frameGroup.Group |
                ForEach-Object { Normalize-Text -Text ([string]$_.text) } |
                Where-Object { $_ } |
                Select-Object -Unique)
            if ($texts.Count -eq 0) { continue }
            $frameText = [string]::Join(' ', $texts)
            if ($lastFrameText -and (Normalize-ComparisonText -Text $lastFrameText) -eq (Normalize-ComparisonText -Text $frameText)) { continue }
            $changedBlocks.Add([pscustomobject]@{
                time = [int]$frameGroup.Name
                region = [string]$regionGroup.Name
                text = $frameText
            })
            $lastFrameText = $frameText
        }
    }

    $lines = @($changedBlocks |
        Sort-Object time, @{ Expression = { if ($_.region -eq 'top') { 0 } else { 1 } } } |
        ForEach-Object { $_.text } |
        Where-Object { $_ })
    $script = $lines -join "`r`n`r`n"
    if ([string]::IsNullOrWhiteSpace($script)) { return [pscustomobject]@{ script = ''; blocks = 0 } }
    return [pscustomobject]@{ script = $script; blocks = $lines.Count }
}

$ModelPath = Resolve-ConfiguredPath -PathValue $ModelPath -ConfigProperty 'whisperModelPath' -DisplayName 'Whisper model path'
$FFmpegPath = Resolve-ConfiguredPath -PathValue $FFmpegPath -ConfigProperty 'ffmpegPath' -DisplayName 'FFmpeg path'
$inputPath = [System.IO.Path]::GetFullPath($InputVideoPath)
$outputPath = [System.IO.Path]::GetFullPath($OutputDirectory)
$modelPath = [System.IO.Path]::GetFullPath($ModelPath)
$ffmpegPath = [System.IO.Path]::GetFullPath($FFmpegPath)
$allowedExtensions = @('.mp4', '.m4v', '.mov', '.webm', '.mkv', '.avi')
$runPath = $null

Test-MergeRules

try {
    $stage = 'validate input'
    if (-not (Test-Path -LiteralPath $inputPath -PathType Leaf)) { throw "Input video was not found: $inputPath" }
    if ($allowedExtensions -notcontains ([System.IO.Path]::GetExtension($inputPath).ToLowerInvariant())) { throw 'Unsupported video extension.' }
    foreach ($tool in @(@{ path = $ffmpegPath; name = 'FFmpeg' }, @{ path = $modelPath; name = 'Whisper model' })) {
        if (-not (Test-Path -LiteralPath $tool.path -PathType Leaf)) { throw "$($tool.name) was not found: $($tool.path)" }
    }
    if ($QueueSeconds -le 0) { throw 'QueueSeconds must be greater than zero.' }

    New-Item -ItemType Directory -Path $outputPath -Force | Out-Null
    $runId = (Get-Date -Format 'yyyyMMdd-HHmmss-fff') + '-' + [guid]::NewGuid().ToString('N').Substring(0, 8)
    $runPath = Join-Path $outputPath "run-$runId"
    New-Item -ItemType Directory -Path $runPath -Force | Out-Null
    $modelLinkPath = Join-Path $runPath 'whisper-model.bin'
    New-Item -ItemType HardLink -Path $modelLinkPath -Target $modelPath | Out-Null
    $srtPath = Join-Path $runPath 'transcript.srt'
    $whisperFilter = "whisper=model=whisper-model.bin:queue=${QueueSeconds}:format=srt:destination=transcript.srt:language=$Language"
    $stage = 'whisper transcription'
    Invoke-NativeTool -Executable $ffmpegPath -Arguments @('-hide_banner', '-nostdin', '-loglevel', 'error', '-i', $inputPath, '-map', '0:a:0', '-af', $whisperFilter, '-f', 'null', '-') -Purpose 'Local whisper.cpp transcription' -WorkingDirectory $runPath
    $stage = 'parse ASR SRT'
    $blocks = @(Read-SrtBlocks -Path $srtPath)
    $asrSegments = @(Convert-SrtToSegments -Blocks $blocks)
    $ocrObservations = @()
    $ocrStatus = 'unavailable'
    $ocrError = $null
    try {
        $stage = 'OCR extraction'
        $ocrObservations = @(Get-OcrObservations -InputPath $inputPath -RunPath $runPath -Ffmpeg $ffmpegPath)
        $ocrStatus = if ($ocrObservations.Count -gt 0) { 'success' } else { 'no-usable-text' }
    }
    catch {
        $ocrError = $_.Exception.Message
    }
    $stage = 'merge segments'
    $mergedSegments = @(Merge-TranscriptionSegments -AsrSegments $asrSegments -OcrObservations $ocrObservations)
    if ($mergedSegments.Count -eq 0) { throw "No merged segments. ASR=$($asrSegments.Count); OCR=$($ocrObservations.Count); OCR error=$ocrError" }
    $stage = 'format script'
    $subtitleResult = Convert-OcrObservationsToScript -Observations $ocrObservations
    $script = Convert-SegmentsToScript -Segments $mergedSegments
    $scriptSource = 'ffmpeg-whisper.cpp'
    $scriptBlocks = $mergedSegments.Count

    [ordered]@{
        status = 'success'
        engine = if ($subtitleResult.blocks -gt 0) { 'FFmpeg whisper.cpp + Windows OCR subtitle evidence' } else { 'FFmpeg whisper filter (whisper.cpp)' }
        script = $script
        subtitleScript = $subtitleResult.script
        blocks = $scriptBlocks
        subtitleBlocks = $subtitleResult.blocks
        asrBlocks = $asrSegments.Count
        ocrObservations = $ocrObservations.Count
        ocrStatus = $ocrStatus
        scriptSource = $scriptSource
        ocrError = $ocrError
    } | ConvertTo-Json -Compress
}
catch {
    throw "Local video transcription failed at $stage`: $($_.Exception.ToString())"
}
finally {
    if ($runPath -and (Test-Path -LiteralPath $runPath)) {
        Remove-Item -LiteralPath $runPath -Recurse -Force -ErrorAction SilentlyContinue
    }
}
