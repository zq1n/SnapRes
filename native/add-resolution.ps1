param(
    [Parameter(Mandatory = $true)][string]$InstancePath,
    [Parameter(Mandatory = $true)][string]$EdidVariants,
    [Parameter(Mandatory = $true)][int]$Width,
    [Parameter(Mandatory = $true)][int]$Height,
    [string]$ResultFile,
    [switch]$Remove
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

. (Join-Path $PSScriptRoot 'common.ps1')

$sharedDir = Join-Path $env:ProgramData 'SnapRes'
$logPath = Join-Path $sharedDir 'add-debug.log'

function Log {
    param([string]$Message)
    Write-SnapResLog -Path $logPath -Message $Message
}

if (-not $ResultFile) {
    try {
        if (-not (Test-Path -LiteralPath $sharedDir)) {
            New-Item -Path $sharedDir -ItemType Directory -Force | Out-Null
        }
    } catch {
        $sharedDir = $env:TEMP
    }

    $resultPath = Join-Path $sharedDir ("add-result_{0}.txt" -f [guid]::NewGuid().ToString('N'))
    $argList = @(
        '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
        '-File', "`"$PSCommandPath`"",
        '-InstancePath', "`"$InstancePath`"",
        '-EdidVariants', "`"$EdidVariants`"",
        '-Width', $Width,
        '-Height', $Height,
        '-ResultFile', "`"$resultPath`""
    )

    if ($Remove) { $argList += '-Remove' }

    Log "Launcher start. Target=${Width}x${Height} IsAdmin=$(Test-IsAdmin)"

    $process = $null
    try {
        if (Test-IsAdmin) {
            $process = Start-Process -FilePath 'powershell.exe' -WindowStyle Hidden -PassThru -ArgumentList $argList
        } else {
            $process = Start-Process -FilePath 'powershell.exe' -Verb RunAs -WindowStyle Hidden -PassThru -ArgumentList $argList
        }
    } catch {
        $msg = $_.Exception.Message
        Log "Start-Process threw: $msg"
        if ($msg -match 'cancel' -or $_.Exception.HResult -eq -2147023673) {
            [Console]::Out.WriteLine('denied')
        } else {
            [Console]::Out.WriteLine('error')
        }
        exit 0
    }

    [Console]::Out.WriteLine('granted')

    try {
        $process.WaitForExit()
    } catch {
        $deadline = (Get-Date).AddSeconds(150)
        while (-not (Test-Path -LiteralPath $resultPath) -and (Get-Date) -lt $deadline) {
            Start-Sleep -Milliseconds 300
        }
    }

    if (Test-Path -LiteralPath $resultPath) {
        $result = (Get-Content -LiteralPath $resultPath -Raw).Trim()
        Remove-Item -LiteralPath $resultPath -Force -ErrorAction SilentlyContinue
        [Console]::Out.WriteLine($result)
    } else {
        Log 'No result file after elevated process exited.'
        [Console]::Out.WriteLine('error')
    }
    exit 0
}

function Write-Result {
    param([string]$Value)
    try {
        Set-Content -LiteralPath $ResultFile -Value $Value -Encoding ASCII -ErrorAction Stop
        Log "Result '$Value'"
    } catch {
        Log "Could not write result '$Value': $($_.Exception.Message)"
    }
}

function Restart-DisplayAdapters {
    $adapters = @(Get-PnpDevice -Class Display -PresentOnly -ErrorAction SilentlyContinue |
        Where-Object { $_.Status -eq 'OK' -and $_.InstanceId -like 'PCI\*' })

    if ($adapters.Count -eq 0) {
        throw 'No display adapters found.'
    }

    foreach ($adapter in $adapters) {
        $disabled = $false
        try {
            Disable-PnpDevice -InstanceId $adapter.InstanceId -Confirm:$false -ErrorAction Stop
            $disabled = $true
            Start-Sleep -Milliseconds 600
        } catch {
            Log "Disable failed on '$($adapter.FriendlyName)': $($_.Exception.Message)"
        } finally {
            if ($disabled) {
                try {
                    Enable-PnpDevice -InstanceId $adapter.InstanceId -Confirm:$false -ErrorAction Stop
                } catch {
                    Log "Enable failed on '$($adapter.FriendlyName)': $($_.Exception.Message)"
                    & pnputil.exe /enable-device "$($adapter.InstanceId)" | Out-Null
                }
            }
        }
    }
}

function Wait-ForModeGone {
    param([int]$W, [int]$H, [int]$TimeoutSeconds)
    $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
    while ((Get-Date) -lt $deadline) {
        try {
            if (-not [SnapResNative]::HasMode($W, $H)) { return $true }
        } catch {
        }
        Start-Sleep -Milliseconds 400
    }
    return $false
}

function Wait-ForMode {
    param([int]$W, [int]$H, [int]$TimeoutSeconds)
    $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
    while ((Get-Date) -lt $deadline) {
        try {
            if ([SnapResNative]::HasMode($W, $H)) { return $true }
        } catch {
        }
        Start-Sleep -Milliseconds 400
    }
    return $false
}

$parametersPath = "SYSTEM\CurrentControlSet\Enum\$InstancePath\Device Parameters"
$params = $null
$previous = $null
$hadOverride = $false
$touched = $false

function Set-Override {
    param($Blocks)
    $override = $params.CreateSubKey('EDID_OVERRIDE')
    try {
        foreach ($name in $override.GetValueNames()) { $override.DeleteValue($name) }
        for ($i = 0; $i -lt $Blocks.Count; $i++) {
            $override.SetValue([string]$i, [byte[]]$Blocks[$i], [Microsoft.Win32.RegistryValueKind]::Binary)
        }
    } finally {
        $override.Close()
    }
}

function Restore-Override {
    if (-not $params) { return }
    if ($hadOverride) {
        $override = $params.CreateSubKey('EDID_OVERRIDE')
        try {
            foreach ($name in $override.GetValueNames()) { $override.DeleteValue($name) }
            foreach ($name in $previous.Keys) {
                $override.SetValue($name, [byte[]]$previous[$name], [Microsoft.Win32.RegistryValueKind]::Binary)
            }
        } finally {
            $override.Close()
        }
    } else {
        $params.DeleteSubKeyTree('EDID_OVERRIDE', $false)
    }
}

try {
    Log "Elevated start. Target=${Width}x${Height} Instance=$InstancePath"

    if ($InstancePath -notmatch '^DISPLAY\\[A-Za-z0-9]{3,10}\\[^\\]+$') {
        Write-Result 'error'
        exit 0
    }

    $variants = @()
    if ($EdidVariants -ne 'clear') {
        foreach ($variantText in $EdidVariants.Split('|')) {
            $blocks = @()
            foreach ($hex in $variantText.Split(',')) {
                $bytes = ConvertFrom-Hex $hex
                if (-not $bytes -or $bytes.Length -ne 128) { throw 'Invalid EDID block.' }
                $sum = 0
                foreach ($b in $bytes) { $sum += $b }
                if (($sum % 256) -ne 0) { throw 'EDID checksum mismatch.' }
                $header = @(0x00, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0x00)
                if ($blocks.Count -eq 0) {
                    for ($i = 0; $i -lt 8; $i++) {
                        if ($bytes[$i] -ne $header[$i]) { throw 'Invalid EDID header.' }
                    }
                }
                $blocks += , $bytes
            }
            if ($blocks.Count -eq 0 -or $blocks.Count -gt 4) { throw 'Invalid EDID block count.' }
            $variants += , $blocks
        }

        if ($variants.Count -eq 0 -or $variants.Count -gt 4) { throw 'Invalid variant count.' }
    }

    Import-SnapResNative -CacheDir (Join-Path $sharedDir 'cache')

    $params = [Microsoft.Win32.Registry]::LocalMachine.OpenSubKey($parametersPath, $true)
    if (-not $params) {
        Log 'Device Parameters key not found.'
        Write-Result 'error'
        exit 0
    }

    $existing = $params.OpenSubKey('EDID_OVERRIDE')
    if ($existing) {
        $hadOverride = $true
        $previous = @{}
        foreach ($name in $existing.GetValueNames()) {
            $previous[$name] = $existing.GetValue($name)
        }
        $existing.Close()
    }

    if ($Remove) {
        $touched = $true
        if ($EdidVariants -eq 'clear') {
            $params.DeleteSubKeyTree('EDID_OVERRIDE', $false)
        } else {
            Set-Override -Blocks $variants[0]
        }
        Log 'Override updated for removal. Restarting adapters.'
        Restart-DisplayAdapters
        if (Wait-ForModeGone -W $Width -H $Height -TimeoutSeconds 14) {
            Write-Result 'removed'
            exit 0
        }
        Log 'Mode still present after restart. Rolling back.'
        Restore-Override
        Restart-DisplayAdapters
        Write-Result 'not_applied'
        exit 0
    }

    $applied = $false
    foreach ($blocks in $variants) {
        $touched = $true
        Set-Override -Blocks $blocks
        Log "Override written ($($blocks.Count) block(s)). Restarting adapters."
        Restart-DisplayAdapters
        if (Wait-ForMode -W $Width -H $Height -TimeoutSeconds 14) {
            $applied = $true
            break
        }
        Log 'Mode not present after restart.'
    }

    if ($applied) {
        Write-Result 'added'
        exit 0
    }

    Log 'Rolling back.'
    Restore-Override
    Restart-DisplayAdapters
    Write-Result 'not_applied'
} catch {
    Log "Unhandled error: $($_.Exception.Message)"
    try {
        if ($touched) {
            Restore-Override
            Restart-DisplayAdapters
        }
    } catch {
        Log "Rollback failed: $($_.Exception.Message)"
    }
    Write-Result 'error'
} finally {
    if ($params) { $params.Close() }
}
exit 0
