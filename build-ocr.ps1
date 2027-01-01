$net=Join-Path $env:windir 'Microsoft.NET\Framework64\v4.0.30319'
$meta=Join-Path $env:windir 'System32\WinMetadata'
Push-Location $PSScriptRoot
try {
  $refs=@('Media','Storage','Graphics','Foundation','Globalization') | ForEach-Object {"/r:$meta\Windows.$_.winmd"}
  & "$net\csc.exe" /nologo /r:"$net\System.Runtime.dll" /out:bin\LocalOcr.exe /r:"$net\System.Runtime.WindowsRuntime.dll" /r:"$net\System.Runtime.InteropServices.WindowsRuntime.dll" @refs LocalOcr.cs
  if($LASTEXITCODE){throw 'OCR build failed'}
}finally{Pop-Location}
