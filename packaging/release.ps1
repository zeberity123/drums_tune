# Publishes a new version: the phone that has the app is offered it the next time the app opens.
#
#   packaging\release.ps1                     the next patch version (0.1.1 -> 0.1.2)
#   packaging\release.ps1 -Bump minor         0.1.2 -> 0.2.0   (or: major)
#   packaging\release.ps1 -Version 1.0.0      this version
#   packaging\release.ps1 -Notes "Reads kick drums better"      what is new, shown on the release page
#
# What it does, in order: writes the version into package.json, src-tauri\Cargo.toml and
# src-tauri\tauri.conf.json; runs the tests; builds and signs the APK (build-android.ps1); commits
# everything that changed as "Release v<version>"; tags it; pushes; and creates the GitHub release
# with the APK. Nothing is pushed before the build has succeeded. If it stops half-way, run it again
# with -Version <the version it was making>.
#
# It needs git, the GitHub CLI (gh, logged in) and what build-android.ps1 needs. The release must be
# signed with the same key as the copy on the phone, or Android refuses the update: see README.md.
param(
    [ValidateSet('patch', 'minor', 'major')][string]$Bump = 'patch',
    [string]$Version,
    [string]$Notes,
    [string[]]$Targets = @('aarch64'),
    [switch]$SkipTests
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot

function Invoke-Checked([string]$what, [scriptblock]$command) {
    & $command
    if ($LASTEXITCODE -ne 0) { throw "$what failed." }
}
function Read-Text([string]$file) { [IO.File]::ReadAllText($file) }
function Write-Text([string]$file, [string]$text) { [IO.File]::WriteAllText($file, $text, (New-Object Text.UTF8Encoding $false)) }

Push-Location $root
try {
    # Before anything is changed: the tools are there, and this is the branch that is published.
    foreach ($tool in 'git', 'gh', 'npm', 'cargo') { if (-not (Get-Command $tool -ErrorAction SilentlyContinue)) { throw "$tool is not installed." } }
    git rev-parse --git-dir *> $null
    if ($LASTEXITCODE -ne 0) { throw 'This folder is not a git repository yet.' }
    $branch = (git rev-parse --abbrev-ref HEAD).Trim()
    if ($branch -ne 'main') { throw "Releases are made from main; this is $branch." }
    if (-not (git remote)) { throw 'There is no remote to push to.' }
    gh auth status *> $null
    if ($LASTEXITCODE -ne 0) { throw 'The GitHub CLI is not logged in: gh auth login' }

    $conf = Join-Path $root 'src-tauri\tauri.conf.json'
    $cargo = Join-Path $root 'src-tauri\Cargo.toml'
    $current = (Read-Text $conf | ConvertFrom-Json).version
    if (-not $Version) {
        $parts = $current.Split('.') | ForEach-Object { [int]$_ }
        switch ($Bump) {
            'major' { $parts = ($parts[0] + 1), 0, 0 }
            'minor' { $parts = $parts[0], ($parts[1] + 1), 0 }
            default { $parts = $parts[0], $parts[1], ($parts[2] + 1) }
        }
        $Version = $parts -join '.'
    }
    if ($Version -notmatch '^\d+\.\d+\.\d+$') { throw "$Version is not a version like 1.2.3." }
    if ([version]$Version -lt [version]$current) { throw "$Version is older than $current; a phone does not install an older version over a newer one." }
    $tag = "v$Version"
    if (git tag --list $tag) { throw "$tag exists already." }
    Invoke-Checked 'Asking the remote for its tags' { git ls-remote --exit-code origin HEAD | Out-Null }
    if (git ls-remote --tags origin $tag) { throw "$tag is published already." }

    if ($Version -ne $current) {
        Invoke-Checked 'npm version' { npm version $Version --no-git-tag-version --allow-same-version | Out-Null }
        Write-Text $conf ([regex]'("version"\s*:\s*")[^"]+(")').Replace((Read-Text $conf), "`${1}$Version`${2}", 1)
        Write-Text $cargo ([regex]'(?m)^(version\s*=\s*")[^"]+(")').Replace((Read-Text $cargo), "`${1}$Version`${2}", 1)
    }
    Write-Host "Drums Tune $Version (was $current)"

    if (-not $SkipTests) {
        Push-Location (Join-Path $root 'src-tauri')
        try { Invoke-Checked 'The tests' { cargo test --lib } } finally { Pop-Location }
    }
    & (Join-Path $PSScriptRoot 'build-android.ps1') -Targets $Targets
    $abi = if ($Targets.Count -gt 1) { 'universal' } elseif ($Targets[0] -eq 'aarch64') { 'arm64' } else { $Targets[0] }
    $apk = Join-Path $root "dist\Drums-Tune-$Version-android-$abi.apk"
    if (-not (Test-Path $apk)) { throw "$apk was not built." }

    Invoke-Checked 'git add' { git add -A }
    git diff --cached --quiet
    if ($LASTEXITCODE -ne 0) { Invoke-Checked 'git commit' { git commit -m "Release $tag" | Out-Null } }
    Invoke-Checked 'git tag' { git tag -a $tag -m "Drums Tune $Version" }
    Invoke-Checked 'git push' { git push origin main }
    Invoke-Checked 'git push (the tag)' { git push origin $tag }
    if ($Notes) {
        Invoke-Checked 'gh release create' { gh release create $tag $apk --title "Drums Tune $Version" --notes $Notes }
    } else {
        Invoke-Checked 'gh release create' { gh release create $tag $apk --title "Drums Tune $Version" --generate-notes }
    }
    Write-Host "Published $tag. Open the app on the phone: it offers the update."
} finally {
    Pop-Location
}
