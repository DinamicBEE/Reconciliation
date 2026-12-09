# Conciliación bancaria

Porqué del código de corridas de conciliación, el proceso paso a paso, el extracto bancario, el
cruce venta contra liquidación, la agrupación por medio de pago y día y los stores compartidos. Lo
visual y los flujos están en [MASTER.md](../../design-system/conciliation/MASTER.md), "Patrón:
conciliaciones", "Patrón: cruce transacción a transacción entre dos fuentes", "Patrón: conciliación
por tender media y fecha" y "Patrón: importar movimientos bancarios". Los mocks de ventas y
liquidaciones están en [`ventas.md`](ventas.md#liquidaciones-mock). Convención: [README](README.md).

<a id="corridas"></a>
## Corridas de conciliación (modelo, store y estado)

- Una corrida (`ReconciliationRun`) compara las ventas del POS contra los movimientos del banco de
  una empresa, un restaurante y un periodo. Su `id` es el del backend en texto (va en la URL). Su
  estado es de la corrida completa: no es `ReconciliationStatus`, que es por día + medio de pago.
  El back conoce tres (`BackendRunStatus`: `conciliado`, `pendiente`, `desconciliado`); "Pendiente" es
  `por_conciliar` en su catálogo (`RUN_STATUS_BY_CODE`) y un código desconocido se muestra como
  pendiente. `desconciliacion_pendiente` y `error_reversion` son del flujo
  [Desconciliar](#desconciliar) y hoy solo los pone el front.
- `ReconciliationRunsStore` es `root` y guarda las corridas que la sesión ya recibió del backend
  (la lista y el alta hacen `upsert`), para que la comparativa y el proceso, que buscan la corrida
  por el `:runId` de la URL, la encuentren. Las corridas viven en memoria (el backend no tiene
  `GET /reconciliations/{id}`; el detalle y el proceso las arman con `GET .../results`).
- Lo que el back aún no guarda vive en el mismo store y se persiste en `localStorage`
  (`conciliation.runs.local.v1`, por navegador): la desconciliación y su motivo, el historial y las
  acciones por línea (`resolutionsOf` / `saveResolution`), que comparten el paso 2 y el detalle. Sin
  almacenamiento disponible se queda en memoria.
- `withLocalStatus` superpone el estado de la desconciliación solo si el back dice `conciliado`: si
  el back ya la marca `desconciliado` (o `pendiente`), manda el back.
- Reglas de fila (`reconciliation-run.util.ts`): "Desconciliar" solo sobre `conciliado`; "Reintentar
  reversión" solo sobre `error_reversion`; "Descargar" sobre una corrida terminada (no `pendiente` ni
  `desconciliacion_pendiente`); las líneas se gestionan (`canEditLines`) en `pendiente` y
  `desconciliado`.
- El filtro de estatus de la tabla va al servidor, así que solo ofrece los tres estados del back:
  una corrida desconciliada en el front sigue saliendo con el filtro "Conciliado".
- El CSV de "Descargar" lleva los datos generales de la corrida y su número de ventas. La fecha de
  creación llega como instante ISO; `createdDay` la pasa al día local.
- `MOCK_RECONCILIATION_RUNS` (`src/testing/fixtures/reconciliation-runs.fixture.ts`) solo lo usan las pruebas, para sembrar el store.

Código: `src/app/features/reconciliation-dashboard/data/reconciliation-run.model.ts`,
`reconciliation-run.util.ts`, `reconciliation-runs.store.ts`, `run-status-tag/run-status-tag.ts`.

<a id="api-de-conciliaciones"></a>
## API de conciliaciones (`GET` / `POST /reconciliations`)

- Core Service. `GET /reconciliations` pide `view_reconciliation`; `POST` pide
  `create_reconciliation` (permiso propio, no basta con verlas).
- Lista: `{data, total, page, pageSize}`, la más reciente primero. Cada fila trae `code`
  (`CON-0011`, el que muestra el portal: `run.code`), `filesCount` y `matched`. Filtros `status` (id del catálogo
  `GET /sales/catalogs/reconciliation-statuses`), `createdFrom` / `createdTo` (`yyyy-MM-dd`, días en
  la zona `RECONCILIATION_ZONE` del backend, Bogotá por omisión; inclusive), `page` desde 1 y
  `pageSize` de 1 a 100. Solo se mandan los parámetros con valor.
- Alta: `{store, periodStart, periodEnd, comments?}`; el front no manda `comments` ni la empresa (es la subsidiaria de la tienda). Crea la conciliación en `por_conciliar` con todas las ventas habilitadas de la tienda en
  el periodo. 201 con la conciliación; 409 si no hay ventas o alguna ya está en otra conciliación
  (resultado esperado: advertencia con el `detail`); 400 datos inválidos; 403 sin permiso.
- El alta lleva `SKIP_HTTP_ERROR_ALERT` y sus errores los traduce `describeCreateReconciliationError`,
  para no duplicar el aviso genérico del interceptor.
- El id de cada estatus sale del catálogo de estados, que pide `view_dashboard`. Sin él (o mientras
  carga) se usan los ids en el orden en que los siembra la V1 (1 por_conciliar, 2 conciliado,
  3 desconciliado).

Código: `src/app/features/reconciliation-dashboard/data/reconciliation-api.service.ts`.

<a id="tabla-de-conciliacion"></a>
## Tabla de "Conciliación bancaria" y modal "Nueva conciliación"

- Una fila por corrida, con paginación y filtros en el servidor (10/20/50/100). Filtros: estatus y
  rango de la fecha de creación (columna "Fecha"), no del periodo conciliado. Cambiar un filtro o el
  tamaño vuelve a la página 1 (`page` es un `linkedSignal`). La columna "Ventas" es `salesCount`.
- La "x" del `nz-range-picker` emite `[undefined, undefined]` en lugar de `null`;
  `setDateRange` y `onNewPeriodChange` lo normalizan a `null`.
- Permisos: "Nueva conciliación" exige `create_reconciliation`, el que pide el backend. La ruta del
  proceso exige `import_settlements` y `match_reconciliation` (el guard acepta una lista y pide
  todos): tras crear se navega a ella solo si la sesión tiene ambos; si no, se queda en la tabla. "Descargar" exige además `export_reports`. La tabla y la
  comparativa exigen `view_reconciliation`.
- Si falla la carga, `nzNoResult` lo dice y aparece "Reintentar".
- "Desconciliar" abre el modal con motivo ([#desconciliar](#desconciliar)); una fila en "Error de
  reversión" ofrece "Reintentar reversión".
- El modal toma empresa y restaurante de los catálogos de la sesión (`CatalogService`, lo que trajo
  el login). La tienda se filtra por la empresa elegida con la subsidiaria de cada ubicación de
  `GET /catalogs/ubicaciones` (`storesOfCompany`): bloqueada hasta elegir empresa y vacía mientras
  llega la relación ([catalogos.md](catalogos.md#empresa-y-tienda)). Cambiar de empresa descarta la
  tienda. Empresa, tienda y periodo son
  obligatorios, igual que "Banco o canal" (`GET /reconciliations/banks`): el elegido va como `bank`
  en `POST /reconciliations` (obligatorio en DEV) y viaja al paso 1 como `?bank=<code>`, donde ya no se pide (ver [#bancos](#bancos)).
- "Iniciar conciliación" queda en carga mientras responde el backend; con error el modal sigue
  abierto para corregir. En éxito se cierra, se recarga la tabla y se avisa con el número de ventas.
- Los CSV se generan con BOM UTF-8 para que Excel respete los acentos.

Código: `reconciliation-dashboard.ts`, `.html`, `.scss`, `data/reconciliation.service.ts`.

<a id="proceso-paso-a-paso"></a>
## Proceso paso a paso y confirmación al salir

- Tres pasos (Carga de archivos, Validación, Resultado); solo se avanza con "Siguiente": sin `(nzIndexChange)` los steps no son clicables y
  no hay "Anterior". Solo los pasos 1 (carga del extracto) y 2 (validación y resultado) están definidos; el 3 es un espacio reservado.
- Paso 1: el archivo se valida por extensión (`.xlsx`) también al arrastrarlo, porque `accept` solo
  filtra el selector. Cada carga invalida la anterior con un contador (`readSeq`): si se elige otro
  archivo mientras se revisa uno, el resultado viejo no se pinta.
- Paso 2: al entrar se envía el extracto ([envío](#envio-y-resultado)). La barra sube 10% por
  segundo hasta el 80% y el 100% llega con la respuesta; si responde antes, se corta el
  temporizador para que la barra no retroceda. "Siguiente" se habilita con la respuesta.
- Cada línea del resultado abre su detalle en un drawer ([detalle de línea](#detalle-de-linea)). Las
  líneas `diferencia` y `sin_coincidencia` no se pueden marcar hasta registrar una acción; "Siguiente"
  del paso 2 exige la respuesta del back y todas las líneas marcadas.
- `confirmLeaveGuard` (`canDeactivate`) cubre toda salida: flecha de volver, breadcrumb, menú
  lateral y "atrás" del navegador. Con un archivo cargado pregunta; si el diálogo ya está abierto,
  devuelve `false` sin abrir otro. "Finalizar" sale sin preguntar.

Código: `src/app/features/reconciliation-dashboard/reconciliation-process/**`.

<a id="extracto-bancario"></a>
## Extracto bancario: lectura y validación del formato

- Único formato soportado: el "Reporte Conciliar" de Bancolombia
  (`bancolombia_Reporte_Conciliar_<AAAAMMDD>_<AAAAMMDD>.xlsx`): una fila de encabezados con 27
  columnas en orden fijo (A a AA) y un movimiento por fila.
- Solo importan "VALOR TOTAL" (columna N) y "FECHA DE CANJE" (`yyyyMMdd`). El periodo del nombre
  del archivo es el de la fecha de canje (cuándo abona el banco), no el de la venta.
- Estados: `valid`; `invalid` (faltan columnas, que se listan TODAS en `missingColumns`; columnas
  fuera de orden; o no hay movimientos); `missing_fields` (hay filas con monto o fecha ilegibles, que
  se listan TODAS en `invalidRows` con su número de fila y campos); `error` (no se pudo leer).
  Colores de la leyenda: success, error, warning y error.
- El total se suma en centavos enteros: sumar miles de decimales en flotante acumula error.
- `BankStatementReader` carga `read-excel-file` con import dinámico (fuera del bundle inicial),
  cede un turno para que se pinte el loading (el reporte trae unas 13 mil filas) y nunca rechaza:
  un fallo de lectura se devuelve como `state: 'error'`. Es un servicio aparte para poder
  sustituirlo en las pruebas del componente.

Código: `data/bank-statement-reader.service.ts`, `data/bank-statement.util.ts`.

<a id="bancos"></a>
## Bancos (`GET /reconciliations/banks`)

- Core Service; pide `view_reconciliation`, `create_reconciliation`, `import_settlements` o
  `match_reconciliation`. Trae los bancos y canales
  habilitados (Bancolombia, Colpatria, Davivienda, Caja Social QR, Rappi y Rappi ID de pago). El
  `code` es el campo `bank` de la carga.
- `BankCatalogService` lo pide de forma perezosa (`ensureLoaded`, una vez por sesión; reintenta si
  falló). Lo usan el select "Banco o canal" del modal "Nueva conciliación" y el del paso 1.
- Con `?bank=` (viene del modal) el paso 1 muestra el banco como texto fijo y no ofrece el select
  (`fixedBankCode`; `bankCode` es un `linkedSignal` de él). Sin el parámetro (p. ej. "Continuar
  conciliación" desde el detalle) se usa el `bank` del encabezado de `GET .../results`; solo una
  conciliación anterior a esa regla (`bank: null`) vuelve a mostrar el select.
- **Varios reportes por conciliación** (CU8, 7.30 del DED), uno por banco o canal:
  - Un archivo válido en la vista previa se agrega a la lista del paso 1. Si ya había uno de ese
    banco, lo reemplaza. Después el select y la zona de carga quedan libres para el siguiente.
  - El select marca con " · agregado" los bancos que ya están en la lista.
  - Cambiar de banco solo vuelve a leer un archivo que todavía no se agregó (p. ej. uno inválido).
  - Los reportes que el back ya tiene ligados (`files` del encabezado de `GET .../results`) se
    listan aparte y se cruzan junto con los nuevos. Con la conciliación pendiente, "Quitar" llama
    `DELETE .../files/{fileId}` tras confirmar: el back apaga solo el vínculo y, si era el único de su
    banco y ya estaba cruzada, vuelve a cruzar sin él (`rematched`). Responde 409 con `groups` si hay
    relaciones manuales con movimientos de ese banco; el aviso los lista (`blockingGroups`) para
    deshacerlos primero desde el detalle de la línea.

Código: `data/bank-catalog.service.ts`.

<a id="formato-de-reportes"></a>
## Revisión del formato antes de enviar el reporte (front)

- Antes de `POST /reconciliation/bank-reports/read`, el paso 1 lee la primera hoja en el navegador
  (`BankFormatReader`, `read-excel-file` con import dinámico) y revisa **solo el formato** con
  `checkBankFormat`: que exista el encabezado con las columnas obligatorias de ese banco y al menos una
  fila debajo. Los valores los lee y valida el back.
- Las reglas copian a los lectores del back (`*Columns.REQUIRED` y su forma de hallar el encabezado),
  para no rechazar lo que el back acepta ni dejar pasar lo que rechaza:

  | Banco | Encabezado | Columnas obligatorias |
  |---|---|---|
  | `BANCOLOMBIA` | fila (de las 20 primeras) con todas | CODIGO ESTABLECIMIENTO, FECHA DE TRANSACCION, VALOR TOTAL, VALOR NETO, CODIGO AUTORIZACION, NO TERMINAL |
  | `COLPATRIA` | primera fila con datos; sin tildes | ID MOVIMIENTO, NATURALEZA, FECHA, DESCRIPCION, VALOR DEBITO, VALOR CREDITO |
  | `DAVIVIENDA` | texto con ";"; fila con COMERCIO | COMERCIO, F VALE, VLR TOTAL, VLR ABONO, AUTORIZACION, TERMINAL |
  | `CAJA_SOCIAL` | texto con ";"; fila con CODIGO_UNICO_REAL | FECHA_TRANSACCION, CODIGO_UNICO_REAL, VALOR_VENTA, NUMERO_APROBACION |
  | `RAPPI` | fila (de las 20 primeras) con todas; es la 3.ª | STORE ID, ORDEN ID, ESTADO, FECHA DE CIERRE, VENTAS CON DESCUENTO, USO Y ALQUILER DE PLATAFORMA RAPPI, SUBTOTAL ANTES DE IMPUESTOS |
  | `RAPPI_PAGO` | fila (de las 20 primeras) con todas; sin tildes | ID DE LA ORDEN, ID DE LA TIENDA, FECHA DE CREACION ORDEN, ESTADO DE LA ORDEN, TIPO DE TRANSACCION, VENTA BRUTA, USO Y ALQUILER DE PLATAFORMA RAPPI, SUBTOTAL ANTES DE IMPUESTOS, VALOR NETO |

- Davivienda y Caja Social llegan como texto separado por ";" pegado en la primera columna; Excel lo
  parte en cada coma, así que la fila se reconstruye uniendo las celdas con "," y se separa por ";".
- Si no pasa, el card derecho muestra "Archivo inválido" con el motivo ("No parece un reporte de…") y
  las columnas que faltan, y el archivo no se envía. Un banco nuevo sin regla pasa directo al back.
- Los ejemplos de cada formato están en `public/`; cada uno pasa solo con su banco.
- Si el back cambia las columnas obligatorias de un lector, hay que actualizar `BANK_FORMATS`.

Código: `data/bank-format.util.ts`, `data/bank-format-reader.service.ts`,
`reconciliation-process/reconciliation-process.ts` (`readBankFile`).

<a id="reportes-del-banco"></a>
## Reportes del banco por conciliación (`/reconciliation/reconciliations/{id}`)

- Reconciliation Service. `POST /reconciliation/bank-reports/read` (vista previa, no guarda) y, ya
  dentro de la conciliación, `POST .../files` (carga; 201, o 200 con `alreadyLoaded` si el archivo ya
  estaba y solo se liga) piden `import_settlements`; `POST .../match` (cruza solo la tienda y el
  periodo de la conciliación) y `POST .../confirm` piden `match_reconciliation`; `GET .../results`
  pide `view_reconciliation`. `describeBankReportError` nombra en el 403 el permiso según la ruta.
  Multipart con `bank` y `file`; máximo 50 MB. Con la conciliación confirmada, carga y cruce
  responden 409.
- Paso 1: banco + archivo → vista previa (`toStatementResult`): sin transacciones es "Archivo
  inválido"; con filas que no cuadran, "Campos faltantes" (no deja avanzar); un 400 trae el motivo
  del back (p. ej. "No parece un reporte de Davivienda…"). "Siguiente" exige al menos un reporte
  agregado o ya ligado, que no se esté leyendo un archivo y que la conciliación no esté confirmada.
- Paso 2: los reportes se suben uno tras otro (`concatMap`), luego un solo cruce y el resultado. Las
  filas sin franquicia llevan como subtítulo los bancos de la conciliación unidos con " / ".
- Tarjeta "Resultado de la carga" (`LoadResult`, CU8 paso 6): en el paso 2, una por reporte cargado
  (`loadResults`), encima del resultado del cruce. Cuatro tarjetas con icono a la izquierda
  (incorporados, omitidos por duplicado, con error y leídos) y, a la derecha, etiqueta y valor en
  columna; cada una es su propio `dl`. Las líneas rechazadas se despliegan debajo. Sin encabezado: no
  repite banco ni archivo. Las filas ilegibles con línea y motivo también se ven en el paso 1
  (`StatementResult`).
- Paso 2: carga → cruce → resultado; la barra avanza sola hasta el 80% y el 100% llega con el
  resultado. El resultado se trae completo (`allResults`, de 100 en 100 en paralelo) porque la
  tabla filtra, ordena y marca líneas en el front; al ir por conciliación son decenas o cientos de
  filas, no el reporte entero. Con error: mensaje del back, "Volver a la carga" y "Reintentar".
- Paso 2 → 3: el botón primario dice "Confirmar conciliación" y llama `POST .../confirm`
  ([#asiento-netsuite](#asiento-netsuite)). Solo pasa al
  paso 3 si el backend la confirmó; el paso 3 muestra cuántas ventas quedaron conciliadas, con
  diferencia y sin coincidencia. La conciliación pasa a `conciliado` también en el store.
- `GET .../results` trae el encabezado de la conciliación: si la sesión no la tiene (p. ej. tras
  recargar), el proceso arma la corrida con él (`runFromHeader`) en vez de decir que no existe. Si
  está confirmada, el paso 1 lo avisa y no admite más reportes.
- `toResultRow`: `MATCH` / `DIFFERENCE` / `UNMATCHED` → `coincide` / `diferencia` /
  `sin_coincidencia`; `pos` o `bank` en `null` es el lado sin pareja; el subtítulo (`channel`) es la
  `description` (franquicia o, si solo hay POS, el medio: "Tarjeta"); el comentario traduce la regla
  (`rule`). Sin medio de pago del portal (`tenderMedia: null`) ni `candidates`.
- "Ajustar monto" de una línea se guarda en el back como relación manual
  ([#relaciones-manuales](#relaciones-manuales)). "Marcar pendiente" también va al back
  ([#marcar-pendiente](#marcar-pendiente)); "Reconciliar" (con extracto) sigue solo en el front.
- `GET .../results` acepta `status` (`MATCH`, `DIFFERENCE`, `UNMATCHED`, `TO_MANAGE`) y `search`
  (`ResultsFilter`). Las tablas del paso 2 y del detalle buscan por referencia en el servidor
  (`createResultSearch`): el resultado completo se queda en memoria (KPI, marcas, orden) y la búsqueda
  solo decide qué filas se ven.
- Las coincidencias de una conciliación confirmada llegan con `reconciled` y la etiqueta dice
  "Conciliado" en vez de "Coincide".

Código: `data/bank-report-api.service.ts`, `reconciliation-process/reconciliation-process.ts`,
`components/load-result/load-result.ts`.

<a id="relaciones-manuales"></a>
## Relaciones manuales (`/relations`, DED 7.9 paso 4)

- Reconciliation Service, permiso `match_reconciliation` (las candidatas, `view_reconciliation`). Solo
  con la conciliación pendiente: confirmada responde 409. Por eso el detalle de línea recibe
  `reconciliationId` solo entonces (en el paso 2 siempre; en `/conciliacion/:id`, si está pendiente).
- Con `reconciliationId`, el **"Ajustar monto"** del detalle de línea usa `RelationCandidates` en vez
  de los candidatos simulados: lista `GET .../results/{itemId}/candidates` (filas sueltas del lado
  contrario, las más cercanas en importe primero, 10 por página, búsqueda por referencia) y la
  selección se conserva entre páginas. "Reconciliar" sigue siendo cargar un extracto bancario para la
  línea (dropzone, revisión y "Confirmar reconciliación"), igual que sin back.
- Solo una fila `sin_coincidencia` y sin bloque (`group`) se puede relacionar (el back responde 400
  si ya tiene pareja). Mientras se eligen, la tabla del banco y la diferencia suman las candidatas.
- "Confirmar ajuste" manda `POST .../relations` con `itemIds` (la línea más las candidatas) y la
  nota como motivo (`validateNote`). El back deja las filas como un bloque Coincide `MANUAL-<id>`
  (`action: RECONCILE`, `note`); su diferencia cuenta como residuo al confirmar.
- En una fila de un bloque (Rappi o `MANUAL-<id>`) el detalle muestra la diferencia del bloque que
  manda el back, no la de su lado; con residuo va en amarillo aunque la fila diga "Coincide".
- Una fila manual muestra "Relacionada a mano" y, con permiso, "Deshacer relación"
  (`DELETE .../relations/{group}`): sus filas vuelven a quedar sin coincidencia.
- Tras relacionar o deshacer, quien aloja el detalle cierra el drawer y vuelve a pedir el resultado.
  El paso 2 además marca (o desmarca) las filas de la relación. Las tablas muestran "Relación manual"
  bajo el estado y la nota en "Notas" (`toResultRow`: `manual`, `manualNote`).
- Un cruce nuevo respeta las relaciones manuales (lo hace el back).

Código: `data/bank-report-api.service.ts`, `reconciliation-process/line-detail/**`.

<a id="marcar-pendiente"></a>
### Marcar pendiente (`POST .../results/{itemId}/pending`)

- Mismo permiso y mismas condiciones que relacionar (`canRelate`): `match_reconciliation`, fila sin
  coincidencia, sin bloque y sin acción. Cuerpo `{ note? }`; responde como una relación manual.
- La fila vuelve con `pending: true` y `action: PENDING`: el detalle dice "Marcada como pendiente.",
  la tabla muestra "Pendiente" bajo el estado y la nota (o el texto por defecto) en "Notas". El back
  también expone `DELETE .../results/{itemId}/pending` para quitar la marca; el front aún no lo usa.
- Tras marcarla, el paso 2 cierra el drawer, la selecciona y vuelve a pedir el resultado
  (`applyBackChange`). No hay opción "Pendiente" en el filtro de la tabla (decisión del producto).
- Sin `reconciliationId` (maqueta) sigue resolviéndose en el front.

<a id="asiento-netsuite"></a>
## Umbral del residuo y asiento a NetSuite (`confirm`, 4.5 y 4.6)

- Si el residuo de algún medio de pago (bruto menos neto, comisión, retenciones y otros) pasa del
  umbral, `POST .../confirm` responde 409 con `threshold` y `lines` (`residualConfirmation`). El paso 2
  abre "Residuo sobre el umbral" con la tabla por medio de pago; "Confirmar de todos modos" repite la
  llamada con `confirmResidual=true`. Otro 409 (ya confirmada, movimientos tomados por otra
  conciliación) sale como mensaje.
- La confirmación trae `netsuite`: la solicitud de asiento (`PENDING` hasta que NetSuite libere el
  servicio; luego `PROCESSING`, `SENT` o `ERROR`), el umbral y los importes por medio de pago y banco.
  `NetsuiteRequestCard` la muestra en el paso 3 ("Confirmada con asiento pendiente", "Asiento
  registrado", "Error de asiento").
- El back no expone esa solicitud en `GET .../results`: el front la guarda en `ReconciliationRunsStore`
  (`saveNetsuite`, `localStorage`) y el detalle de la conciliación la muestra solo si se confirmó en
  este navegador. Hace falta que el back la agregue al encabezado para verla siempre.

Código: `data/bank-report-api.service.ts`, `components/netsuite-request/**`,
`reconciliation-process/reconciliation-process.ts`.

<a id="envio-y-resultado"></a>
## Resultado: modelo y datos de ejemplo

- El resultado real llega de los reportes del banco ([#reportes-del-banco](#reportes-del-banco)).
  `MOCK_RECONCILIATION_RESULT` (`src/testing/fixtures/`) solo lo usan las pruebas y el resto de esta sección lo describe.
- El front solo muestra el resultado: conteos, porcentajes (0 a 100, un decimal) y el estado de
  cada línea (`coincide`, `diferencia`, `sin_coincidencia`) llegan calculados. Las pruebas usan KPI
  que no cuadran con las líneas a propósito.
- El fixture usa `crossMatchTransactions` sobre los fixtures de ventas y liquidaciones.
  `sale_only` y `settlement_only` dan `sin_coincidencia`.
- Relación 1 a muchos: `bank` es una lista de `ReconciliationBankMovement` (vacía si no hay
  movimientos) y `difference` = POS − suma de `bank` (`bankTotal`). Las primeras 10 líneas siguen el
  plan `ONE_TO_MANY` (una venta POS repartida en 2 a 4 abonos) y cubren los tres estados:
  `coincide` (la suma cuadra), `diferencia` (cuadra parcialmente; 5 abonos) y `sin_coincidencia` (0 abonos).
- Cada línea por gestionar trae también `candidates`: 5 movimientos sin asignar que el back sugiere al
  ajustar (liquidaciones sueltas del medio más cercanas al monto y, si faltan, depósitos sintéticos).
  Vacío en las `coincide`.
- El mock conserva solo 10 líneas por gestionar (`TO_MANAGE`: 2 diferencias y 8 sin coincidencia) y todas las
  coincidentes: 57 líneas, con las gestionables repartidas en las páginas 1 a 3 de la tabla.
- La tabla del paso muestra en "Banco" la suma de los movimientos con "N movimientos" debajo, y la
  columna "Notas" el comentario registrado. El CSV del resultado (Fecha, Referencia, Medio de pago,
  POS, Banco, Movimientos banco, Estado, Notas) lleva montos sin formato de moneda (sumables en
  Excel), deja vacío el banco sin movimientos y refleja los ajustes y notas (`buildResultCsv`).

Código: `data/reconciliation-result.model.ts`,
`reconciliation-result.util.ts`, `src/testing/fixtures/reconciliation-result.fixture.ts`,
`reconciliation-process/result-status-tag/**`.

<a id="detalle-de-linea"></a>
## Detalle de una línea del resultado

- El back entrega por línea el lado POS (`pos`: referencia, monto, concepto y método de pago; `null`
  si no existe), los movimientos del banco (`bank`, lista), la diferencia y un comentario. El front
  solo los pinta: el POS en un card (un tercio) y el banco en una tabla de movimientos (dos tercios)
  con contador, "Total banco" y una barra "Cubre el X% del monto del POS" (topada en 100). La tabla
  muestra 3 movimientos (246px, encabezado fijo); con más aparece el scroll.
- Diferencia (un tercio) y notas (dos tercios) van en la misma fila; los botones, debajo.
  `coincide`: sin acciones y notas de solo lectura (el comentario del back). `diferencia` y
  `sin_coincidencia`: "Marcar pendiente", "Ajustar monto" y "Reconciliar", que exigen
  `manage_differences`. Las notas se activan solo con los dos últimos y son obligatorias.
- Las acciones van al fondo de la columna de notas, del mismo alto que la card de diferencia, y
  "Confirmar ajuste" a la derecha de la fila. Los botones con color de semáforo
  (`status-card-warning`/`-success`) llevan la clase solo mientras están habilitados: la clase usa
  `!important` y taparía el estilo deshabilitado.
- Las notas siguen el patrón `.info-field` de "Administración de usuarios": icono + "Notas" arriba y,
  abajo, el texto; al elegir "Ajustar monto" o "Reconciliar" el texto se reemplaza por un input.
- Las notas pasan `validateNote`: 10 caracteres, dos palabras distintas de 2 letras o más y 4
  letras diferentes; así un "." o una letra suelta no habilitan el botón. No detecta texto sin
  sentido más largo.
- "Ajustar monto" reutiliza `CandidateList`, sembrada con `service.bindSeed`: los movimientos actuales
  del banco (`bank`) arrancan seleccionados y detrás van las `candidates` de la línea sin seleccionar (el
  pool compartido no se usa). La tabla del banco lista lo seleccionado (`movementFromSettlement`) y la
  diferencia sale de su suma; confirma con
  `service.save()`, que reasigna liquidaciones en `ResolvedMatchesStore` y no se deshace. El ajuste
  guarda además los movimientos elegidos y la nota en `LineResolution`. "Reconciliar" reutiliza
  `BankFileDropzone` y `StatementResult` (mismas reglas que el paso 1); con un archivo `valid` aparece
  "Confirmar reconciliación" bajo el resumen, que exige una nota válida. Al pulsarlo, el resumen y el
  botón se reemplazan por `ProcessingIndicator` (espera simulada de 5 s) y, al terminar, se registra la
  acción; no llama a `save()`.
- `LineDetail` aloja su propio `DifferenceManagementService` y lo liga a la línea con `bindOrder`.
- Con `readonly` (conciliación que ya no admite cambios) no hay acciones: se ve el POS, el banco, la
  diferencia y la nota.
- `LineResolution` y `LINE_ACTION_LABEL` viven en `data/line-resolution.model.ts` para que el store
  los guarde sin depender del componente.
- Registrar la acción habilita la marca de la línea y la marca; con la acción ya registrada el detalle
  queda de solo lectura. Las acciones se guardan por conciliación en `ReconciliationRunsStore`
  ([#corridas](#corridas)) y no se borran al volver a cruzar.
- Al reabrir una línea ajustada, el detalle muestra los movimientos guardados, la diferencia
  recalculada y la nota; la tabla del paso refleja el nuevo total, "N movimientos · ajustado" y la nota.

Código: `reconciliation-process/line-detail/**`, `components/**` (incl. `processing-indicator`, también
usado en el paso "Validación"), `difference-management/components/**`.

<a id="resumen-final"></a>
## Resumen del paso "Resultado"

- Se muestra al pulsar "Siguiente" con todas las líneas marcadas. Total POS y Total banco vienen del
  back (`ReconciliationResult.totals`); los conteos salen de las acciones registradas.
- "Diferencias resueltas" cuenta las acciones distintas de "Marcar pendiente". "Conciliados" suma las
  líneas `coincide` y esas resueltas, con su porcentaje sobre el total. Las pendientes no cuentan,
  aunque el texto del banner siempre dice que todo quedó conciliado.
- El indicador "Por gestionar" del paso anterior cuenta las líneas con el checkbox aún bloqueado.
- Los 4 indicadores del paso "Validación" son botones: `toggleFocus` pone sus líneas primero en la tabla
  (partición estable en `tableRows`, sin ocultar las demás) y regresa a la página 1. "Por gestionar" se
  reordena según las acciones registradas.

Código: `reconciliation-process.ts` (`summary`, `pendingCount`).

<a id="importacion-masiva"></a>
## Importación masiva de movimientos bancarios

- Mismo formato que el CSV de "Gestión de diferencias" (`referencia,descripcion,monto,fecha`, con
  encabezado opcional), pero el resultado no se ata a una orden: el archivo se resume en
  incorporados, duplicados y líneas con error. Por eso no reutiliza `parseSettlementsCsv`, que
  construye liquidaciones listas para el pool de una orden.
- El archivo se parsea una vez y ese resultado se pasa a `summarizeBankImport` y
  `simulateBankImportRejection`.
- "Duplicado" se simula contra las referencias de las liquidaciones mock del medio de pago elegido,
  para anclar el resumen a datos de la app.
- El rechazo es simulado y lo decide quien llama, no el contenido del archivo: usa el primer error
  real del parser o, si no lo hay, uno sintético sobre la última línea con datos.
- Hoy ninguna pantalla consume este util.

Código: `data/bank-import.util.ts`.

<a id="agrupacion-por-tender-y-dia"></a>
## Agrupación por medio de pago y día

- `groupByTenderDay` totaliza lo vendido y lo liquidado por día + medio de pago, porque el banco
  liquida en lote por día; comparar totales diarios es lo que se concilia contra el estado de
  cuenta. Los totales salen de sumar ventas y liquidaciones (redondeo a 2 decimales), no del cruce
  por orden.
- Estado del grupo: `por_conciliar` si hay venta y nada liquidado, `conciliado` si los totales
  coinciden y `desconciliado` en otro caso (incluye la liquidación sin venta).
- `actionableOrder` es la primera orden `sale_only` o `amount_mismatch` del grupo, para que
  "Gestionar" abra una resolución concreta (que es por orden). Es `null` si el grupo está
  conciliado o solo tiene liquidaciones sin venta.
- Hoy ninguna pantalla consume este util.

Código: `data/group-by-tender-day.util.ts`.

<a id="cruce-de-transacciones"></a>
## Cruce de transacciones y estados de cruce

- `crossMatchTransactions` empareja ventas del POS y liquidaciones por `orderId`. Es la única fuente
  del estado por orden (`MatchStatus`); "Gestión de diferencias" y el resultado simulado lo usan.
- Una orden puede liquidarse en varios depósitos (p. ej. abono parcial más ajuste): se suman todas
  sus liquidaciones para `status` y `difference`. `TransactionMatch.settlement` es solo la primera,
  como fila representativa para mostrar folio, lote o descripción; el monto no depende de ella.
- `difference` es venta menos total liquidado; `date` es la de la venta si existe. Las
  liquidaciones sin venta quedan como `settlement_only` (anomalía: duplicado o venta no capturada).
- `ReconciliationStatus` (3 estados, por día + medio de pago) agrupa en `desconciliado` las dos
  causas por orden que no cuadran (monto distinto y liquidación sin venta). Por ser otro concepto,
  `ReconciliationStatusTag` no reutiliza `MatchStatusTag`.

Código: `src/app/shared/utils/cross-match.util.ts`,
`src/app/shared/models/reconciliation-item.model.ts`,
`src/app/shared/components/match-status-tag/**`, `reconciliation-status-tag/**`.

<a id="stores-compartidos"></a>
## Stores compartidos: "Desconciliar" y matches resueltos

- `ResolvedMatchesStore` guarda los matches manuales confirmados en "Gestión de diferencias", por
  `tenderMedia|orderId`: monto liquidado (suma de lo elegido), ids de liquidaciones, nota y fecha.
  Es `root` porque `DifferenceManagementService` y el servicio de la tabla se proveen por ruta (una
  instancia por visita) y no hay backend: así la vista de conciliación refleja el match al volver sin
  recargar.
- `ReconciliationOverridesStore` guarda el "Desconciliar" manual por grupo `tenderMedia|date` (la
  fila que lo dispara ya es un total agrupado): fuerza `desconciliado` aunque los montos cuadren. Es
  `root` por el mismo motivo. No hay "volver a conciliar"; si se necesita, se agrega un método
  simétrico en este store. Hoy ninguna pantalla lo consume.
- Ambos viven en memoria: se pierden al recargar.

Código: `src/app/shared/data/reconciliation-overrides.store.ts`,
`resolved-matches.store.ts`.

<a id="comparativa"></a>
## Detalle de una conciliación (`/conciliacion/:runId`)

- Se abre con un clic en la fila de la tabla de "Conciliación bancaria" o con "Ver". Todo sale de
  `GET .../results` (`allResults`, todas las páginas; permiso `view_reconciliation`), así que funciona
  también tras recargar la página: si la sesión no tiene la corrida, la arma del encabezado
  (`runFromHeader`).
- Muestra los datos generales (código, fecha de creación, estatus, empresa, restaurante, periodo) y
  los reportes ligados. Debajo van los 3 KPI del cruce y **la misma tabla del paso 2**, sin checkbox.
- Cada fila (clic o Enter) abre el **detalle de la línea del paso 2** en un drawer
  ([#detalle-de-linea](#detalle-de-linea)), sin "Marcar pendiente" (`showPending = false`): aquí no
  hay marcas que habilitar; solo "Ajustar monto" y "Reconciliar". Se puede gestionar (`canEditLines`) si la conciliación
  está pendiente o desconciliada; en otro estado el detalle va con `readonly` (sin acciones). Las
  acciones se guardan por conciliación en el store y la tabla refleja el total ajustado, la acción
  bajo el estado y la nota; el proceso las ve al continuar y arranca con esas líneas marcadas.
- Clic en un KPI pone sus líneas primero, como en el paso 2.
- Sin filas: si no hay reportes, "aún no tiene reportes del banco"; si los hay, "aún no se cruzan".
- "Continuar conciliación" lleva al proceso (`/conciliacion/:id/proceso`) cuando hay
  `import_settlements` y `match_reconciliation` y la conciliación no está confirmada. "Desconciliar"
  y "Reintentar reversión" exigen `undo_reconciliation`. Aparece en el estado vacío y al pie de
  la tabla.
- El estatus que manda es el del back (`mergeRunWithHeader`), salvo los tres de la desconciliación,
  que hoy solo viven en el front; tras recargar se reaplican con `withLocalStatus`. "Continuar
  conciliación" solo aparece en las pendientes. El proceso usa la misma regla.
- Conciliada: "Desconciliar" al pie. Alertas por estado: "Desconciliación pendiente" (info, con el
  motivo), "Error de reversión" (con "Reintentar reversión") y "Conciliación desconciliada".
- Tabla "Historial" cuando hay eventos ([#desconciliar](#desconciliar)).
- Con error de red o del servidor, "Reintentar"; solo un 404 dice que la conciliación no existe. El
  subtítulo del encabezado repite código, restaurante y periodo.

Código: `src/app/features/reconciliation-dashboard/reconciliation-compare/**`.

<a id="desconciliar"></a>
## Desconciliar con motivo (CU10, 4.7 del seguimiento)

- Sin endpoint en el back: todo el flujo vive en el front (`UnreconcileService` + el store) y queda
  listo para cambiar `reverse()` por la llamada real.
- Estados: `conciliado` → "Desconciliar" con motivo → `desconciliacion_pendiente` (se revierte el
  asiento) → `desconciliado`, o `error_reversion` si la reversión falla; desde ahí "Reintentar
  reversión" vuelve a `desconciliacion_pendiente`.
- `reverse()` hoy es una espera simulada (`REVERSAL_DELAY_MS`, 4 s) que siempre termina bien; un
  error en el observable lleva a `error_reversion` con el mensaje en el historial. `UnreconcileService`
  es `root`: la reversión sigue aunque se cambie de pantalla, y una que quedó en curso al recargar se
  retoma (`pendingReversals`).
- Motivo obligatorio (`UnreconcileModal`), con las reglas de `validateNote`. El error se muestra solo
  tras intentar confirmar o salir del campo con texto; entonces `aria-invalid="true"`,
  `aria-describedby` apunta al mensaje, se anuncia por una región `aria-live` y el foco vuelve al campo.
- Historial (`RunHistoryEvent`, el más reciente primero): solicitud (con motivo y usuario de la
  sesión), error, reintento, fin de la reversión (usuario "Sistema") y cada línea gestionada después
  de desconciliar (detalle: referencia · acción).
- Desconciliada, las líneas se pueden volver a gestionar desde el detalle; una ya resuelta muestra
  "Volver a ajustar", que quita su acción (`clearResolution`) para registrar otra.

Código: `data/unreconcile.service.ts`, `data/reconciliation-runs.store.ts`,
`components/unreconcile-modal/**`, `reconciliation-compare/**`.

<a id="datos-mock"></a>
## Sin datos mock en la app

Conciliación no trae cuentas bancarias, series de KPI ni movimientos de ejemplo: todo sale del back.
Los fixtures que siguen existiendo están en `src/testing/fixtures/` y solo los importan las pruebas.
