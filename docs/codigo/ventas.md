# Ventas ("Resumen de venta") y fixtures de pruebas

Porqué del modelo de venta, de la pantalla "Resumen de venta" sobre `GET /sales`, de "Reprocesar"
(`POST /sales/capture`) y de los fixtures de ventas y liquidaciones que usan las pruebas. Lo
visual (drawer, filtros, tabla) está en [MASTER.md](../../design-system/conciliation/MASTER.md),
"Patrón: Drawer de detalle", "Patrón: filtros de tabla" e "Invariantes del mock de ventas
(`sales-mock.data.ts`)". El ejemplo de arquitectura de esta pantalla está en el §13 de
[`frontend-angular.md`](../architecture/frontend-angular.md). Convención: [README](README.md).

<a id="modelo-de-venta"></a>
## Modelo de venta (comprobante fiscal, NetSuite, referencia de conciliación)

`Sale` es el modelo del POS que usan el mock y la conciliación; los campos con nombre neutro se
etiquetan según el país activo (`CountryProfile`).

- **Comprobante fiscal (`ElectronicInvoice`)**: CFDI en México (SAT) o factura electrónica en
  Colombia (DIAN). Es obligatorio para toda venta, sin importar quién compre. `series` + `number`
  son serie y folio del CFDI o prefijo y consecutivo de la resolución DIAN; `fiscalId` es el UUID
  del timbre SAT o el CUFE de la DIAN, lo que codifica el QR y permite consultar el documento
  (`CountryProfile.invoice.queryUrl`). `cfdiUse` y `paymentMethod` solo existen en CFDI
  (`hasCfdiFields`). No confundir con `Sale.folio`, el folio interno del POS sin validez fiscal.
- **Cliente**: `taxId` es RFC (MX) o NIT/cédula (CO); un cliente sin identificar lleva el id
  genérico del país (`taxId.genericId`). `personType` y `taxRegime` son opcionales: un receptor
  genérico ("Cliente mostrador") no los trae y el Drawer muestra un texto de respaldo.
- **Pagos**: `payments` es un arreglo para admitir pagos divididos. `Sale.reference` existe aparte
  para que la tabla no tenga que asumir "el primer pago".
- **`netsuite`** (CU7 paso 5 y CU11 del DED): asiento contable cuando la venta ya está contabilizada; `null`
  mientras no. La contabilización es independiente de la conciliación bancaria.
- **`reconciliation`** (CU7 paso 5 y CU9): la conciliación registrada y su fecha; `null` si la venta sigue
  por conciliar o fue desconciliada. Es la referencia, distinta de `reconciliationStatus` (el estado).
- **`subsidiariaId`**: id del catálogo de sesión (`CatalogService.subsidiarias()`), no un valor
  propio del mock; alimenta el filtro "Empresa".
- `Store` vive en `sale.model.ts` mientras tenga un solo consumidor.

Código: `src/app/shared/models/sale.model.ts`, `src/app/features/sales-dashboard/data/sale.util.ts`.

<a id="resumen-de-venta"></a>
## Pantalla y estado de "Resumen de venta"

- La tabla lee `GET /sales` con paginación en el servidor (`page` base 1, `pageSize` ≤ 100,
  `nzFrontPagination` apagado y `nzTotal` del backend). Cualquier cambio de filtro vuelve a la
  página 1; un `debounceTime` de 300 ms agrupa cambios seguidos y evita consultar en cada tecla;
  una consulta nueva cancela la anterior (`switchMap`). `reload()` sube un contador que repite la
  misma consulta sin viajar al backend.
- `SalesDashboardService` se provee en el componente (`SalesDashboard.providers`): el estado vive
  lo que vive la pantalla.
- Filtros: rango de fechas, empresa, tienda (ubicaciones del login vía `CatalogService`), estado
  de conciliación, estado de NetSuite, medio de pago (`SalesCatalogService`) y búsqueda por folio,
  documento o cliente. Viajan como ids del backend, salvo el estado de NetSuite (código). La "x" del range-picker emite `[undefined, undefined]`; se normaliza a `null`.
- Filtro "Empresa" (2.7 del seguimiento): viaja a `GET /sales` como **`subsidiary`** (DEV ya lo
  filtra) y además acota el select de tiendas. La subsidiaria de cada ubicación sale de
  `GET /catalogs/ubicaciones` (`OrganizationCatalogService`, que la pantalla carga al abrir). Regla
  común en [catalogos.md](catalogos.md#empresa-y-tienda).
  - Con "Todas las empresas" el select de tienda queda **bloqueado** en "Todas" y no se mandan ni
    `subsidiary` ni `store`.
  - `companyStores`: tiendas de la sesión en la empresa elegida (`storesOfCompany`; vacío mientras
    llega la relación).
  - Con una empresa elegida, "Todas" son **todas las tiendas de esa empresa** (solo `subsidiary`).
    `effectiveStore` es la tienda elegida si pertenece a la empresa o `'all'`; mientras llega la
    relación se respeta la elegida. Es lo que viaja en `filters()`, la exportación y el reproceso.
    Cambiar de empresa vuelve la tienda a "Todas".
  - `scopePending` solo espera cuando hay una tienda fija de la sesión y su empresa aún no se
    conoce, para no consultar todas las empresas un instante.
- Ámbito por defecto (7.16 del DED): si la sesión tiene **una sola ubicación**, el filtro de tienda
  arranca en ella y la empresa en la única subsidiaria de la sesión. Con varias, en "Todas". El back
  todavía no limita las ventas al ámbito del usuario.
- Estado de la fila: ver [#estado-de-conciliacion-de-venta](#estado-de-conciliacion-de-venta).
- Estado de NetSuite: columna "NetSuite" y campo "Contabilización" del drawer, ver
  [#integracion-netsuite](#integracion-netsuite). La nota crédito sale "Excluida — registro manual"
  con un tooltip que explica que no va a NetSuite (CU4 paso 5 y 7.29 del DED); el documento original
  que corrige todavía no lo trae `GET /sales/{id}`.
- La tabla cabe en la card sin scroll horizontal desde una ventana de 1024px: 9 columnas (sin
  "Acciones"), folio con fecha y hora como subtítulo (celda principal), cliente truncado a 95px,
  texto a 13px y padding lateral de 4px (8px a la izquierda de los importes). La fila abre el detalle
  con clic, Enter o Espacio (`tabindex="0"`), así que no hace falta el botón "Ver detalles".
- Los folios por día ya no están aquí: viven en la Bitácora de captura, ver
  [#servicio-de-folios](#servicio-de-folios).
- Drawer: el resumen sale de la fila y el resto de `GET /sales/{id}` (ver
  [#detalle-de-venta](#detalle-de-venta)).

Código: `src/app/features/sales-dashboard/sales-dashboard.*`, `data/sales-dashboard.service.ts`.

<a id="detalle-de-venta"></a>
## Detalle de una venta (`GET /sales/{id}`)

- Core Service, permiso `view_dashboard`; el id es el de la fila de `GET /sales`. 404 si no existe.
- Al abrir el Drawer, un `rxResource` sobre `selectedSale()?.id` pide el detalle. El resumen de la
  fila se ve al instante; el detalle agrega Cliente (documento DIAN, tipo de persona, régimen,
  contacto), Comprobante fiscal (número, CUFE, fecha de facturación, resolución y medios de pago
  DIAN), Productos, Pagos (con el voucher: franquicia, adquirente, aprobación y fecha), Descuentos y
  propinas e Impuestos. "Importes" usa el desglose del detalle si llegó y, si no, los de la fila.
- Con CUFE, "Comprobante fiscal" agrega el enlace de consulta ante la DIAN (CU7 paso 4):
  `COUNTRY_PROFILE.invoice.queryUrl(cufe)` (catalogo-vpfe.dian.gov.co, con `encodeURIComponent`). Abre
  en otra pestaña con `rel="noopener noreferrer"` y su `aria-label` avisa que se abre en una pestaña
  nueva. Sin CUFE no se muestra.
- `saleDetail` se descarta si la respuesta es de otra venta (se abrió otra mientras llegaba). Si
  falla, el Drawer lo dice con "Reintentar" y el resumen de la fila sigue visible.
- `lines` llega vacío en ventas capturadas antes de guardarse los productos; los campos del cliente
  y del voucher pueden venir `null` (se muestra "—").
- Formato en `sale-detail.util.ts`: documento con dígito de verificación, códigos DIAN, franquicia y
  adquirente, y nombre del tributo (catálogo 23; un código nuevo se muestra tal cual). En el
  tributo 22 (bolsas) la tasa es monto por unidad, por eso no lleva "%".
- Hallazgo (DEV `ef1b0de`): `ISaleDetailRepository` del core todavía consulta la tabla `ubicacion`
  (renombrada a `location`) y responde 500 para cualquier venta; el front muestra el error.

Código: `data/sales-api.service.ts` (`SaleDetail`, `detail`), `data/sales-dashboard.service.ts`,
`data/sale-detail.util.ts`.

<a id="tablas-del-drawer"></a>
### Tablas, CUFE y signos en el Drawer (QA 10-Dic D5, D6, D8, D11–D13)

- Productos y Pagos (`.sale-drawer__table`) van **sin `nzScroll`**: con él, ng-zorro mide las columnas
  al abrir y les fija el ancho, así que al cambiar el zoom o la ventana no se reajustan y aparece scroll
  horizontal. El texto parte línea y los importes no; `overflow-x: auto` queda como último recurso.
- Productos: "Impuesto línea" es el de la línea completa, no el unitario; "Subtotal" es sin impuesto. En
  Pagos, "Importe" sigue siendo lo cobrado, con impuesto y propina.
- Descuentos y propinas: el back manda los importes en positivo; el signo sale de `kind` (`DISCOUNT` "−",
  cualquier otro "+").
- "Total" también está en el resumen: el del desglose y, mientras llega el detalle, el de la fila.
- "Copiar" (CUFE) copia el valor completo. El botón dice "Copiado" 2 s y un `role="status"` fuera del
  botón lo anuncia; si el navegador lo impide, avisa con un mensaje de error.

<a id="secciones-del-drawer"></a>
### Secciones del Drawer

- "Resumen de la venta" siempre está a la vista; las demás son `<details>` nativos. Al abrir una venta están
  desplegadas Productos e Importes, y también Integración con NetSuite si hay un error que pide acción
  (`saleIssue()`).
- El título va directo en `<summary>`, sin `<h3>`: varios lectores de pantalla tratan `summary` como botón y
  descartan el encabezado que lleve dentro.
- "Cargando…" y "Reintentar" van fuera de las secciones para que no queden ocultos en una cerrada.
- Los íconos de títulos y campos salen de `SaleIcon` (`sale-icon/sale-icon.ts`).

<a id="integracion-netsuite"></a>
## Estado de integración con NetSuite (CU7 pasos 2 y 5)

- `GET /sales` trae `integrationStatus` ({code, description}) por fila y acepta el filtro
  `integrationStatus` (código). Códigos: `PENDING`, `SENT`, `POSTED`, `POSTED_WITH_WARNING`,
  `FAILED`, `EXCLUDED`; el texto siempre es el `description` del back. Una nota crédito siempre es
  `EXCLUDED` ("Excluida — registro manual").
- Combo: `GET /sales/catalogs/integration-statuses` (tercer catálogo de `SalesCatalogService`).
- `IntegrationStatusTag` (`shared/components`): color por código (pendiente gris, enviada azul,
  contabilizada verde, con advertencia ámbar, con error rojo, excluida morado); un código nuevo sale
  en gris con su descripción. Un backend sin el campo: la nota crédito se pinta como excluida y la
  factura como "—" (`integrationOf`).
- Drawer: "Contabilización" (tag) en el resumen para toda venta. Con `GET /sales/{id}` →
  `integration` y algún dato (transacción, código o mensaje), la sección "Integración con NetSuite"
  muestra la Cash Sale, la fecha de contabilización (hora de Bogotá tal cual), el código y el tipo
  (`resultTypeLabel`: recuperable, funcional —requiere acción del administrador—, de soporte,
  advertencia, omitida, excluida) y el mensaje completo.
- La CSV de exportación agrega la columna "NetSuite".
- Falta en el back: la conciliación (CON-xxxx) que relaciona la venta (CAP42) y el dato faltante,
  acción requerida y responsable de 7.32 (NS28).

Código: `data/sales-api.service.ts` (`IntegrationStatus`, `SaleIntegration`),
`shared/components/integration-status-tag/`, `data/sale-detail.util.ts` (`resultTypeLabel`).

<a id="error-de-integracion"></a>
### Error que pide acción en el Drawer (QA 10-Dic D1–D3)

- `integrationIssue(integration, businessDate)` decide si hay un error que pide acción: no lo hay si la
  venta está reenviada, contabilizada, contabilizada con advertencia o excluida, ni si el tipo es
  `warning` o `skipped`. Con `SENT` el back conserva el código del fallo anterior: ya no aplica.
- Guía por código: espejo de `ErrorGuidance` del back (capture-service, DED 7.29 y 7.32) con el dato
  que falta y la acción requerida. Un código que no está en la tabla usa el `resultType`; sin tipo, o
  con estado `FAILED`, es de soporte (mismo criterio que el back). Si el back agrega códigos o cambia
  textos, actualizar `CODE_GUIDANCE` en `sale-detail.util.ts`.
- Funcional → "Requiere acción del administrador"; soporte → "Requiere atención de soporte"
  (ambos en rojo); recuperable → "Se reintentará solo" (ámbar, no cambia el estado).
  Un recuperable con más de un día de negocio pasa a soporte, como `ErrorGuidance.escalate` del back;
  "hoy" es la fecha del navegador.
- Por qué hace falta: el back puede dejar la venta en `PENDING` con `resultCode` (p. ej.
  `STORE_NOT_MAPPED`, que se rechaza antes de enviarse). En el Drawer, un error rojo pinta el tag
  "Contabilización" como "Con error" (`effectiveIntegrationStatus`); la tabla sigue mostrando el estado
  del back, porque `GET /sales` no trae el código.
- El banner vive en un contenedor `role="status"` que siempre está en el DOM, para que el lector de
  pantalla lo anuncie cuando llega el detalle (aviso de tipo banner: `polite`, no `alert`).
- `STORE_NOT_MAPPED` agrega el tag "Sin homologar en NetSuite" bajo la ubicación. El `storeId` que
  NetSuite rechaza es `location.store_id_api`, y `GET /sales/{id}` no lo trae (`store.id` es el id de
  la ubicación en el portal): mostrar "storeId N" depende del back.

<a id="servicio-de-folios"></a>
## Servicio de folios en la Bitácora de captura (DED 3.2 y 7.29; guía de integración 7.5)

- Indicación de negocio (17-Dic-2026): el botón "Capturas del día" sale de "Resumen de venta" y los
  folios pasan a la Bitácora de captura (`/bitacoras/captura`), sin el botón "Ver capturas".
  "Reprocesar" se queda en el Dashboard.
- Motivo técnico: el back (DEV `76255e5`) eliminó `GET /sales/captures` (historial por corrida). Los
  folios vienen ahora unificados por día en `GET /sales/captures/summary` (`view_dashboard`):
  `folioRanges` (un rango por `prefix` y `docType`), `notReceivedFolios` y `FOLIO_GAP` en `gaps`.
- Columna "Folios" (solo lo recibido): por serie, «H23E · Factura» y «197100–197480 · 374 recibidos»
  (un solo folio se muestra una vez: «204 · 1 recibido»).
- Columna "Folios faltantes" (sustituye al número de "No recibidos", sin repetir lo de "Folios"):
  - con faltantes: `nz-tag` ámbar «N faltantes» (la etiqueta de `FOLIO_GAP` de la guía) y, por cada serie
    con `missingCount > 0`, su prefijo y tipo con los rangos de `missingRanges` en ámbar. Se ven los 3
    primeros rangos y «y N más»; la lista completa va en tooltip y en un `.visually-hidden`.
  - `0`: «Ninguno». `null` (ninguna corrida leyó el día completo): «—» con tooltip.
- Sin columna "Declarados" (17-Dic-2026): el encabezado "Diferencia" lleva tooltip «Documentos que
  declara Facturiza menos los capturados».
- `null` no es 0: sin una corrida que leyera el día completo, `notReceivedFolios` y `missingCount`
  llegan `null` y se muestra "—". Sin documentos, `folioRanges` llega vacío y también se ve "—".
- Los folios no recibidos son un aviso de la numeración del facturador que aclara SoftLogic: no cambian
  el estado de la captura ni son un error del usuario.
- El modelo (`CaptureDaySummary`) ya trae también lo del 7.3 (`sentCount`, `accountedCount`,
  `netsuite`, `gaps`), que todavía no se pinta; los `folioRanges` de los lotes de NetSuite y
  `GET /sales/captures/errors` (7.4) quedan pendientes.

Código: `features/logs/capture-log/`, `features/logs/data/logs-api.service.ts` (`CaptureDaySummary`,
`CaptureGap`), `features/sales-dashboard/data/sales-api.service.ts` (`FolioRange`),
`data/capture-run.util.ts` (`CAPTURE_STATUS_META`, `folioDocTypeLabel`).

<a id="api-de-ventas"></a>
## `GET /sales`: paginación y filtros

- Core Service, permiso `view_dashboard` (Guia_Integracion_Frontend §8.1). Solo lee lo ya
  capturado; traer ventas nuevas de Facturiza es `POST /sales/capture` (ver
  [#reprocesar](#reprocesar)).
- Una fila es un documento: factura (`INVOICE`) o nota crédito (`CREDIT_NOTE`). Los importes llegan
  tal como están guardados: en una nota crédito son positivos.
- `tenderMedia` es el medio de pago principal (el de mayor monto) o `null` sin pagos; `mixed` y
  `paymentCount` indican pagos adicionales. `time` es `null` en documentos capturados antes de que
  el backend guardara la hora.
- Filtros `subsidiary`, `store`, `tenderMedia` y `status`: ids, no códigos ni nombres;
  `integrationStatus` es un código. Con `store` de otra subsidiaria no hay resultados. `page`
  empieza en 1 y `pageSize` va de 1 a 100 (`SALES_MAX_PAGE_SIZE`).

Código: `src/app/features/sales-dashboard/data/sales-api.service.ts`.

<a id="catalogos-de-filtros"></a>
## Catálogos de filtros (medios de pago, `pendingReview`)

- `GET /sales/catalogs/tender-media`, `GET /sales/catalogs/reconciliation-statuses` y
  `GET /sales/catalogs/integration-statuses` (Core Service). El `id` de las dos primeras es el valor
  de los filtros `tenderMedia` y `status`; el `code` de la tercera, el de `integrationStatus`.
- Exigen `view_dashboard`: sin el permiso no se piden (darían 403).
- `pendingReview = true`: el código llegó en una venta sin estar sembrado y aún no se revisa; el
  combo lo marca "(por revisar)". `dianCode` es el código del medio en el catálogo 12 de la DIAN
  (10 Efectivo, 48 Tarjeta Crédito, 49 Tarjeta Débito, ZZZ Otro…) según la homologación
  Simphony → DIAN; `null` sin homologar y ausente en backends anteriores.
- Subsidiarias y tiendas no salen de aquí sino de las listas del login (`CatalogService`).
  `GET /sales/catalogs/stores` no se usa por decisión de producto (ver
  `docs/analisis-front-vs-back-dev`).
- Carga perezosa (`ensureLoaded`, una vez por sesión) con un `rxResource` por catálogo para que la
  falla de uno no vacíe al otro; llamadas posteriores reintentan solo los fallidos. Al cerrar
  sesión `params` pasa a `undefined` y vuelven a vacío. El aviso de error lo da
  `httpErrorAlertInterceptor`.

Código: `src/app/features/sales-dashboard/data/sales-catalog.service.ts`.

<a id="reprocesar"></a>
## "Reprocesar" por rango en segundo plano (`POST /sales/capture/jobs`)

- CU14 del DED: el usuario elige **rango de fechas, empresa y ubicación** (la ubicación, bloqueada
  hasta elegir empresa y solo de esa empresa; "Todas" son las de esa empresa en la sesión), y el reproceso se ve como
  una tarea en curso. Capture Service, permiso `capture_sales` (`AccessControlService.canReprocessSales`,
  ver [`sesion-y-acceso.md#permisos-efectivos`](sesion-y-acceso.md#permisos-efectivos)). Sin el
  permiso el botón no se muestra; `openReprocess()` repite la comprobación.
- El botón abre `ReprocessModal`, precargado con el rango y la ubicación de los filtros. "Todas las
  ubicaciones" manda las de la empresa que tiene la sesión; la relación ubicación → empresa sale de
  `GET /catalogs/ubicaciones` (`OrganizationCatalogService`). El modal muestra cuántas consultas son
  (ubicaciones × días); el back acepta hasta 5000 por carga.
- <a id="unidades-del-reproceso"></a>**Unidades.** El back cuenta "capturas" (una por ubicación y día) y "documentos". En pantalla,
  `captureUnits` las nombra según el alcance: un solo día → "3 de 8 ubicaciones"; una sola ubicación →
  "3 de 7 días"; varios de ambos → "5 de 24 consultas (8 ubicaciones × 3 días)", porque el back no dice
  cuántas ubicaciones completas van. Los documentos se llaman "ventas" e incluyen notas crédito.
- La descripción del modal no dice "no modifica las existentes": al reprocesar, `SaleWriterServiceImp.backfill`
  completa datos que falten en ventas ya guardadas (CUFE, voucher, cliente…). Un folio con contenido
  distinto no se sobrescribe.
- `POST /sales/capture/jobs` responde 202 al instante con el `jobId`. `CaptureJobService` (en `root`,
  para que siga al cambiar de pantalla) consulta `GET /sales/capture/jobs/{jobId}` cada 2 s
  (`timer` + `takeWhile(..., true)`) hasta que deja de estar en `RUNNING`. El `jobId` vive en
  `sessionStorage` (`sales.captureJob`, con try/catch) para retomar el seguimiento tras recargar. Se
  limpia al terminar y al cerrar sesión.
- Solo una carga a la vez: el back responde 409 y el modal deshabilita "Reprocesar" mientras hay una
  en curso. El seguimiento vive en memoria del servicio: si se reinicia, el `jobId` da 404 y la
  tarjeta dice que se perdió el seguimiento.
- `CaptureJobCard`, sobre la tabla:
  - mientras corre, muestra un `<progress>` nativo (`capturesDone` de `capturesTotal`; sin total
    queda indeterminado) con su conteo;
  - al terminar, muestra el resumen en un `role="status"` siempre presente en el DOM, y las
    consultas con problemas (ubicación, día y motivo) en un `<details>`.
  - Estilo mínimo del `<progress>` (`accent-color`, ancho): `background` o `border-radius`
    apagarían el estilo de la plataforma.
- Si la carga trajo documentos nuevos, `newSalesTick` sube y la pantalla recarga la tabla.
- Estados: `RUNNING`, `OK`, `INCOMPLETE` (alguna ubicación o día incompleto) y `ERROR` (nada se pudo
  capturar). Peticiones con `SKIP_HTTP_ERROR_ALERT`. `describeCaptureJob` y `describeCaptureJobError`
  traducen el resultado y los errores (400 rango inválido, 404, 409, 403, 0) a un aviso.
- La captura síncrona `POST /sales/capture` (máx. 31 capturas) ya no se usa desde el portal.

Código: `data/capture-job.service.ts`, `data/capture-result.util.ts`, `data/sales-api.service.ts`,
`reprocess-modal/`, `capture-job-card/`, `sales-dashboard.ts`.

<a id="estado-de-conciliacion-de-venta"></a>
## Estado de conciliación de una venta (4 a 3 estados)

`Sale.reconciliationStatus` es un `MatchStatus` de 4 estados por orden (el mismo tipo y tag que
"Gestión de diferencias"); el Drawer lo usa porque necesita esa granularidad. La columna "Estado"
de la tabla usa en cambio el `ReconciliationStatus` de 3 estados de "Conciliación", para que toda
la app hable el mismo idioma. `saleReconciliationStatus()` traduce con el criterio de `statusFor()`
en `group-by-tender-day.util.ts`, aplicado a una orden: `matched` → conciliado; `sale_only` (aún
sin liquidación) → por conciliar; cualquier otra discrepancia (monto distinto, liquidación sin
venta) → desconciliado. Ver también
[`conciliacion.md#agrupacion-por-tender-y-dia`](conciliacion.md#agrupacion-por-tender-y-dia).

Impuestos: sin tasa por producto, cada impuesto del país activo (IVA 16 % MX, IVA 19 % CO) se aplica
a la base gravable de toda la venta (subtotal menos descuento).

Contra el backend, la columna "Estado" pinta el `code` del catálogo
`GET /sales/catalogs/reconciliation-statuses` con `ReconciliationStatusTag`. Hay 5 estados conocidos:
- conciliado;
- por conciliar;
- desconciliado;
- `diferencia` ("Con diferencia", naranja): la venta cruzó con el banco por otro monto;
- `sin_coincidencia` ("Sin coincidencia", volcán): un pago sin transacción del banco.

Un código nuevo se muestra con la descripción del backend (`fallbackLabel`), en gris, en vez de
disfrazarse de "Por conciliar".

Código: `src/app/features/sales-dashboard/data/sale.util.ts`,
`src/app/shared/components/sale-status-tag/sale-status-tag.ts`,
`src/app/shared/components/reconciliation-status-tag/reconciliation-status-tag.ts`.

<a id="exportacion"></a>
## Exportación del listado

- Permiso propio `export_reports` (matriz 7.16 del DED), independiente de `view_dashboard`: ver la
  pantalla no implica poder exportar. Sin él el botón se oculta y el método también lo comprueba.
- Exporta todo lo filtrado, no solo la página visible: `listAll` recorre `GET /sales` en páginas de
  100 porque el backend no tiene `GET /sales/export`.
- CSV con BOM UTF-8 para que Excel respete los acentos; la columna de ubicación toma su etiqueta del
  país activo.

Código: `src/app/features/sales-dashboard/data/sale-list-export.util.ts`,
`data/sales-api.service.ts`, `sales-dashboard.ts`.

<a id="mock-de-ventas"></a>
## Mock de ventas: generador y datos derivados

Las invariantes (total > $1,000, ≥ 5 productos, ≥ 2 métodos de pago, comprobante en toda venta)
están en MASTER.md, "Invariantes del mock de ventas (`sales-mock.data.ts`)". Además:

- 7 ventas de "hoy" (27 ago) escritas a mano para la demo del Drawer (contacto, identificación
  fiscal, descuento, pago mixto en V-2007); el resto de agosto lo genera `buildDay` para dar volumen
  a la paginación y los filtros. `buildDay` salta el 16 y el 23 de agosto (ver
  [#liquidaciones-mock](#liquidaciones-mock)).
- Todo es determinístico por índice (sin `Math.random()`) para que los datos no cambien entre
  builds. Los pools y `buildDay` deben declararse antes de `RAW_SALES`, que llama a `buildDay` al
  evaluar el módulo: con `const` declarados después, los pools llegarían `undefined`.
- Todas las ventas pertenecen a la subsidiaria 1, la única sembrada en el backend.
- Solo V-2001/2/3 traen `netsuite`; V-2002 está contabilizada pero sin conciliar, a propósito sin
  `reconciliation`.
- `withFiscalData()` arma comprobante e identificación fiscal del país activo para toda venta: el
  cliente "en bruto" solo trae `vatResponsible`, que se traduce a régimen (SAT 601/612/616, DIAN
  48/49) y a RFC/NIT con formato real. Sin `personType` es receptor genérico y lleva el id genérico
  del país. Una serie CFDI / prefijo DIAN global para las 4 sucursales; consecutivo desde 84210 más
  el índice. `fiscalId` es un hex FNV-1a + LCG con la forma del UUID o CUFE real, no un hash real.
  `issuedAt` usa el offset fiscal del país (-06:00 MX, -05:00 CO).
- `withPayment()` respeta `payments` explícito (V-2007: tarjeta cubre cuenta + IVA, efectivo la
  propina) y, si no, reparte el total 80/20 con `SECONDARY_TENDER`.

Código: `src/testing/fixtures/sales.fixture.ts` (solo pruebas; la app lee `GET /sales`).

<a id="liquidaciones-mock"></a>
## Mock de liquidaciones derivado de ventas

El detalle (fuente única, derivación por `reconciliationStatus`, abonos de V-2007, huérfanas) está
en MASTER.md, "Fuente única: `sales-settlements.mock-data.ts` deriva de `sales-dashboard`". Lo que
el código asume:

- `orderId = sale.reference`, la referencia visible en "Resumen de venta", para mantener la
  trazabilidad entre pantallas.
- Ninguna venta se excluye por `cancelada`: V-2005 es la única `amount_mismatch` del mock.
- `MISMATCH_RATIO = 0.88` es una proporción, no un delta fijo, para seguir válida si cambia el
  total. En los abonos de V-2007 el último se calcula por resta para que la suma cuadre exacta.
- Las liquidaciones sin venta están el 16 y 23 de agosto (únicos días sin ventas) para producir un
  grupo "Sin venta" limpio en vez de mezclarse con ventas de ese día+medio. Sus referencias nunca
  coinciden con un `sale.reference`.

Código: `src/testing/fixtures/sales-settlements.fixture.ts` (solo pruebas).
