param(
    [string]$ResultFile
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

. (Join-Path $PSScriptRoot 'common.ps1')

$sharedDir = Join-Path $env:ProgramData 'SnapRes'
$logPath = Join-Path $sharedDir 'scaling-debug.log'

function Log {
    param([string]$Message)
    Write-SnapResLog -Path $logPath -Message $Message
}

if ($ResultFile) {
    Log "Elevated branch start. ResultFile=$ResultFile"

    function Write-Result {
        param([string]$Value)
        try {
            Set-Content -Path $ResultFile -Value $Value -Encoding ASCII -ErrorAction Stop
        } catch {
            Log "FAILED to write result '$Value': $($_.Exception.Message)"
        }
    }

    function Get-GpuVendor {
        try {
            $controllers = Get-CimInstance -ClassName Win32_VideoController -ErrorAction Stop |
                Where-Object { $_.CurrentHorizontalResolution -gt 0 }
            if (-not $controllers) {
                $controllers = Get-CimInstance -ClassName Win32_VideoController -ErrorAction Stop
            }
            foreach ($c in $controllers) {
                $text = "$($c.Name) $($c.AdapterCompatibility)"
                if ($text -match 'NVIDIA') { return 'nvidia' }
                if ($text -match 'AMD|Advanced Micro Devices|Radeon') { return 'amd' }
                if ($text -match 'Intel') { return 'intel' }
            }
        } catch {
            Log "Get-GpuVendor failed: $($_.Exception.Message)"
        }
        return 'unknown'
    }

    function Restart-DisplayAdapters {
        $adapters = @(Get-PnpDevice -Class Display -PresentOnly -ErrorAction SilentlyContinue |
            Where-Object { $_.Status -eq 'OK' -and $_.InstanceId -like 'PCI\*' })

        if ($adapters.Count -eq 0) {
            Log 'No display adapters found to restart.'
            return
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
        Start-Sleep -Milliseconds 1500
    }

    try {
        $vendor = Get-GpuVendor
        Log "Detected vendor: $vendor"

        $configRoot = 'HKLM:\SYSTEM\CurrentControlSet\Control\GraphicsDrivers\Configuration'
        if (-not (Test-Path -LiteralPath $configRoot)) {
            Log 'Configuration key not found.'
            Write-Result 'error'
            exit 0
        }

        $touched = 0
        Get-ChildItem -LiteralPath $configRoot -Recurse -ErrorAction SilentlyContinue |
            ForEach-Object {
                $key = $_.PSPath
                $props = Get-ItemProperty -LiteralPath $key -ErrorAction SilentlyContinue
                if ($null -eq $props) { return }
                if ($props.PSObject.Properties.Name -contains 'Scaling') {
                    try {
                        Set-ItemProperty -LiteralPath $key -Name 'Scaling' -Value 3 -Type DWord -ErrorAction Stop
                        $touched++
                    } catch {
                        Log "FAILED on '$key': $($_.Exception.Message)"
                    }
                }
            }

        Log "Registry values updated: $touched"

        $cacheDir = Join-Path $sharedDir 'native-cache'
        Import-SnapResNative -CacheDir $cacheDir

        $context = [SnapResNative]::ContextJson() | ConvertFrom-Json
        $current = $context.current
        $width = 0
        $height = 0
        $hz = 0
        if ($current -and $current.Count -ge 2 -and $current[0] -gt 0 -and $current[1] -gt 0) {
            $width = [int]$current[0]
            $height = [int]$current[1]
            $hz = if ($current.Count -ge 3 -and $current[2] -gt 0) { [int]$current[2] } else { 0 }
        }

        [SnapResNative]::SaveColor()
        Restart-DisplayAdapters

        if ($width -gt 0 -and $height -gt 0) {
            [SnapResNative]::Apply($width, $height, $hz) | Out-Null
        }

        Start-Sleep -Milliseconds 1200
        [SnapResNative]::RestoreColor()
        Start-Sleep -Milliseconds 1500
        [SnapResNative]::RestoreColor()

        Write-Result 'fixed'
    } catch {
        Log "Unhandled error in elevated branch: $($_.Exception.Message)"
        Write-Result 'error'
    }
    exit 0
}

try {
    if (-not (Test-Path $sharedDir)) {
        New-Item -Path $sharedDir -ItemType Directory -Force | Out-Null
    }
} catch {
    $sharedDir = $env:TEMP
}

$resultPath = Join-Path $sharedDir ("scaling-result_{0}.txt" -f ([guid]::NewGuid().ToString('N')))
if (Test-Path $resultPath) { Remove-Item $resultPath -Force -ErrorAction SilentlyContinue }

Log "Launcher start. IsAdmin=$(Test-IsAdmin) ResultPath=$resultPath"

if (Test-IsAdmin) {
    Start-Process -FilePath 'powershell.exe' -WindowStyle Hidden -Wait -ArgumentList @(
        '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
        '-File', "`"$PSCommandPath`"",
        '-ResultFile', "`"$resultPath`""
    ) | Out-Null
} else {
    try {
        Start-Process -FilePath 'powershell.exe' -Verb RunAs -WindowStyle Hidden -Wait -ArgumentList @(
            '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
            '-File', "`"$PSCommandPath`"",
            '-ResultFile', "`"$resultPath`""
        ) | Out-Null
    } catch {
        $msg = $_.Exception.Message
        Log "Start-Process -Verb RunAs threw: $msg"
        if ($msg -match 'cancel' -or $_.Exception.HResult -eq -2147023673) {
            Write-Output 'denied'
        } else {
            Write-Output 'error'
        }
        exit 0
    }
}

if (Test-Path $resultPath) {
    $result = (Get-Content -Path $resultPath -Raw).Trim()
    Remove-Item -Path $resultPath -Force -ErrorAction SilentlyContinue
    Write-Output $result
} else {
    Log 'Launcher found no result file after elevated process exited, treating as denied.'
    Write-Output 'denied'
}
