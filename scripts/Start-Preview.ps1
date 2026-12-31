$ErrorActionPreference='Stop'
$root=(Resolve-Path (Join-Path $PSScriptRoot '..')).Path
Set-Location -LiteralPath $root
$local=Join-Path $root '.local'
$env:TEMP=Join-Path $root '.tmp';$env:TMP=$env:TEMP;$env:NPM_CONFIG_CACHE=Join-Path $root '.npm-cache';$env:NEXT_TELEMETRY_DISABLED='1'
if(!(Test-Path -LiteralPath '.env')){throw 'Run scripts/Initialize-Local.ps1 first.'}
$node=Join-Path $root 'node_modules/node/bin/node.exe'
if(!(Test-Path -LiteralPath $node)){throw 'Install local dependencies first.'}
$pg=$env:PG_BIN
if(!$pg){$pg='D:\TravelMarketplace\.editor\postgres\pgsql\bin'}
if(Test-Path -LiteralPath (Join-Path $local 'pg')){
  & (Join-Path $pg 'pg_ctl.exe') -D (Join-Path $local 'pg') status | Out-Null
  if($LASTEXITCODE -ne 0){
   & (Join-Path $pg 'pg_ctl.exe') -D (Join-Path $local 'pg') -l (Join-Path $local 'postgres.log') -o '-h 127.0.0.1 -p 55435' -w start
   if($LASTEXITCODE -ne 0){throw 'Could not start dedicated PostgreSQL cluster.'}
  }
}
if((Get-Content -LiteralPath ".env" | Where-Object {$_ -eq "DEMO_MODE=true"})){npm run seed; if($LASTEXITCODE -ne 0){throw "Demo seed could not be refreshed."}}
function Check-Http($url){try{$r=Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 10;return ($r.StatusCode -eq 200)}catch{return $false}}
function PortOpen($port){$c=[Net.Sockets.TcpClient]::new();try{return $c.ConnectAsync('127.0.0.1',$port).Wait(750) -and $c.Connected}catch{return $false}finally{$c.Dispose()}}
function Wait-Http($url,$seconds){for($i=0;$i -lt $seconds;$i+=2){if(Check-Http $url){return};Start-Sleep -Seconds 2};throw "Could not reach $url; check logs in .local"}
if(!(Check-Http 'http://127.0.0.1:4311/api/health')){
 if(!(PortOpen 4311)){
  npm run build -w @surplus/api
  if($LASTEXITCODE -ne 0){throw 'API build failed'}
  Start-Process -FilePath $node -WorkingDirectory $root -ArgumentList 'apps/api/dist/main.js' -WindowStyle Hidden -RedirectStandardOutput "$local/api-start.out.log" -RedirectStandardError "$local/api-start.err.log"
 }
 Wait-Http 'http://127.0.0.1:4311/api/health' 35
}
if(!(Check-Http 'http://127.0.0.1:4310/')){
 if(!(PortOpen 4310)){
  Start-Process -FilePath $node -WorkingDirectory "$root/apps/web" -ArgumentList '../../node_modules/next/dist/bin/next','dev','--webpack','--hostname','127.0.0.1','--port','4310' -WindowStyle Hidden -RedirectStandardOutput "$local/web-start.out.log" -RedirectStandardError "$local/web-start.err.log"
 }
 Wait-Http 'http://127.0.0.1:4310/' 65
}
Start-Process 'http://127.0.0.1:4310/'
