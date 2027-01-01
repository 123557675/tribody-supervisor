param([ValidateRange(1,65535)][int]$Port=8770,[switch]$OpenBrowser)
$ErrorActionPreference='Stop'
$node=Join-Path $env:USERPROFILE '.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe'
if(!(Test-Path $node)){ $node=(Get-Command node.exe).Source }
$cli=Get-Command codex.exe -ErrorAction SilentlyContinue
if($cli){$env:TRIBODY_CODEX=$cli.Source}
else {
  $env:TRIBODY_CODEX=(Get-ChildItem "$env:LOCALAPPDATA\OpenAI\Codex\bin\*\codex.exe" |
    Sort-Object LastWriteTime -Descending | Select-Object -First 1).FullName
}
if($OpenBrowser){
  $base="http://127.0.0.1:$Port"
  try { $status=Invoke-RestMethod "$base/api/status" -TimeoutSec 2 } catch { $status=$null }
  if($status.tools.gemini.path -eq (Join-Path $PSScriptRoot 'bin\agy.exe')){
    & explorer.exe $base
    exit 0
  }
}
$flags=@()
if($OpenBrowser){ $flags+='--open' }
& $node (Join-Path $PSScriptRoot 'server.js') $Port @flags
exit $LASTEXITCODE

