param(
    [string]$Version,
    [string]$Notes,
    [string]$NotesFile,
    [switch]$SkipBuild,
    [switch]$SkipGit
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$repoRoot = Split-Path -Parent $PSScriptRoot
Set-Location $repoRoot

function Resolve-GhExe {
    $cmd = Get-Command gh -ErrorAction SilentlyContinue
    if ($cmd) { return $cmd.Source }
    $defaultPath = Join-Path $env:ProgramFiles 'GitHub CLI\gh.exe'
    if (Test-Path $defaultPath) { return $defaultPath }
    throw 'GitHub CLI (gh) not found. Install it with: winget install --id GitHub.cli -e'
}

function Invoke-GhQuiet([string[]]$GhArgs) {
    $prev = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        & $gh @GhArgs 2>&1 | Out-Null
        return $LASTEXITCODE
    } finally {
        $ErrorActionPreference = $prev
    }
}

$gh = Resolve-GhExe
Write-Host '========================================='
Write-Host ' PSexp GitHub Release CLI Publisher'
Write-Host '========================================='

if ((Invoke-GhQuiet @('auth', 'status')) -ne 0) {
    Write-Host '[auth] GitHub CLI is not logged in yet. Starting interactive login...'
    & $gh auth login -h github.com -p https -w
    if ($LASTEXITCODE -ne 0) { throw 'gh auth login failed.' }
}

$csprojPath = Join-Path $repoRoot 'PSdodo\PSdodo.csproj'
$csprojText = [IO.File]::ReadAllText($csprojPath, [Text.UTF8Encoding]::new($false))
if ($csprojText -notmatch '<Version>([^<]+)</Version>') {
    throw "Could not read <Version> from $csprojPath"
}
$currentVersion = $Matches[1].Trim()

if ([string]::IsNullOrWhiteSpace($Version)) {
    $inputVer = Read-Host "Current version is $currentVersion. Enter release version (Enter to keep $currentVersion)"
    $Version = if ([string]::IsNullOrWhiteSpace($inputVer)) { $currentVersion } else { $inputVer.Trim().TrimStart('v', 'V') }
} else {
    $Version = $Version.Trim().TrimStart('v', 'V')
}

$parsed = [Version]::Parse($Version)
if ($parsed.Build -lt 0) {
    throw "Version must include major.minor.build (e.g. 3.0.16): $Version"
}

if ($Version -ne $currentVersion) {
    Write-Host "[version] Updating PSdodo.csproj: $currentVersion -> $Version"
    $updated = [regex]::Replace($csprojText, '<Version>[^<]+</Version>', "<Version>$Version</Version>", 1)
    [IO.File]::WriteAllText($csprojPath, $updated, [Text.UTF8Encoding]::new($false))
}

$exePath = Join-Path $repoRoot 'PSexp.exe'
if (-not $SkipBuild) {
    Write-Host '[1/3] Running tests and building PSexp.exe...'
    $env:PSexpNoPause = '1'
    & cmd.exe /c (Join-Path $repoRoot '编译.bat')
    if ($LASTEXITCODE -ne 0) { throw 'Build or tests failed.' }
}

if (-not (Test-Path $exePath)) {
    throw "Executable not found: $exePath"
}

$fileVer = [Diagnostics.FileVersionInfo]::GetVersionInfo($exePath)
if ($fileVer.FileMajorPart -ne $parsed.Major -or
    $fileVer.FileMinorPart -ne $parsed.Minor -or
    $fileVer.FileBuildPart -ne $parsed.Build) {
    throw "Built PSexp.exe version ($($fileVer.FileVersion)) does not match target version ($Version)."
}

$sha256 = (Get-FileHash -Path $exePath -Algorithm SHA256).Hash.ToLowerInvariant()
$tag = "v$Version"
$title = "PSexp $tag (requires .NET 10)"

if (-not $SkipGit) {
    Write-Host '[2/3] Syncing Git commit and tag...'
    $dirty = git status --porcelain
    if (-not [string]::IsNullOrWhiteSpace(($dirty -join ''))) {
        git add -A
        git commit -m "chore(release): $tag"
        if ($LASTEXITCODE -ne 0) { throw 'git commit failed.' }
    }
    $existingTag = git tag -l $tag
    if ([string]::IsNullOrWhiteSpace(($existingTag -join ''))) {
        git tag -a $tag -m "PSexp $tag"
        if ($LASTEXITCODE -ne 0) { throw "git tag $tag failed." }
    }
    git push origin HEAD --follow-tags
    if ($LASTEXITCODE -ne 0) { throw 'git push failed.' }
}

if (-not [string]::IsNullOrWhiteSpace($NotesFile)) {
    $releaseBody = [IO.File]::ReadAllText($NotesFile, [Text.UTF8Encoding]::new($false))
} elseif (-not [string]::IsNullOrWhiteSpace($Notes)) {
    $releaseBody = $Notes
} else {
    $entered = Read-Host "Enter release notes summary for $tag (Enter to auto-generate)"
    if ([string]::IsNullOrWhiteSpace($entered)) {
        $releaseBody = "Windows x64 framework-dependent build. Requires the .NET 10 x64 Runtime installed separately.`n`n**SHA256 (``PSexp.exe``)**: ``$sha256``"
    } else {
        $releaseBody = "Windows x64 framework-dependent build. Requires the .NET 10 x64 Runtime installed separately.`n`n## 更新内容`n$entered`n`n**SHA256 (``PSexp.exe``)**: ``$sha256``"
    }
}

$notesTmp = Join-Path $env:TEMP ("psexp-release-notes-$tag.md")
[IO.File]::WriteAllText($notesTmp, $releaseBody, [Text.UTF8Encoding]::new($false))

try {
    Write-Host "[3/3] Publishing GitHub Release $tag with PSexp.exe (sha256=$sha256)..."
    if ((Invoke-GhQuiet @('release', 'view', $tag)) -eq 0) {
        Write-Host "[release] Release $tag already exists; updating notes and asset..."
        & $gh release edit $tag --title $title --notes-file $notesTmp
        if ($LASTEXITCODE -ne 0) { throw "gh release edit $tag failed." }
        & $gh release upload $tag $exePath --clobber
        if ($LASTEXITCODE -ne 0) { throw "gh release upload $tag failed." }
    } else {
        & $gh release create $tag $exePath --title $title --notes-file $notesTmp --latest
        if ($LASTEXITCODE -ne 0) { throw "gh release create $tag failed." }
    }
    $url = (& $gh release view $tag --json url --jq .url).Trim()
    Write-Host ''
    Write-Host "========================================="
    Write-Host " Published: $url"
    Write-Host " Asset:     PSexp.exe"
    Write-Host " SHA256:    $sha256"
    Write-Host "========================================="
} finally {
    Remove-Item $notesTmp -Force -ErrorAction SilentlyContinue
}
