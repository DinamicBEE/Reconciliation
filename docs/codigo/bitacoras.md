# Bitácoras

Porqué del módulo "Bitácoras": qué bitácoras pide el DED, cómo se reparten las pantallas, quién las
ve y de dónde salen los datos. El submenú del menú lateral se documenta en
[`layout-y-tema.md#submenu-bitacoras`](layout-y-tema.md#submenu-bitacoras). Convención: [README](README.md).

<a id="bitacoras-del-ded"></a>
## Bitácoras que pide el DED

Fuente: `DED_COCTELDELMAR_SIMPHONY_SALES_RECONCILIATION_v1.0` (§5 alcance, §6.1 pasos 13 y 14, CU 3,
4, 6, 11 y 14, §7.16, 7.21, 7.23, 7.24, 7.29 y 7.31, pruebas 8, 9 y 31).

| Bitácora | Qué registra | Dónde la pide el DED | En el portal |
|---|---|---|---|
| Captura (`capture_log`) | Por ubicación y día de negocio: conteo e importe declarados por el facturador y capturados, documentos en error con motivo, folios omitidos y reprocesos solicitados (con el usuario) | §5, §6.1 paso 13, CU 4 (paso 8) y CU 14 (paso 6), §7.24, §7.29 (cobertura), prueba 31 | `/bitacoras/captura` (real: `GET /sales/captures/summary`) |
| Contabilización | Por ubicación y día: capturado, enviado a NetSuite y contabilizado; estado de cada documento por etapa; documentos en error con motivo, dato faltante, acción requerida y responsable; notas crédito excluidas; diferencias de impuesto y de total; licores pendientes | §5, §6.1 paso 13, CU 11, §7.29 y 7.31, prueba 31 | `/bitacoras/contabilizacion` (real: `/netsuite/sales/summary`, `batches`, `excluded`) |
| Historial de intentos (`stage_attempt`) | Cada intento por documento o conciliación y etapa (captura, Cash Sale, orden de trabajo, asiento de reclasificación, asiento de conciliación): ids de origen y destino, fecha, mensaje técnico y funcional, número de intento y resultado | §7.24 (modelo de datos), §7.29 | `/bitacoras/intentos` (real: `GET /netsuite/sales/requests`, solicitudes de envío) |
| Réplica de artículos | NetSuite → Simphony por artículo y ubicación: estado, intentos, último error y reintento manual | §5, §6.1 paso 14, CU 3 (paso 6), §7.23, matriz 7.16 | No está en el portal: el back no expone la réplica NetSuite → Simphony |
| Administración | Altas, cambios de rol y de permisos (valor anterior y nuevo), bloqueos y desbloqueos, con usuario, fecha y hora | CU 6 (paso 9), §7.16, pruebas 8 y 9 | `/bitacoras/administracion` (real: `GET /audit-log`) |
| Lotes de NetSuite (`customrecord_bi_sim_batch_log`) | Registro de cada lote recibido por el RESTlet | §7.21 (artefactos en NetSuite) | Vive en NetSuite; el portal no la muestra |

<a id="endpoints"></a>
## Endpoints

`LogsApiService` (`data/logs-api.service.ts`). Todos los rangos van por día de negocio, máximo 31
días (`LOG_MAX_DAYS`; el front no pide mientras el rango no sea válido, `rangeError`).

| Pantalla | Endpoint | Permiso del back |
|---|---|---|
| Captura | `GET /sales/captures/summary?dateFrom&dateTo&ubicacionId` | `view_dashboard` |
| Contabilización, vista "Por día" | `GET /netsuite/sales/summary?dateFrom&dateTo&locationId` | `send_netsuite_sales` |
| Lotes de un día (fila abierta) | `GET /netsuite/sales/batches?locationId&businessDate&limit=50` | `send_netsuite_sales` |
| Documentos de un lote (drawer) | `GET /netsuite/sales/batches/{batchId}` | `send_netsuite_sales` |
| Contabilización, vista "Excluidas" | `GET /netsuite/sales/excluded?dateFrom&dateTo&locationId&limit=1000` | `send_netsuite_sales` |
| Historial de intentos | `GET /netsuite/sales/requests?locationId&businessDate&limit=200` | `send_netsuite_sales` |

- Ninguna llamada usa el aviso global de errores: cada pantalla muestra un `nz-alert` con
  "Reintentar". `describeLogError` nombra el permiso que falta en un 403.
- El resumen de captura no trae el nombre de la ubicación: `LogStoresService.nameOf` lo resuelve con
  el catálogo de organización y las ubicaciones de la sesión.
- En desarrollo, `proxy.conf.js` reenvía `/netsuite/` al Gateway.

<a id="bitacora-de-captura"></a>
## Bitácora de captura

- Una fila por ubicación y día: corridas, capturados (conteo e importe), diferencia con lo declarado por
  Facturiza (tooltip en el encabezado; sin columna "Declarados"), problemas abiertos, estado de la última
  corrida (`OK`, `INCOMPLETE`, `ERROR`, `RUNNING`) y su error.
- "Folios" y "Folios faltantes": rangos por serie y faltantes de `folioRanges` (guía de integración 7.5).
  Detalle en [ventas.md#servicio-de-folios](ventas.md#servicio-de-folios).
- Sin "Ver capturas": el back eliminó `GET /sales/captures` (historial por corrida) y el panel
  "Capturas del día" salió del Resumen de venta.

<a id="bitacora-de-contabilizacion"></a>
## Bitácora de contabilización

- Un selector "Vista" (primer filtro de la barra, por defecto "Por día") elige la tabla: "Por día" o
  "Excluidas". No hay pestañas.
- "Por día": pendientes, enviadas, contabilizadas (con y sin aviso), fallidas y excluidas por ubicación
  y día. El estado del día lo deduce el front (`postingDayStatus`): fallas > en proceso > avisos >
  contabilizado.
- Abrir una fila pide sus lotes (solo mientras está abierta); "Ver documentos" abre el drawer con el
  resultado de cada documento del lote (Cash Sale, código, mensaje).
- "Excluidas" (p. ej. notas crédito, DED §7.31) solo se pide la primera vez que se elige y muestra el
  documento original al que se refiere; "Original no localizado" si el back no lo capturó.

<a id="historial-de-intentos"></a>
## Historial de intentos

El back no expone `stage_attempt` por etapa; la pantalla muestra las **solicitudes de envío** a
NetSuite (`netsuite_send_request`): quién la pidió, estado (`OPEN`, `DONE`, `SKIPPED`, `ERROR`), si
reabre fallidas, rondas, intentos, último resultado y lote. Filtro de un solo día opcional; el estado
y la búsqueda se filtran en el cliente.

<a id="pantalla"></a>
## Pantalla

- `LogViewer` es el host: el tipo llega como `data.kind` de la ruta y elige `CaptureLog`,
  `PostingLog` o `AttemptLog`. No hay pantalla de réplica de artículos (sin endpoint en el back).
- Filtros comunes: texto libre, ubicación (vacía = todas), rango de días (por defecto los últimos 7) y
  estado. El número de registros va en un `role="status"`; cada tabla va en una región con
  `tabindex="0"` para desplazarla con teclado.
- Administración reutiliza `UserAudit` (`GET /audit-log`), la misma pantalla de `/usuarios/auditoria`.

Código: `src/app/features/logs/**`, `src/app/app.routes.ts`.

<a id="permisos"></a>
## Permisos

Cada ruta exige el permiso que el back pide a su endpoint: `view_dashboard` para captura y
`send_netsuite_sales` para contabilización e intentos; el submenú filtra con los mismos. Si el back
responde 403 igualmente, la pantalla dice qué permiso falta. Administración usa `view_audit_log`.

Código: `src/app/app.routes.ts`, `src/app/core/layout/menu/menu.ts`.
