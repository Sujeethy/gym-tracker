param([string]$Platform="$env:LOCALAPPDATA\IronLogTools\android-35",[string]$Tools="$env:LOCALAPPDATA\IronLogTools\android-15")
$ErrorActionPreference="Stop"
$root="$env:LOCALAPPDATA\IronLogTools"
$work=Join-Path $root ([guid]::NewGuid().ToString())
New-Item -ItemType Directory -Path "$work\classes" -Force | Out-Null
$jar=Join-Path $Platform "android.jar"
$apk=Join-Path $root "IronLog-Rest.apk"
function Invoke-BuildStep {
    $exe,$parameters=$args
    & $exe @parameters
    if ($LASTEXITCODE) { throw "$exe failed with $LASTEXITCODE" }
}
Push-Location $PSScriptRoot
try {
    New-Item -ItemType Directory -Path "$work\res\drawable" | Out-Null
    Copy-Item -LiteralPath "..\public\icons\icon-192.png" -Destination "$work\res\drawable\ironlog.png"
    Invoke-BuildStep "$Tools\aapt2.exe" compile --dir "$work\res" -o "$work\assets.zip"
    Invoke-BuildStep "$Tools\aapt2.exe" link "$work\assets.zip" -I $jar --manifest AndroidManifest.xml -o "$work\base.apk"
    Invoke-BuildStep javac --release 8 -encoding UTF-8 -classpath $jar -d "$work\classes" Bell.java Rest.java Setup.java
    Invoke-BuildStep jar cf "$work\code.jar" -C "$work\classes" .
    Invoke-BuildStep java -cp "$Tools\lib\d8.jar" com.android.tools.r8.D8 --min-api 26 --lib $jar --output $work "$work\code.jar"
    Invoke-BuildStep jar u0f "$work\base.apk" -C $work classes.dex
    Invoke-BuildStep "$Tools\zipalign.exe" -f 4 "$work\base.apk" "$work\aligned.apk"
    $store="$root\rest.p12"
    $secret="$root\rest.pass"
    if (!(Test-Path $store)) {
        [guid]::NewGuid().ToString('N') | Set-Content -Encoding ascii $secret
        Invoke-BuildStep keytool -genkeypair -alias rest -keystore $store "-storepass:file" $secret -keyalg RSA -keysize 3072 -validity 10000 -dname "CN=IronLog Rest Local"
    }
    Invoke-BuildStep java -jar "$Tools\lib\apksigner.jar" sign --ks $store --ks-pass "file:$secret" --out $apk "$work\aligned.apk"
    Invoke-BuildStep java -jar "$Tools\lib\apksigner.jar" verify --verbose $apk
    Get-FileHash $apk
} finally { Pop-Location }
