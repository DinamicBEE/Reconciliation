# Levanta la pila del backend (coctel_midd, rama DEV) para desarrollar el portal y siembra las cuentas demo.
#   powershell -ExecutionPolicy Bypass -File dev-env/levantar-backend.ps1            # levanta + siembra
#   powershell -ExecutionPolicy Bypass -File dev-env/levantar-backend.ps1 -Down      # apaga (conserva datos)
#   ... -Reseed                                                                       # solo vuelve a aplicar la siembra
#
# No modifica el repo del backend: usa SU docker-compose.yml tal cual (--project-directory) con las variables
# de dev-env/.env y un nombre de proyecto propio (coctel_dev_v9) => volumen propio (coctel_dev_v9_coctel_postgres_data).
# El sufijo sube cada vez que DEV modifica la migración V1 (Flyway rechaza una base creada con el V1 anterior):
# v2 = V2-V4 fusionadas en V1 + catálogos + capture/core; v3 = tabla app_user_special_permission (roles CRUD);
# v4 = tiendas reales, homologación DIAN, capture_state y auditoría en texto (541c538);
# v5 = catálogos cargados (catalog_registry + catálogos DIAN), ns_id, usuario de integración NetSuite y netsuite-service
# (fae5944); v6 = esquema en inglés (employee, location, job_title...), conciliaciones, catálogos de NetSuite y
# reconciliation-service (ef1b0de); v7 = rama conciliations: conciliación ligada a sus reportes, 6 bancos/canales,
# estatus diferencia y sin_coincidencia (131475b); v8 = reglas DED del cruce: match_group de Rappi y solicitudes de
# asiento a NetSuite (1633d8c); v9 = efectivo fuera del cruce, relaciones manuales (action, note) y quitar
# archivos de una conciliacion (7c6164d). Los contenedores de una pila anterior con los mismos nombres (proyecto coctel_dev, docker run
# manual, ...) se ELIMINAN — solo los contenedores: sus volúmenes y datos quedan intactos para volver atrás.
#
# -BackendDir apunta a otra copia del back (p. ej. una exportación limpia de origin/DEV) sin tocar ..\coctel_midd.
#
# Rama DEV del front: por defecto levanta origin/DEV del back desde una copia limpia (..\coctel_midd_dev_origin, hecha con
# `git archive origin/DEV`), porque el worktree ..\coctel_midd.worktrees\DEV tiene commits locales propios. Proyecto
# coctel_rama_dev_v3 (v1 = 8909db7; v2 = b35d905; v3 = 28a6c3b: posibles duplicados entre bancos en la V1 y BD de la
# plataforma por defecto). Siempre con la Postgres LOCAL: perfil local-db y DB_HOST=postgres (ver dev-env/.env).
# Para actualizar la copia: borrar la carpeta y repetir `git archive origin/DEV | tar -x -C ..\coctel_midd_dev_origin`.
#
# Orden: base + migración -> siembra -> resto de servicios. La siembra va ANTES del auth-service: con app_user sin
# cuentas (la V1 solo crea netsuite@cocteldelmar.local, id 1) su AdminUserSeeder crearía un administrador con el
# id 2, que es el de admin@conciliacion.mx en la siembra.
#
# El Gateway queda en http://localhost:<GATEWAY_PORT> (8080 por defecto; proxy.conf.js lee el mismo valor de dev-env/.env).
param(
  [string]$BackendDir = (Join-Path $PSScriptRoot '..\..\coctel_midd_dev_origin'),
  [string]$Project = 'coctel_rama_dev_v3',
  [switch]$Down,
  [switch]$Reseed
)
$ErrorActionPreference = 'Stop'
$project = $Project
$backend = (Resolve-Path $BackendDir).Path
$envFile = Join-Path $PSScriptRoot '.env'
if (-not (Test-Path $envFile)) { Copy-Item (Join-Path $PSScriptRoot '.env.example') $envFile; Write-Host "Creado $envFile desde .env.example" }
# Puerto publicado del Gateway (GATEWAY_PORT en dev-env/.env, 8080 por defecto).
$gatewayPort = '8080'
$portLine = Select-String -Path $envFile -Pattern '^\s*GATEWAY_PORT\s*=\s*(\d+)' | Select-Object -First 1
if ($portLine) { $gatewayPort = $portLine.Matches[0].Groups[1].Value }
# --profile local-db: la Postgres local (en el compose de DEV es opcional; sin el perfil usaría la BD de la plataforma).
$compose = @('compose', '-p', $project, '--profile', 'local-db', '--project-directory', $backend, '-f', (Join-Path $backend 'docker-compose.yml'),
  '-f', (Join-Path $PSScriptRoot 'docker-compose.gateway-port.yml'), '--env-file', $envFile)

function Invoke-Seed {
  # Se copia cada archivo al contenedor y se ejecuta con psql -f: canalizar el SQL por stdin desde
  # PowerShell 5.1 pasa por la codificación de la consola y convierte los acentos en '?'.
  # Orden: cuentas/roles/catálogos primero; las ventas de prueba necesitan las ubicaciones sembradas.
  foreach ($file in 'seed-demo-users.sql', 'seed-demo-sales.sql') {
    Write-Host "Aplicando $file..."
    docker cp (Join-Path $PSScriptRoot $file) "coctel-del-mar-postgres:/tmp/$file" | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "No se pudo copiar $file al contenedor." }
    docker exec coctel-del-mar-postgres psql -U coctel_app -d coctel_del_mar -v ON_ERROR_STOP=1 -q -f "/tmp/$file"
    if ($LASTEXITCODE -ne 0) { throw "La siembra $file falló." }
  }
}

if ($Down) { & docker @compose down; exit $LASTEXITCODE }
if ($Reseed) { Invoke-Seed; exit 0 }

# 1. Quitar contenedores de una pila anterior con los mismos nombres (otro proyecto de compose / docker run
#    manual). Solo el contenedor: su volumen de datos no se toca.
$existing = @(docker ps -a --format '{{.Names}}')
$names = 'coctel-del-mar-postgres', 'coctel-del-mar-db-migration', 'coctel-del-mar-auth-service', 'coctel-del-mar-capture-service',
  'coctel-del-mar-core-service', 'coctel-del-mar-netsuite-service', 'coctel-del-mar-reconciliation-service',
  'coctel-del-mar-sales-service', 'coctel-del-mar-gateway'
foreach ($name in $names) {
  if ($existing -notcontains $name) { continue }
  $labels = (docker inspect $name | ConvertFrom-Json)[0].Config.Labels
  $owner = $labels.'com.docker.compose.project'
  if ($owner -ne $project) {
    Write-Host "Quitando contenedor anterior $name (proyecto '$owner'; su volumen se conserva)"
    docker rm -f $name | Out-Null
  }
}

# 2. Construir; levantar solo postgres + db-migration (crea el esquema y termina) y esperar a que acabe bien.
& docker @compose build
if ($LASTEXITCODE -ne 0) { throw 'docker compose build falló.' }
& docker @compose up -d db-migration
if ($LASTEXITCODE -ne 0) { throw 'docker compose up db-migration falló.' }
Write-Host 'Esperando a db-migration...'
for ($i = 0; $i -lt 100; $i++) {
  $state = docker inspect -f '{{.State.Status}} {{.State.ExitCode}}' coctel-del-mar-db-migration
  if ($state -like 'exited*') { break }
  Start-Sleep -Seconds 3
}
if ($state -ne 'exited 0') { throw "db-migration no terminó bien ($state): docker logs coctel-del-mar-db-migration" }

# 3. Sembrar cuentas demo, roles, catálogos organizacionales y ventas de prueba (antes del auth-service, ver arriba).
Invoke-Seed

# 4. Levantar el resto (auth, capture, core, netsuite, reconciliation y gateway).
& docker @compose up -d
if ($LASTEXITCODE -ne 0) { throw 'docker compose up falló.' }

# 5. Esperar al Gateway (un POST vacío a /auth/login responde 400 cuando ya enruta).
Write-Host "Esperando al Gateway en :$gatewayPort..."
$ok = $false
for ($i = 0; $i -lt 60; $i++) {
  try {
    $r = Invoke-WebRequest -Uri "http://localhost:$gatewayPort/auth/login" -Method Post -ContentType 'application/json' -Body '{}' -UseBasicParsing -ErrorAction Stop
  } catch { if ($_.Exception.Response) { $ok = $true; break } }
  Start-Sleep -Seconds 3
}
if (-not $ok) { throw "El Gateway no respondió a tiempo (docker compose -p $project logs gateway)." }
Write-Host "Listo: Gateway en http://localhost:$gatewayPort - admin@conciliacion.mx / Conciliacion2026"
