# Guías por módulo (driver.js)

Por qué y cómo funcionan las guías paso a paso de cada pantalla. Primera etapa: "Roles y permisos", "Nuevo rol", el modal "Nuevo usuario" y "Administración de usuarios".
El botón del menú se documenta también en [`layout-y-tema.md#menu-lateral`](layout-y-tema.md#menu-lateral).
Convención: [README](README.md).

<a id="como-funciona"></a>
## Cómo funciona

- **Una guía por pantalla.** El componente de la ruta llama `registerTour(GUIA, { ready })` en su
  constructor. Mientras la pantalla está montada, esa guía es la "activa" de `TourService`; al
  salir se borra y, si estaba abierta, se cierra.
- **La primera vez se abre sola.** Cuando `ready()` es verdadero (p. ej. terminó de cargar la tabla)
  y tras el siguiente render, `startIfFirstTime` la abre si el usuario no la ha visto.
- **"Vista" = cerrada o terminada.** Al cerrarse por cualquier vía (Terminar, ×, Esc o clic en el
  fondo) se marca como vista. Se guarda en `localStorage`, clave
  `conciliation-tour-seen:<usuario>`, con la lista de ids. El back no tiene un campo para esto: en
  otro navegador, o al limpiar el almacenamiento, la guía vuelve a abrirse una vez.
- **"Ver guía" en el menú.** Al pie, sobre "Cerrar sesión", abre la guía de la pantalla actual
  cuantas veces se quiera. Si la pantalla no tiene guía, el botón queda con `aria-disabled` (no
  `disabled`, para que el tooltip "Esta pantalla aún no tiene guía" se muestre y se anuncie).
- **Modales: pila de guías.** Un modal declara su guía con `registerTour(GUIA, { when: () => visible() })`:
  mientras se cumple, su guía queda encima de la de la pantalla (`TourService` guarda una pila) y al
  cerrarse vuelve la de abajo. Como el fondo del modal tapa el menú, el modal lleva su propio
  botón "Ver guía", y con la guía abierta se apaga `nzKeyboard` para que Esc no cierre el modal.
  `visible` se pone en `nzAfterOpen`: así la guía mide los campos después de la animación.
- **Top layer.** La CDK abre los modales con la API Popover (top layer), que gana a cualquier
  `z-index`: sin más, el globo y el fondo de driver.js quedan debajo del modal. Si hay un popover
  abierto, `TourService` los mueve a una capa propia `.app-tour-layer` (`popover="manual"`, abierta
  después, por eso queda encima). driver.js los vuelve a colgar de `<body>` en cada paso, así que
  un `MutationObserver` los regresa a la capa. No se usa la clase `.driver-layer` de driver.js
  porque la borra cuando queda vacía al cambiar de paso. La capa solo se abre si el elemento
  resaltado está dentro de un popover abierto (o un paso centrado con un modal abierto): un
  desplegable que abre la propia guía no cuenta, porque debe verse por encima del fondo oscuro.
- **Pasos que abren algo (`onEnter` / `onLeave`).** Un paso puede abrir, p. ej., unos selectores
  para que se vean sus opciones. `onEnter` corre en un `setTimeout` tras resaltar: el clic en
  "Siguiente" aún se propaga y la CDK cerraría lo recién abierto como clic afuera. Después se
  devuelve el foco al globo. `onLeave` corre al salir del paso y también al cerrar la guía a media
  ruta. `align` (`start` por defecto) mueve el globo para que lo abierto no lo tape.
- **El foco se queda en el globo.** Un selector con búsqueda toma el foco en el siguiente render, y
  cada vez que driver.js vuelve a colgar el globo de `<body>` (y la capa lo regresa) el foco se pierde.
  `TourService` lo devuelve tras `onEnter` (en `setTimeout` y `afterNextRender`, solo mientras siga el
  paso) y la capa recuerda el último elemento enfocado dentro del globo para devolverlo al moverlo.
- **La guía no ensucia formularios.** Abrir y cerrar un selector lo marca como tocado; el modal
  "Nuevo usuario" devuelve "Roles" a no tocado al salir del paso para que no aparezca su error.
- **Esc siempre cierra la guía.** La CDK se queda con Esc para cerrar sus desplegables abiertos
  (`preventDefault`) y driver.js entonces lo cede. Por eso, con el foco en el globo, `TourService`
  atrapa Esc en fase de captura y cierra la guía (y con ella, vía `onLeave`, lo que abrió).
- **Pasos ausentes se omiten.** Antes de abrir se descartan los pasos cuyo `element` no está en
  pantalla (tabla vacía, botón sin permiso). Un paso sin `element` se muestra centrado.
- **Carga diferida.** `driver.js` se importa con `import()` solo al abrir una guía; su CSS (~7 kB)
  va en `angular.json` → `styles` para que el tema de abajo le gane por orden.
- **`core` no importa de `features`** (ADR-0001): la definición vive junto a su pantalla y se
  registra desde ahí; el menú solo lee `TourService.active`.

Código: `src/app/core/tour/**`, `src/app/core/layout/menu/**`.

<a id="accesibilidad"></a>
## Accesibilidad

- driver.js pone `role="dialog"` y `aria-labelledby` (título) en el globo, mueve el foco a él
  (`focus: 'popover'`) y se maneja con teclado (flechas, Esc). Esc cierra la guía con una sola
  pulsación aunque el paso tenga desplegables abiertos.
- Al cerrar, el foco vuelve al elemento que lo tenía antes de abrir (p. ej. "Ver guía").
- Cada paso empieza con un título y su texto se entiende sin ver la pantalla resaltada.
- Con `prefers-reduced-motion: reduce` se apagan la animación y el desplazamiento suave.
- El globo mide `min(360px, 100vw - 32px)` para no salirse en pantallas angostas ni con zoom.

<a id="tema"></a>
## Tema

`.driver-popover.app-tour` en `src/styles.scss` usa los tokens: fondo `--color-card`, borde
`--color-border`, texto `--color-card-foreground`, botón "Siguiente/Terminar" en `--color-primary`
(sale de la paleta elegida; Azul por defecto). La flecha solo pinta su lado visible con
`--color-card`; los otros tres quedan transparentes como en `driver.css`.

<a id="definir-una-guia"></a>
## Definir una guía para otro módulo

1. Crear `<pantalla>.tour.ts` junto al componente con un `TourDefinition`: `id` estable (no
   cambiarlo, o todos la verán de nuevo), `label` (sale en el tooltip "Ver guía: …") y `steps`.
2. Marcar los elementos con `data-tour="<modulo>-<parte>"`; en tablas, solo la primera fila
   (`[attr.data-tour]="first ? '…' : null"`).
3. Llamar `registerTour(GUIA, { ready: () => !cargando() })` en el constructor del componente.
4. Respetar la [estructura de pasos](#estructura-de-pasos).

<a id="estructura-de-pasos"></a>
## Estructura de pasos (regla general)

- **Paso 1: introducción** de la pantalla, sin `element` (globo centrado): qué es y para qué sirve.
- **Último paso: "Ver guía".** En una pantalla, el del menú (`[data-tour="tour-replay"]`); en un
  modal, su propio botón "Ver guía".
- **Entre ambos, de 6 a 8 pasos** que explican el funcionamiento (no cuentan la introducción ni
  "Ver guía"). En total, máximo 10.
- **Selectores desplegados.** Si un paso presenta un selector, se despliega para que se vean sus
  opciones (`showOptions(...)` de `core/tour/show-options.ts` como `onEnter`/`onLeave`). Excepción:
  los bloqueados no se abren (p. ej. Ubicaciones, que depende de Subsidiarias). El globo va del lado
  contrario al desplegable para que no lo tape.

<a id="guia-de-roles"></a>
## Guía de "Roles y permisos"

`roles-permisos`, 8 pasos: introducción, "Nuevo rol" (botón del header), la tabla; en la primera
fila, nombre y código, permisos, personas y acciones; y "Ver guía" del menú. Se abre sola cuando
`AccessCatalogService.loading()` termina.

Código: `src/app/features/user-management/roles-permissions/roles-permissions.tour.ts`.

<a id="guia-de-nuevo-rol"></a>
## Guía de "Nuevo rol"

`nuevo-rol`, 8 pasos: introducción, nombre (con el código estimado), descripción, permisos por
módulo, casilla "marcar todo" del primer módulo (abierto por defecto), contador de permisos,
"Crear rol" y "Ver guía" del menú. Se abre sola cuando el catálogo de permisos termina de cargar.

- Solo en el alta (`/gestion-de-roles/nuevo`). La edición (`/gestion-de-roles/:code`) usa el mismo
  componente pero no registra guía; se decide con `ActivatedRoute.snapshot` porque el input `code`
  aún no tiene valor en el constructor.

Código: `src/app/features/user-management/roles-permissions/role-create/role-create.tour.ts`.

<a id="guia-de-nuevo-usuario"></a>
## Guía de "Nuevo usuario" (modal)

`nuevo-usuario`, 9 pasos (roles, subsidiarias, ubicaciones si no están bloqueadas y supervisor se
despliegan, con el globo arriba): introducción, datos de la persona (el correo es su usuario), roles,
subsidiarias, ubicaciones (dependen de las subsidiarias), supervisor, estado inicial (inactiva no
puede iniciar sesión), "Crear usuario" (abre la ficha; la contraseña temporal está en
"Organización" y la entrega el administrador) y el botón "Ver guía" del propio modal. Se abre sola
la primera vez que se abre el modal, cuando cargan los roles.

Código: `src/app/features/user-management/user-create-modal/user-create-modal.tour.ts`.

<a id="guia-de-usuarios"></a>
## Guía de "Administración de usuarios"

`usuarios`, 9 pasos: introducción; "Nuevo usuario"; "Historial"; búsqueda y filtros (despliega rol y
estado); y en la primera fila, la persona (clic abre su ficha), el estado (despliega su menú; pide
confirmación), los roles (despliega el selector si se pueden cambiar; se guardan al momento) y las
acciones; al final, "Ver guía" del menú. El globo de filtros va abajo a la derecha (`align: 'end'`) porque los desplegables abren
hacia abajo a la izquierda; el menú de estado de la fila se abre con el `model` `open` de
`app-status-chip`. Se abre sola cuando cargan los roles y hay al menos un usuario.

Código: `src/app/features/user-management/user-list/user-list.tour.ts`.
