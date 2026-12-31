'use strict';

const { execFile } = require('child_process');
const fs = require('fs');
const path = require('path');

/**
 * Lista escáneres conectados al servidor (SANE en Linux o WIA en Windows).
 * @returns {Promise<{ ok: boolean, platform: string, devices: Array<{ id: string, name: string, source: string }>, message?: string }>}
 */
function listServerScanners() {
  return new Promise((resolve) => {
    if (process.platform === 'win32') {
      const psScript = `
        $ErrorActionPreference = 'Stop'
        $dm = New-Object -ComObject WIA.DeviceManager
        $list = @()
        foreach ($info in $dm.DeviceInfos) {
          if ($info.Type -eq 1) {
            $name = $info.Properties('Name').Value
            $list += [PSCustomObject]@{ id = $info.DeviceID; name = [string]$name; source = 'server-wia' }
          }
        }
        $list | ConvertTo-Json -Compress
      `;
      execFile('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', psScript], { timeout: 10000 }, (err, stdout) => {
        if (err) {
          return resolve({ ok: true, platform: 'win32', devices: [], message: 'No se detectaron escáneres WIA en el servidor.' });
        }
        try {
          const parsed = stdout.trim() ? JSON.parse(stdout.trim()) : [];
          const arr = Array.isArray(parsed) ? parsed : [parsed];
          return resolve({ ok: true, platform: 'win32', devices: arr.filter(Boolean) });
        } catch {
          return resolve({ ok: true, platform: 'win32', devices: [] });
        }
      });
      return;
    }

    // Linux: intentar SANE (scanimage -L)
    execFile('scanimage', ['-f', '%d|%v %m|%t%n'], { timeout: 10000 }, (err, stdout) => {
      if (err) {
        return resolve({
          ok: true,
          platform: process.platform,
          devices: [],
          message: 'SANE (scanimage) no disponible o sin escáner conectado al servidor.',
        });
      }
      const devices = stdout
        .split('\n')
        .map(l => l.trim())
        .filter(Boolean)
        .map(line => {
          const [id, name] = line.split('|');
          return { id: id || line, name: (name || id || 'Escáner').trim(), source: 'server-sane' };
        });
      resolve({ ok: true, platform: process.platform, devices });
    });
  });
}

/**
 * Escanea una página usando el escáner conectado al servidor y guarda el PNG en destPath.
 * @param {{ deviceId: string, dpi?: number, mode?: string, destPath: string }} opts
 */
function scanOnServer({ deviceId, dpi = 200, mode = 'Color', destPath }) {
  return new Promise((resolve, reject) => {
    const cleanDpi = [100, 150, 200, 300].includes(Number(dpi)) ? Number(dpi) : 200;

    if (process.platform === 'win32') {
      const safeId = String(deviceId || '').replace(/'/g, "''");
      const safeOut = String(destPath).replace(/'/g, "''");
      const intent = mode === 'Gray' ? 2 : 1; // 1 = Color, 2 = Grayscale
      const psScript = `
        $ErrorActionPreference = 'Stop'
        $dm = New-Object -ComObject WIA.DeviceManager
        $devInfo = $null
        foreach ($info in $dm.DeviceInfos) {
          if ($info.Type -eq 1 -and ($info.DeviceID -eq '${safeId}' -or '${safeId}' -eq '')) {
            $devInfo = $info; break
          }
        }
        if (-not $devInfo) { throw 'Escáner no encontrado.' }
        $dev = $devInfo.Connect()
        $item = $dev.Items(1)
        try { $item.Properties('6146').Value = ${intent} } catch {}
        try { $item.Properties('6147').Value = ${cleanDpi} } catch {}
        try { $item.Properties('6148').Value = ${cleanDpi} } catch {}
        $img = $item.Transfer('{B96B3CAF-0728-11D3-9D7B-0000F81EF32E}')
        if (Test-Path '${safeOut}') { Remove-Item -Force '${safeOut}' }
        $img.SaveFile('${safeOut}')
      `;
      execFile('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', psScript], { timeout: 60000 }, (err, _stdout, stderr) => {
        if (err) return reject(new Error(stderr || err.message));
        if (!fs.existsSync(destPath)) return reject(new Error('No se generó el archivo escaneado.'));
        resolve(destPath);
      });
      return;
    }

    // Linux SANE
    const saneMode = mode === 'Gray' ? 'Gray' : 'Color';
    const args = ['--format=png', `--resolution=${cleanDpi}`, `--mode=${saneMode}`, '-o', destPath];
    if (deviceId) args.unshift(`--device-name=${deviceId}`);
    execFile('scanimage', args, { timeout: 60000 }, (err, _stdout, stderr) => {
      if (err) return reject(new Error(stderr || err.message));
      if (!fs.existsSync(destPath)) return reject(new Error('No se generó el archivo escaneado.'));
      resolve(destPath);
    });
  });
}

/**
 * Genera el script .bat (PowerShell WIA) para que cualquier PC Windows cliente
 * conecte su impresora/escáner USB o Wi-Fi con SlackC en http://127.0.0.1:17420
 */
function getWindowsBridgeBat() {
  const psLines = [
    '$ErrorActionPreference = "Stop"',
    '$listener = New-Object System.Net.HttpListener',
    '$listener.Prefixes.Add("http://127.0.0.1:17420/")',
    '$listener.Start()',
    'Write-Host "SlackC Escaner Bridge activo en http://127.0.0.1:17420 (no cierres esta ventana mientras escaneas)" -ForegroundColor Green',
    'while ($listener.IsListening) {',
    '  $ctx = $listener.GetContext()',
    '  $req = $ctx.Request',
    '  $res = $ctx.Response',
    '  $res.Headers.Add("Access-Control-Allow-Origin", "*")',
    '  $res.Headers.Add("Access-Control-Allow-Methods", "GET, POST, OPTIONS")',
    '  $res.Headers.Add("Access-Control-Allow-Headers", "Content-Type")',
    '  if ($req.HttpMethod -eq "OPTIONS") { $res.StatusCode = 204; $res.Close(); continue }',
    '  try {',
    '    if ($req.Url.AbsolutePath -eq "/scanners") {',
    '      $dm = New-Object -ComObject WIA.DeviceManager',
    '      $list = @()',
    '      foreach ($info in $dm.DeviceInfos) {',
    '        if ($info.Type -eq 1) {',
    '          $list += [PSCustomObject]@{ id = $info.DeviceID; name = [string]$info.Properties("Name").Value; source = "windows-wia" }',
    '        }',
    '      }',
    '      $json = ConvertTo-Json -InputObject @($list) -Compress',
    '      $buf = [System.Text.Encoding]::UTF8.GetBytes("{`"ok`":true,`"devices`":$json}")',
    '      $res.ContentType = "application/json; charset=utf-8"',
    '      $res.OutputStream.Write($buf, 0, $buf.Length)',
    '    } elseif ($req.Url.AbsolutePath -eq "/scan" -and $req.HttpMethod -eq "POST") {',
    '      $sr = New-Object System.IO.StreamReader($req.InputStream)',
    '      $body = $sr.ReadToEnd() | ConvertFrom-Json',
    '      $dm = New-Object -ComObject WIA.DeviceManager',
    '      $devInfo = $null',
    '      foreach ($info in $dm.DeviceInfos) {',
    '        if ($info.Type -eq 1 -and ($info.DeviceID -eq $body.deviceId -or -not $body.deviceId)) { $devInfo = $info; break }',
    '      }',
    '      if (-not $devInfo) { throw "No se encontro escaner WIA." }',
    '      $dev = $devInfo.Connect()',
    '      $item = $dev.Items(1)',
    '      $dpi = if ($body.dpi) { [int]$body.dpi } else { 200 }',
    '      $intent = if ($body.mode -eq "Gray") { 2 } else { 1 }',
    '      try { $item.Properties("6146").Value = $intent } catch {}',
    '      try { $item.Properties("6147").Value = $dpi } catch {}',
    '      try { $item.Properties("6148").Value = $dpi } catch {}',
    '      $img = $item.Transfer("{B96B3CAF-0728-11D3-9D7B-0000F81EF32E}")',
    '      $tmp = [System.IO.Path]::Combine([System.IO.Path]::GetTempPath(), "slackc_scan_" + [Guid]::NewGuid().ToString("N") + ".png")',
    '      $img.SaveFile($tmp)',
    '      $bytes = [System.IO.File]::ReadAllBytes($tmp)',
    '      Remove-Item -Force $tmp -ErrorAction SilentlyContinue',
    '      $res.ContentType = "image/png"',
    '      $res.OutputStream.Write($bytes, 0, $bytes.Length)',
    '    } else {',
    '      $res.StatusCode = 404',
    '    }',
    '  } catch {',
    '    $errMsg = $_.Exception.Message.Replace("`"", "\`"")',
    '    $buf = [System.Text.Encoding]::UTF8.GetBytes("{`"ok`":false,`"error`":`"$errMsg`"}")',
    '    $res.StatusCode = 500',
    '    $res.ContentType = "application/json; charset=utf-8"',
    '    $res.OutputStream.Write($buf, 0, $buf.Length)',
    '  }',
    '  $res.Close()',
    '}',
  ].join('\r\n');

  const b64 = Buffer.from(psLines, 'utf16le').toString('base64');
  return [
    '@echo off',
    'title SlackC - Conector de Escaner Windows (WIA)',
    'echo Iniciando conector local de escaner para SlackC...',
    `powershell -NoProfile -ExecutionPolicy Bypass -EncodedCommand ${b64}`,
    'pause',
  ].join('\r\n');
}

module.exports = {
  listServerScanners,
  scanOnServer,
  getWindowsBridgeBat,
};

