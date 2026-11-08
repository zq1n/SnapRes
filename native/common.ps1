function Import-SnapResNative {
    param([string]$CacheDir)

    if ('SnapResNative' -as [type]) { return }

    $source = [IO.File]::ReadAllText((Join-Path $PSScriptRoot 'SnapResNative.cs'))
    $sha = [Security.Cryptography.SHA1]::Create()
    $hash = ([BitConverter]::ToString($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($source))) -replace '-', '').Substring(0, 12)

    $dll = $null
    if ($CacheDir) {
        try {
            if (-not (Test-Path -LiteralPath $CacheDir)) {
                New-Item -Path $CacheDir -ItemType Directory -Force | Out-Null
            }
            $dll = Join-Path $CacheDir "SnapResNative_$hash.dll"
        } catch {
            $dll = $null
        }
    }

    if ($dll -and (Test-Path -LiteralPath $dll)) {
        try {
            Add-Type -Path $dll -ErrorAction Stop
            if ('SnapResNative' -as [type]) { return }
        } catch {
        }
    }

    if ($dll) {
        try {
            Add-Type -TypeDefinition $source -Language CSharp -OutputAssembly $dll -OutputType Library -ErrorAction Stop
            if (-not ('SnapResNative' -as [type])) {
                Add-Type -Path $dll -ErrorAction Stop
            }
            if ('SnapResNative' -as [type]) {
                Get-ChildItem -LiteralPath $CacheDir -Filter 'SnapResNative_*.dll' -ErrorAction SilentlyContinue |
                    Where-Object { $_.FullName -ne $dll } |
                    ForEach-Object { Remove-Item -LiteralPath $_.FullName -Force -ErrorAction SilentlyContinue }
                return
            }
        } catch {
        }
    }

    if (-not ('SnapResNative' -as [type])) {
        Add-Type -TypeDefinition $source -Language CSharp -ErrorAction Stop
    }
}

function Write-SnapResLog {
    param([string]$Path, [string]$Message)
    try {
        $dir = Split-Path -Parent $Path
        if (-not (Test-Path -LiteralPath $dir)) {
            New-Item -Path $dir -ItemType Directory -Force | Out-Null
        }
        if ((Test-Path -LiteralPath $Path) -and (Get-Item -LiteralPath $Path).Length -gt 200000) {
            $tail = Get-Content -LiteralPath $Path -Tail 200
            Set-Content -LiteralPath $Path -Value $tail -Encoding UTF8
        }
        $line = "[{0}] [{1}] {2}" -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $PID, $Message
        Add-Content -LiteralPath $Path -Value $line -Encoding UTF8
    } catch {
    }
}

function Test-IsAdmin {
    $id = [Security.Principal.WindowsIdentity]::GetCurrent()
    $principal = New-Object Security.Principal.WindowsPrincipal($id)
    return $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
}

function ConvertFrom-Hex {
    param([string]$Hex)
    if (-not $Hex -or ($Hex.Length % 2) -ne 0 -or $Hex -notmatch '^[0-9a-fA-F]+$') { return $null }
    $bytes = New-Object byte[] ($Hex.Length / 2)
    for ($i = 0; $i -lt $bytes.Length; $i++) {
        $bytes[$i] = [Convert]::ToByte($Hex.Substring($i * 2, 2), 16)
    }
    return , $bytes
}
