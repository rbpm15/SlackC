# Sincronización Automática de Cartera (SO1 y SO2)

Para evitar saturar el sistema o tener que conectar bases de datos remotas en tiempo real, cada uno de los 2 servidores donde tu programa genera el Excel (`SO1` y `SO2`) puede enviar el `.xlsx` generado directamente a SlackC mediante `POST /api/cartera/upload`.

## 1. Clave de sincronización
En el archivo `.env` del servidor SlackC puedes definir (opcional, por defecto usa `SlacIA_Cartera_Sync_2026`):
```env
CARTERA_SYNC_KEY=SlacIA_Cartera_Sync_2026
```

## 2. Si los servidores de SO1 y SO2 son Windows
Copia `sync_cartera.ps1` a cada servidor y créale una **Tarea Programada de Windows** (por ejemplo cada hora o justo después de que tu programa genere el Excel):
- **Servidor SO1:**
  ```powershell
  powershell.exe -ExecutionPolicy Bypass -File "C:\sync_cartera\sync_cartera.ps1" -Cartera "SO1" -CarpetaExcel "C:\Ruta\Donde\Genera\SO1" -ServidorUrl "http://192.168.20.181:3000"
  ```
- **Servidor SO2:**
  ```powershell
  powershell.exe -ExecutionPolicy Bypass -File "C:\sync_cartera\sync_cartera.ps1" -Cartera "SO2" -CarpetaExcel "C:\Ruta\Donde\Genera\SO2" -ServidorUrl "http://192.168.20.181:3000"
  ```

## 3. Si los servidores son Linux
Usa `sync_cartera.sh` en `crontab -e`:
```cron
5 8,13,18 * * * /srv/sync_cartera.sh SO1 /ruta/reportes_so1 http://192.168.20.181:3000
```

## 4. Subida manual en cualquier momento
Desde cualquier computadora dentro de SlackC, abre **📊 Base de Cartera → Importar Excel**, elige el archivo `.xlsx` y el sistema detecta automáticamente si es `S.O.1` o `S.O.2` y actualiza todos los saldos en menos de 1 segundo.

