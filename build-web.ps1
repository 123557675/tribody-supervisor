$ErrorActionPreference='Stop'
Push-Location $PSScriptRoot
try {
$net=Join-Path $env:windir 'Microsoft.NET\Framework64\v4.0.30319'
& "$net\csc.exe" /nologo /codepage:65001 /out:bin\GeminiWindow.exe /r:"$net\WPF\UIAutomationClient.dll" /r:"$net\WPF\UIAutomationTypes.dll" /r:"$net\WPF\WindowsBase.dll" /r:System.Web.Extensions.dll GeminiWindow.cs
if ($LASTEXITCODE -ne 0) {throw 'Failed to build GeminiWindow'}
} finally {Pop-Location}
