# Builds the Android app: dist\Drums-Tune-<version>-android-<abi>.apk, signed and ready to install.
#
#   packaging\build-android.ps1                  the release APK for 64-bit ARM phones
#   packaging\build-android.ps1 -Targets aarch64,armv7     also for 32-bit ARM (a larger file)
#   packaging\build-android.ps1 -Debug           a debug build, signed with Android's debug key
#
# It needs a JDK (17 or newer), the Android SDK and NDK, and the Rust targets:
#   rustup target add aarch64-linux-android armv7-linux-androideabi
# JAVA_HOME, ANDROID_HOME and NDK_HOME are used when set. Otherwise the script looks where this
# project's tools were put: %LOCALAPPDATA%\Android\jdk\* and %LOCALAPPDATA%\Android\Sdk.
#
# The release is signed with %USERPROFILE%\.tauri\drums-tune.jks. The first run makes that key and
# writes its password to src-tauri\gen\android\key.properties (not in git). Keep a copy of both: a
# phone only takes an update that is signed with the key of the copy it has.
param(
    [string[]]$Targets = @('aarch64'),
    [switch]$Debug
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$android = Join-Path $env:LOCALAPPDATA 'Android'

function Find-Newest([string]$folder) {
    if (-not (Test-Path $folder)) { return $null }
    Get-ChildItem $folder -Directory | Sort-Object Name -Descending | Select-Object -First 1 -ExpandProperty FullName
}

if (-not $env:JAVA_HOME) { $env:JAVA_HOME = Find-Newest (Join-Path $android 'jdk') }
if (-not $env:ANDROID_HOME) { $env:ANDROID_HOME = Join-Path $android 'Sdk' }
if (-not $env:NDK_HOME) { $env:NDK_HOME = Find-Newest (Join-Path $env:ANDROID_HOME 'ndk') }
foreach ($name in 'JAVA_HOME', 'ANDROID_HOME', 'NDK_HOME') {
    $value = [Environment]::GetEnvironmentVariable($name)
    if (-not $value -or -not (Test-Path $value)) { throw "$name is not set and was not found under $android." }
}
$env:PATH = "$(Join-Path $env:JAVA_HOME 'bin');$env:PATH"

# The signing key, once.
$properties = Join-Path $root 'src-tauri\gen\android\key.properties'
if (-not $Debug -and -not (Test-Path $properties)) {
    $store = Join-Path $env:USERPROFILE '.tauri\drums-tune.jks'
    if (Test-Path $store) { throw "$store exists but $properties does not. Write key.properties for that key (storeFile, storePassword, keyAlias, keyPassword), or move the key away to make a new one." }
    New-Item -ItemType Directory -Force (Split-Path -Parent $store) | Out-Null
    $bytes = New-Object byte[] 24
    [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
    $password = [Convert]::ToBase64String($bytes) -replace '[^A-Za-z0-9]', 'x'
    & (Join-Path $env:JAVA_HOME 'bin\keytool.exe') -genkeypair -keystore $store -storetype PKCS12 -alias drums-tune -keyalg RSA -keysize 2048 -validity 10000 `
        -storepass $password -keypass $password -dname 'CN=Drums Tune, O=zeberity123' | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'keytool could not make the signing key.' }
    # A Java properties file: backslashes are escapes there, so the path is written with slashes.
    $lines = "storeFile=$($store -replace '\\', '/')", "storePassword=$password", 'keyAlias=drums-tune', "keyPassword=$password"
    [IO.File]::WriteAllLines($properties, $lines)
    Write-Host "Made the signing key $store; its password is in $properties. Keep a copy of both."
}

Push-Location $root
try {
    if (-not (Test-Path 'node_modules\@tauri-apps\cli')) { npm install; if ($LASTEXITCODE -ne 0) { throw 'npm install failed.' } }
    $arguments = @('tauri', 'android', 'build', '--apk', '--ci', '--target') + $Targets
    if ($Debug) { $arguments += '--debug' }
    npx @arguments
    if ($LASTEXITCODE -ne 0) { throw 'The build failed.' }
} finally {
    Pop-Location
}

$version = (Get-Content (Join-Path $root 'src-tauri\tauri.conf.json') -Raw | ConvertFrom-Json).version
$kind = if ($Debug) { 'debug' } else { 'release' }
$built = Get-ChildItem (Join-Path $root "src-tauri\gen\android\app\build\outputs\apk\universal\$kind") -Filter '*.apk' | Sort-Object LastWriteTime -Descending | Select-Object -First 1
if (-not $built) { throw 'The build left no APK.' }
if ($built.Name -like '*unsigned*') { Write-Warning 'The APK is not signed: a phone will not install it.' }
$abi = if ($Targets.Count -gt 1) { 'universal' } elseif ($Targets[0] -eq 'aarch64') { 'arm64' } else { $Targets[0] }
$suffix = if ($Debug) { '-debug' } else { '' }
$dist = Join-Path $root 'dist'
New-Item -ItemType Directory -Force $dist | Out-Null
$apk = Join-Path $dist "Drums-Tune-$version-android-$abi$suffix.apk"
Copy-Item $built.FullName $apk -Force
Write-Host "$apk ($([math]::Round((Get-Item $apk).Length / 1MB, 1)) MB)"
