$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
Set-Location -LiteralPath $root
$local = Join-Path $root '.local'
$tmp = Join-Path $root '.tmp'
New-Item -ItemType Directory -Force -Path $local,$tmp,(Join-Path $root '.npm-cache') | Out-Null
$env:TEMP=$tmp; $env:TMP=$tmp; $env:NPM_CONFIG_CACHE=Join-Path $root '.npm-cache';$env:NEXT_TELEMETRY_DISABLED='1'
$pg=$env:PG_BIN
if(!$pg){$pg='D:\TravelMarketplace\.editor\postgres\pgsql\bin'}
if(!(Test-Path -LiteralPath (Join-Path $pg 'initdb.exe'))){throw 'Set PG_BIN to the absolute PostgreSQL binary directory before initializing.'}
if(!(Test-Path -LiteralPath '.env')){
  if(Test-Path -LiteralPath (Join-Path $local 'pg')){throw 'Existing database directory but no .env. Do not recreate; restore configuration.'}
  $bytes=New-Object byte[] 32; $rng=[Security.Cryptography.RandomNumberGenerator]::Create(); $rng.GetBytes($bytes); $rng.Dispose(); $pw=([BitConverter]::ToString($bytes)).Replace("-","").ToLowerInvariant()
  $pwfile=Join-Path $local 'pg-initpw'
  [IO.File]::WriteAllText($pwfile,$pw)
  & (Join-Path $pg 'initdb.exe') -D (Join-Path $local 'pg') -U surplus_local --auth=scram-sha-256 --pwfile=$pwfile --encoding=UTF8 --locale=C
  if($LASTEXITCODE -ne 0){throw 'Database initialization failed'}
  Remove-Item -LiteralPath $pwfile
  & (Join-Path $pg 'pg_ctl.exe') -D (Join-Path $local 'pg') -l (Join-Path $local 'postgres.log') -o '-h 127.0.0.1 -p 55435' -w start
  if($LASTEXITCODE -ne 0){throw 'Database start failed'}
  $env:PGPASSWORD=$pw
  & (Join-Path $pg 'createdb.exe') -h 127.0.0.1 -p 55435 -U surplus_local sharing_surplus
  if($LASTEXITCODE -ne 0){throw 'Database creation failed'}
  $uri=[UriBuilder]::new(); $uri.Scheme="postgresql"; $uri.Host="127.0.0.1"; $uri.Port=55435; $uri.Path="sharing_surplus"; $uri.UserName="surplus_local"; $uri.Password=$pw; $uri.Query="schema=public"
  [IO.File]::WriteAllText((Join-Path $root ".env"),("DATABASE_URL="+$uri.Uri.AbsoluteUri+"`nAPI_PORT=4311`nAPP_ORIGIN=http://127.0.0.1:4310`nDEMO_MODE=true`n"))
  Remove-Item Env:PGPASSWORD
}
npm ci --no-fund --no-audit
if($LASTEXITCODE -ne 0){throw 'Dependency installation failed.'}
npm run generate
if($LASTEXITCODE -ne 0){throw 'Client generation failed.'}
npm run migrate
if($LASTEXITCODE -ne 0){throw 'Migration failed.'}
npm run seed
if($LASTEXITCODE -ne 0){throw 'Seed failed.'}
Write-Output 'Local setup complete. Run Open-Preview.cmd.'
