# Gestión de diferencias

Porqué de la resolución manual de una línea: candidatos, importación CSV y guardado. Lo visual
está en [MASTER.md](../../design-system/conciliation/MASTER.md), "Patrón: resolución manual de un
cruce (candidatos seleccionables + CSV)". El store de matches resueltos se documenta en
[`conciliacion.md#stores-compartidos`](conciliacion.md#stores-compartidos). Convención: [README](README.md).

<a id="pantalla"></a>
## Dónde se usa y estado

- La resolución vive dentro del [detalle de línea](conciliacion.md#detalle-de-linea) del proceso
  de conciliación ("Ajuste"). Ya no hay pantalla propia: la ruta
  `conciliacion/:tenderMedia/diferencias/:orderId` dependía de ventas y liquidaciones mock y se quitó
  junto con ellas.
- El detalle de línea provee su propio `DifferenceManagementService` y le entrega una vez sus signals:
  `bindOrder` (medio de pago y referencia de la línea) y `bindSeed` (movimientos del banco que el back
  ya vinculó y los candidatos que sugiere). El servicio deriva todo con `computed`
  ([ADR-0002](../architecture/decisions/0002-estado-signals-en-servicios.md), punto 6).
- Selección, nota y liquidaciones importadas son `linkedSignal` sobre la clave `tender|orden`: al
  pasar a otra línea se reinician solas.
- La lista de candidatos (`CandidateList`) y la importación de CSV (`SettlementsImport`) son componentes
  aparte que leen y escriben en el `DifferenceManagementService` del anfitrión.
- Selección: un `Map` `settlement.id → origen` que solo guarda las seleccionadas. Arranca con los
  movimientos que el back vinculó (origen `backend`); cualquier toggle del usuario la deja como
  `manual`. `suggestedByBackend` del candidato no cambia al tocarla.

Código: `data/difference-management.service.ts`, `data/difference-management.model.ts`,
`reconciliation-dashboard/reconciliation-process/line-detail/line-detail.ts`.

<a id="candidatos"></a>
## Orden de los candidatos

- Primero los movimientos que el back ya vinculó, luego los que sugiere y al final los importados por
  CSV en la sesión, sin repetir id. El front no busca candidatos por su cuenta: todos salen del back o
  del archivo que sube el usuario.
- La lista tiene scroll interno de 5 tarjetas y un filtro por referencia, porque crece tras importar.

Código: `data/difference-management.service.ts` (`candidates`).

<a id="importacion-csv"></a>
## Importación CSV

- Formato: `referencia,descripcion,monto,fecha` (fecha `AAAA-MM-DD`), encabezado opcional. Cada
  línea inválida produce un error con su número de línea y no detiene las demás.
- Parser deliberadamente simple: separa por coma, sin comillas ni comas dentro de un campo. Basta
  para el CSV de referencia; con un import real lo sustituye la validación del backend.
- Las filas reciben id `IMP-<tender>-<línea>-<referencia>` y lote `CSV-IMPORTADO`, y solo viven en
  el servicio mientras no cambie la línea.
- El `<input type="file">` se vacía tras leer para poder elegir el mismo archivo otra vez.

Código: `data/csv-import.util.ts`, `components/settlements-import/**`.

<a id="guardado"></a>
## Guardado (sin backend) y payload

- No hay endpoint todavía. `save()` arma el payload que se enviaría (`SaveResult`: referencia de la
  línea, ids de liquidaciones, monto liquidado y nota) y lo registra en `ResolvedMatchesStore` (root,
  sobrevive la navegación) ([`conciliacion.md#stores-compartidos`](conciliacion.md#stores-compartidos)).
- Requiere medio de pago, al menos una liquidación seleccionada y nota no vacía (`canSave`).

Código: `data/difference-management.service.ts` (`save`), `line-detail.ts` (`confirm`).
