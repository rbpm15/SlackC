# Script PowerShell para sincronizar automáticamente el Excel más reciente de SO1 o SO2 hacia SlackC
# Uso en Tarea Programada de Windows (cada día o cada hora):
#   powershell.exe -ExecutionPolicy Bypass -File "C:\sync_cartera\sync_cartera.ps1" -Cartera "SO1" -CarpetaExcel "C:\ReportesCartera"

param(
  [string]$ServidorUrl = "http://192.168.20.181:3000",
  [string]$ApiKey = "SlacIA_Cartera_Sync_2026",
  [ValidateSet("AUTO", "SO1", "SO2")]
  [string]$Cartera = "AUTO",
  [string]$CarpetaExcel = "C:\ReportesCartera"
)

$ultimoExcel = Get-ChildItem -Path $CarpetaExcel -Filter "*.xlsx" |
  Sort-Object LastWriteTime -Descending |
  Select-Object -First 1

if (-not $ultimoExcel) {
  Write-Host "No se encontró ningún archivo .xlsx en $CarpetaExcel"
  exit 1
}

Write-Host "Enviando $($ultimoExcel.FullName) ($Cartera) a $ServidorUrl/api/cartera/upload ..."

curl.exe -s -X POST "$ServidorUrl/api/cartera/upload" `
  -H "x-cartera-key: $ApiKey" `
  -F "cartera=$Cartera" `
  -F "servidor=$env:COMPUTERNAME" `
  -F "file=@$($ultimoExcel.FullName)"

Write-Host ""

