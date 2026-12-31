'use strict';

const { execFile } = require('child_process');
const fs = require('fs');
const http = require('http');
const https = require('https');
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

  const psB64 = Buffer.from(psLines, 'utf16le').toString('base64');
  // Instalador de 1 sola vez: guarda el script en %LOCALAPPDATA%\SlackC, crea acceso directo oculto en shell:startup y lo inicia ya
  return [
    '@echo off',
    'title SlackC - Instalador de Escaner Automatico (Windows)',
    'set "APP_DIR=%LOCALAPPDATA%\\SlackC"',
    'if not exist "%APP_DIR%" mkdir "%APP_DIR%"',
    'set "VBS_FILE=%APPDATA%\\Microsoft\\Windows\\Start Menu\\Programs\\Startup\\SlackC-Escaner.vbs"',
    '(',
    '  echo Set WshShell = CreateObject("WScript.Shell"^)',
    `  echo WshShell.Run "powershell.exe -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -EncodedCommand ${psB64}", 0, False`,
    ') > "%VBS_FILE%"',
    'echo.',
    'echo [OK] Conector instalado en el inicio automatico de Windows.',
    'echo Iniciando conector en segundo plano...',
    'wscript.exe "%VBS_FILE%"',
    'echo Listo! Ya puedes cerrar esta ventana; el escaner quedara activo siempre que enciendas la PC.',
    'timeout /t 4 >nul',
  ].join('\r\n');
}

/**
 * Extrae etiquetas XML de modelo/nombre/ubicación sin depender del prefijo de namespace.
 */
function parseEsclInfo(xml, cleanIp) {
  const getTag = (tag) => {
    const re = new RegExp(`<(?:\\w+:)?${tag}>([^<]+)<\\/(?:\\w+:)?${tag}>`, 'i');
    const m = xml.match(re);
    return m ? m[1].trim() : '';
  };
  const makeModel = getTag('MakeAndModel') || getTag('ModelName') || getTag('FriendlyName') || getTag('ScannerName');
  const location = getTag('Location');
  const baseName = makeModel || `Impresora eSCL`;
  const fullName = location ? `${baseName} (${location}) — ${cleanIp}` : `${baseName} — ${cleanIp}`;
  return { makeModel: baseName, location, fullName };
}

/**
 * Prueba conectividad eSCL (AirScan) contra una IP de impresora en red desde el servidor Linux.
 */
function checkEsclScanner(ip, timeoutMs = 3000) {
  const cleanIp = String(ip || '').trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
  if (!cleanIp) return Promise.resolve({ ok: false, error: 'IP inválida.' });

  const tryProto = (proto, port) =>
    new Promise((resolve) => {
      const mod = proto === 'https' ? https : http;
      const req = mod.request(
        {
          hostname: cleanIp,
          port,
          path: '/eSCL/ScannerCapabilities',
          method: 'GET',
          timeout: timeoutMs,
          rejectUnauthorized: false,
        },
        (res) => {
          let body = '';
          res.on('data', (c) => (body += c));
          res.on('end', () => {
            if (res.statusCode >= 200 && res.statusCode < 300 && /ScannerCapabilities/i.test(body)) {
              const info = parseEsclInfo(body, cleanIp);
              resolve({ ok: true, ip: cleanIp, proto, port, name: info.fullName, model: info.makeModel });
            } else {
              resolve({ ok: false });
            }
          });
        }
      );
      req.on('error', () => resolve({ ok: false }));
      req.on('timeout', () => {
        req.destroy();
        resolve({ ok: false });
      });
      req.end();
    });

  return tryProto('http', 80).then((r) => (r.ok ? r : tryProto('https', 443)));
}

let esclCache = { ts: 0, devices: [] };
const ESCL_CACHE_TTL_MS = 120 * 1000;

/**
 * Escanea automáticamente el rango 192.168.0.120 - 192.168.0.254 buscando impresoras eSCL.
 */
async function discoverEsclScanners({ subnet = '192.168.0', startIp = 120, endIp = 254, forceRefresh = false } = {}) {
  const now = Date.now();
  if (!forceRefresh && esclCache.devices.length > 0 && (now - esclCache.ts) < ESCL_CACHE_TTL_MS) {
    return esclCache.devices;
  }

  const ips = [];
  for (let i = startIp; i <= endIp; i++) {
    ips.push(`${subnet}.${i}`);
  }

  const found = [];
  const CONCURRENCY = 28;
  for (let i = 0; i < ips.length; i += CONCURRENCY) {
    const batch = ips.slice(i, i + CONCURRENCY);
    const results = await Promise.all(batch.map((ip) => checkEsclScanner(ip, 1100)));
    results.forEach((r) => {
      if (r && r.ok) {
        found.push({
          id: `escl::${r.ip}`,
          ip: r.ip,
          name: r.name,
          model: r.model,
          source: 'escl-ip',
        });
      }
    });
  }

  esclCache = { ts: Date.now(), devices: found };
  return found;
}

/**
 * Escanea una página directamente por IP usando protocolo eSCL (AirScan).
 */
async function scanEsclByIp({ ip, dpi = 200, mode = 'Color', destPath }) {
  const cap = await checkEsclScanner(ip);
  if (!cap.ok) {
    throw new Error(`El servidor no pudo conectarse por eSCL a la impresora ${ip}. Si está en otro segmento sin ruta desde el servidor, usa el conector automático en la PC Windows.`);
  }

  const cleanIp = String(ip || '').trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
  const cleanDpi = [100, 150, 200, 300].includes(Number(dpi)) ? Number(dpi) : 200;
  const colorMode = mode === 'Gray' ? 'Grayscale8' : 'RGB24';
  const mod = cap.proto === 'https' ? https : http;

  const xmlBody = `<?xml version="1.0" encoding="UTF-8"?>
<scan:ScanSettings xmlns:pwg="http://www.pwg.org/schemas/2010/12/sm" xmlns:scan="http://schemas.hp.com/imaging/escl/2011/05/03">
  <pwg:Version>2.6</pwg:Version>
  <scan:Intent>Document</scan:Intent>
  <pwg:ScanRegions>
    <pwg:ScanRegion>
      <pwg:Height>3300</pwg:Height>
      <pwg:Width>2550</pwg:Width>
      <pwg:XOffset>0</pwg:XOffset>
      <pwg:YOffset>0</pwg:YOffset>
      <pwg:ContentRegionUnits>escl:ThreeHundredthsOfInches</pwg:ContentRegionUnits>
    </pwg:ScanRegion>
  </pwg:ScanRegions>
  <scan:ColorMode>${colorMode}</scan:ColorMode>
  <scan:XResolution>${cleanDpi}</scan:XResolution>
  <scan:YResolution>${cleanDpi}</scan:YResolution>
  <pwg:DocumentFormat>image/jpeg</pwg:DocumentFormat>
</scan:ScanSettings>`;

  const jobLocation = await new Promise((resolve, reject) => {
    const req = mod.request(
      {
        hostname: cleanIp,
        port: cap.port,
        path: '/eSCL/ScanJobs',
        method: 'POST',
        timeout: 15000,
        rejectUnauthorized: false,
        headers: {
          'Content-Type': 'text/xml',
          'Content-Length': Buffer.byteLength(xmlBody),
        },
      },
      (res) => {
        res.resume();
        if (res.statusCode === 201 && res.headers.location) {
          resolve(res.headers.location);
        } else {
          reject(new Error(`La impresora rechazó el trabajo de escaneo (HTTP ${res.statusCode}).`));
        }
      }
    );
    req.on('error', reject);
    req.on('timeout', () => {
      req.destroy();
      reject(new Error('Tiempo de espera agotado al iniciar escaneo eSCL.'));
    });
    req.write(xmlBody);
    req.end();
  });

  const rawJobPath = jobLocation.startsWith('http') ? new URL(jobLocation).pathname : jobLocation;
  const cleanJobPath = rawJobPath.replace(/\/$/, '');
  const docPath = `${cleanJobPath}/NextDocument`;

  const closeEsclJob = () =>
    new Promise((resolve) => {
      const req = mod.request(
        {
          hostname: cleanIp,
          port: cap.port,
          path: cleanJobPath,
          method: 'DELETE',
          timeout: 3000,
          rejectUnauthorized: false,
        },
        (res) => {
          res.resume();
          resolve();
        }
      );
      req.on('error', () => resolve());
      req.on('timeout', () => {
        req.destroy();
        resolve();
      });
      req.end();
    });

  try {
    await new Promise((resolve, reject) => {
      const req = mod.request(
        {
          hostname: cleanIp,
          port: cap.port,
          path: docPath,
          method: 'GET',
          timeout: 60000,
          rejectUnauthorized: false,
        },
        (res) => {
          if (res.statusCode < 200 || res.statusCode >= 300) {
            res.resume();
            return reject(new Error(`No se pudo descargar la imagen escaneada (HTTP ${res.statusCode}).`));
          }
          const out = fs.createWriteStream(destPath);
          res.pipe(out);
          out.on('finish', () => out.close(resolve));
          out.on('error', reject);
        }
      );
      req.on('error', reject);
      req.on('timeout', () => {
        req.destroy();
        reject(new Error('Tiempo de espera agotado descargando el escaneo.'));
      });
      req.end();
    });
  } finally {
    // Cerrar explícitamente el trabajo eSCL para que la pantalla de la impresora vuelva a "Listo"
    await closeEsclJob();
  }

  return destPath;
}

module.exports = {
  listServerScanners,
  scanOnServer,
  getWindowsBridgeBat,
  checkEsclScanner,
  discoverEsclScanners,
  scanEsclByIp,
};

