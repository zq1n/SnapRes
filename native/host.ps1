param([string]$CacheDir)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

. (Join-Path $PSScriptRoot 'common.ps1')

$out = [Console]::Out
$in = [Console]::In

try {
    Import-SnapResNative -CacheDir $CacheDir
} catch {
    $out.WriteLine('{"fatal":true}')
    exit 1
}

$out.WriteLine('{"ready":true}')

while ($true) {
    $line = $in.ReadLine()
    if ($null -eq $line) { break }
    if (-not $line.Trim()) { continue }

    $id = 0
    try {
        $request = $line | ConvertFrom-Json
        $id = [int]$request.id
        switch ($request.op) {
            'context' {
                $out.WriteLine('{"id":' + $id + ',"ok":true,"data":' + [SnapResNative]::ContextJson() + '}')
            }
            'apply' {
                $code = [SnapResNative]::Apply([int]$request.w, [int]$request.h, [int]$request.hz)
                $out.WriteLine('{"id":' + $id + ',"ok":true,"data":' + $code + '}')
            }
            'colorsave' {
                [SnapResNative]::SaveColor()
                $out.WriteLine('{"id":' + $id + ',"ok":true,"data":1}')
            }
            'colorrestore' {
                [SnapResNative]::RestoreColor()
                $out.WriteLine('{"id":' + $id + ',"ok":true,"data":1}')
            }
            'quit' {
                exit 0
            }
            default {
                $out.WriteLine('{"id":' + $id + ',"ok":false}')
            }
        }
    } catch {
        $out.WriteLine('{"id":' + $id + ',"ok":false}')
    }
}
