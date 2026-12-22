# Sistema de diseño — Conciliation

> Fuente de verdad: **no es una recomendación de la skill `ui-ux-pro-max`**, es el
> código real ya construido y verificado en el dashboard de conciliación bancaria
> (`src/app/features/reconciliation-dashboard/`). Este documento existe para que
> los próximos módulos (y cualquier sesión futura) reutilicen exactamente estas
> decisiones en vez de reinventarlas o improvisar otras distintas.
>
> Origen del punto de partida (v1, antes de las iteraciones de esta sesión):
> paleta **Banking/Traditional Finance** + tipografía **Dashboard Data** (Fira
> Sans/Fira Code) + patrón **Data-Dense Dashboard**, de la skill `ui-ux-pro-max`.
> Todo lo que sigue documenta cómo terminó realmente después de las iteraciones.

## Stack

| | |
|---|---|
| Framework | Angular 22 (standalone components, signals, `@if`/`@for`) |
| Gestor de paquetes | pnpm |
| UI kit | ng-zorro-antd v22 (MIT, sin license key) |
| Animaciones | API nativa de Angular (`animate.enter`/`animate.leave`) — **no** `@angular/animations` (deprecado en v22) |
| Locale | Según el país (`environment.country`, ver "Patrón: país de trabajo"): `es-MX` o `es-CO` (`LOCALE_ID`); ng-zorro en `es_ES` (no tiene `es_MX` ni `es_CO`) |
| Ruteo | `provideRouter(routes, withComponentInputBinding())` — un param de ruta (p. ej. `:tenderMedia`/`:orderId`) se recibe como `input<string>()` en el componente, sin `ActivatedRoute`/`paramMap` manual (ver `difference-management.ts`). Un param ausente llega como `undefined` al input — el componente decide qué hacer (validar, redirigir, default). |

## Estructura de carpetas (por feature)

```
src/app/
├── core/              # singletons, se instancian una sola vez — NUNCA depende de features/
│   ├── auth/            # sesión (AuthService), AccessControlService, AccessCatalogService, auth-errors, guards
│   ├── layout/shell/    # Grid de <app-menu> + <app-header> + <router-outlet>
│   ├── layout/menu/     # nav lateral colapsable (iconos + etiquetas)
│   ├── layout/header/   # toggle de tema, selector de paleta, card de usuario logeado
│   └── services/        # ThemeService, PaletteService, MenuService, color-utils
├── shared/            # reutilizable entre features — NUNCA depende de features/
│   ├── components/      # match-status-tag, sale-status-tag, sparkline, radial-progress
│   ├── models/           # tipos de dominio compartidos (TransactionMatch, Sale, RoleId/PermissionKey, etc.)
│   ├── mock-data/        # datasets mock usados por 2+ features (ver abajo)
│   ├── utils/            # funciones puras usadas por 2+ features (cross-match.util.ts)
│   └── styles/           # partials SCSS (@use) — ver "Patrón de layout" abajo
└── features/
    └── <feature>/
        ├── data/           # <Feature>Service (signals) + mock/utils propios del feature
        └── <feature>.{ts,html,scss}
```

Regla dura: `shared` no importa de `features`. Si un modelo/componente/mock/util
empieza siendo específico de un feature pero un SEGUNDO feature lo necesita,
sube a `shared/` (mismo criterio en todo el proyecto — modelos, componentes,
mocks, utils puros o partials SCSS: así se hizo con `_summary-strip.scss`/
`_back-link.scss`/`_status-dot.scss`, y con `cross-match.util.ts` +
`sales-settlements.mock-data.ts` + `tender-media-status.mock-data.ts` al
aparecer segundos consumidores de lo que antes vivía en el `data/` de un solo
feature — hoy esos dos últimos los consumen `reconciliation-dashboard` y
`difference-management` juntos, ver "Patrón: cruce transacción a transacción"
más abajo).

Una función de derivación pura y testeable (sin estado, sin DI) que un
`<Feature>Service` consume va en su propio archivo — junto al service si es
específica de ESE feature (`data/<algo>.util.ts`), o en `shared/utils/` si un
segundo feature la necesita (así terminó `cross-match.util.ts`). Nunca inline
en el service ni en el componente.

**Actualización (ADR-0001, 2026-10-15):** la sesión y el control de acceso se
movieron de `features/auth/data/` a `core/auth/` (`auth.service.ts`,
`access-control.service.ts`, `access-catalog.service.ts`, `auth-errors.ts`,
`*.guard.ts`); `features/auth/` conserva solo las pantallas de login y cambio de
contraseña. `AuthService` ya no es cliente de `/users`, `/roles` ni
`/audit-log`: esos viven en `UsersApiService`/`AuditLogService`
(`user-management/data`) y `RolesApiService` (`user-management/data`).
Las pantallas de Perfil y Roles y permisos se integraron al feature
`user-management` (`profile/`, `roles-permissions/`) porque dependen de su
estado; las rutas no cambian.
`AuthUser.appUserId` desapareció: el `AppUser` de la sesión lo resuelve
`UserManagementService.currentAppUser` por email, y el header muestra solo datos
de `AuthUser`. Las menciones a `features/auth/data/*`, `appUserId` y
`AccessControlService.currentAppUser` en secciones posteriores son históricas.
Detalle en `docs/architecture/decisions/0001-organizacion-por-feature-y-limites.md`.

## Tokens de color

Definidos como CSS custom properties en `src/styles.scss`, bajo `:root` (claro)
y `html.dark` (oscuro). **Nunca hardcodear un hex en un componente** — siempre
`var(--color-*)`.

| Token | Claro | Oscuro | Uso |
|---|---|---|---|
| `--color-primary` | `#0f172a` | `#eab308` | Marca — bordes hover, focus, dona por defecto |
| `--color-on-primary` | `#ffffff` | `#0f172a` | Texto sobre `--color-primary` |
| `--color-secondary` | `#1e3a8a` | `#93c5fd` | Énfasis secundario |
| `--color-accent` | `#a16207` | `#eab308` | CTA |
| `--color-background` | `#eef1f6` | `#020617` | Fondo de página (`body`, `.shell`) |
| `--color-foreground` | `#020617` | `#f8fafc` | Texto principal |
| `--color-card` | `#ffffff` | `#141a2e` | Fondo de tarjetas/tabla |
| `--color-card-foreground` | `#020617` | `#f8fafc` | Texto sobre card |
| `--color-muted` | `#e4e8ef` | `#1c2338` | Fondos tenues (hover de fila, header de tabla) |
| `--color-muted-foreground` | `#475569` | `#94a3b8` | Texto secundario/etiquetas |
| `--color-border` | `#dde2ea` | `#33395a` | Bordes |
| `--color-ring` | `#0f172a` | `#f8fafc` | Focus ring |
| `--color-chart-donut` | `#2563eb` | `#eab308` | Acento de gráficas (dona KPI) |
| `--card-shadow` | ver `styles.scss` | ver `styles.scss` | Sombra de `.ant-card` (ver "Patrón: card base" abajo) |

### Colores semánticos — **fijos, no cambian con la paleta**

| Token | Claro | Oscuro | Significado |
|---|---|---|---|
| `--color-success` | `#16a34a` | `#22c55e` | Conciliado / al día |
| `--color-warning` | `#d97706` | `#f59e0b` | Pendiente |
| `--color-destructive` | `#dc2626` | `#ef4444` | Discrepancia / atrasado |

**Regla dura:** estos tres nunca se tocan por el selector de paleta ni por
ninguna personalización de marca. Su significado está atado al ESTADO de un
movimiento, no al gusto visual — mezclarlos rompe la semántica (ver
`PaletteService`, que los excluye explícitamente de `TOKEN_NAMES`).

### Colores de tag — **mismo criterio, fijos, distintos de los de arriba**

| Token | Claro | Oscuro | Significado |
|---|---|---|---|
| `--color-tag-success-bg` / `-fg` / `-border` | `#f6ffed` / `#52c41a` / `#b7eb8f` | `#162312` / `#49aa19` / `#274916` | Cruzado / exitoso |
| `--color-tag-error-bg` / `-fg` / `-border` | `#fff2f0` / `#ff4d4f` / `#ffccc7` | `#2a1215` / `#ff7875` / `#58181c` | Discrepancia / error |
| `--color-tag-warning-bg` / `-fg` / `-border` | `#fffbe6` / `#faad14` / `#ffe58f` | `#2b2111` / `#d89614` / `#594214` | Pendiente / advertencia |

Misma semántica que `--color-success`/`-warning`/`-destructive`, pero para el
look "tag" (fondo tenue + texto/borde de color) en vez de relleno sólido —
úsalos cuando el componente es una `nz-tag` o algo con su mismo lenguaje
visual (p. ej. `StatusChip`); usa los de arriba cuando es relleno sólido
(botones, `status-dot`). Los valores claros son un calco 1:1 de lo que
`ng-zorro-antd` trae hardcodeado dentro de `.ant-tag-success/-error/-warning`
(ver `tag/style/index.css` del paquete) — nunca respetaban modo oscuro porque
nadie los puenteaba; los oscuros son el esquema dark que usa Ant Design v5
para sus tags de estado, adaptados a mano (este proyecto no corre el theme
algorithm de Ant). El puente vive en `styles.scss` junto a los demás
(`.ant-tag-success`/`-error`/`-warning { background/color/border-color: var(--color-tag-*) !important; }`)
y retiña de un jalón **todo** `nz-tag` que use `[nzColor]="'success'|'error'|'warning'"`
en la app (`MatchStatusTag`, `SaleStatusTag`, los `nz-tag` sueltos de
"Seguridad y acceso" en `user-detail`) sin tocar esos componentes — mismo
patrón que el resto del puente ng-zorro↔tokens. Fijos, no siguen la paleta.

### Selector de paleta (personalización en runtime)

`core/services/palette.service.ts` + `core/services/color-utils.ts`.

- 6 acentos base: Azul `#2563eb`, Índigo `#4f46e5`, Violeta `#7c3aed`, Rosa
  `#db2777`, Cian `#0891b2`, Dorado `#eab308` — deliberadamente distintos de
  verde/ámbar/rojo semánticos.
- Al elegir uno, se deriva una paleta COMPLETA (15 tokens, ver `TOKEN_NAMES` en `palette.service.ts`: primary, secondary,
  accent, background, foreground, card, muted, border, ring, chart-donut +
  sus "on-*") a partir del **matiz (hue)** de ese color, con fórmulas HSL
  distintas para claro/oscuro — no son 6×2 paletas hardcodeadas.
- Se recalcula solo con el modo (claro/oscuro), independiente de él una vez
  elegido (si activas "Rosa", sigue siendo rosa aunque cambies de tema).
- **Azul por defecto** y siempre hay uno elegido: aplica desde el login (sin
  nada guardado, Azul) y un click sobre el color activo no lo quita. Persiste
  en `localStorage` (`conciliation-palette`).
- UI: botón de paleta junto al toggle de tema en el header (`nz-popover` con
  grid de 6 swatches circulares).

### Puente ng-zorro-antd ↔ tokens (`styles.scss`, sección final)

ng-zorro trae colores fijos de Ant Design (`.ant-card{background:#fff}`) que
**no leen nuestras variables**. Hay un bloque de overrides con `!important`
que conecta `nz-card`, `nz-table`, encabezado de tabla, `nz-select`,
`nz-picker`, `nz-drawer`, `nz-dropdown-menu`, `nz-tabs` y `nz-modal`
(confirm/`nzOnOk` incluido) a `--color-*`. **Cualquier componente nuevo de
ng-zorro que uses por primera vez, revisa si necesita su propia entrada
aquí** (patrón: buscar el selector real en
`node_modules/ng-zorro-antd/ng-zorro-antd.min.css`, confirmar que trae un
color hardcodeado, y puentearlo).

El criterio real para bridgear no es "es la primera vez que lo uso" sino "su
fondo/texto fijo queda ilegible o descuadrado en modo oscuro" — `nz-switch`,
`nz-checkbox` y `nz-avatar` (primer uso de los tres en "Administración de
usuarios", ver más abajo) se dejaron SIN bridge a propósito: su gris/azul de
Ant por defecto no rompe la lectura en ningún modo, mismo criterio ya
aceptado para botones primarios y `nz-radio-group` (azul de Ant sin
bridgear desde `sales-dashboard`, nunca corregido a navy/dorado). El color
del avatar de iniciales tampoco se resolvió bridgeando `.ant-avatar` —
`user-list`/`user-detail` y el card de usuario del `Header` le pasan
`[ngStyle]` con `--color-primary`/`--color-secondary`/`--color-accent` por
instancia (rotación por hash de un id estable, ver
`shared/utils/avatar-color.util.ts` — promovido ahí desde
`features/user-management/data/` al aparecer el Header como segundo
consumidor), que ya son tokens — un bridge global de `.ant-avatar` habría
sido redundante.

Pendiente conocido: el borde de `nz-range-picker` no toma `--color-border`
pese a varios overrides reforzados — cosmético, no bloqueante, sin causa raíz
confirmada aún (posible tooling del entorno de verificación, no descartado
del todo). Investigar con captura de pantalla real antes de insistir más con CSS.

### Patrón: card base (aplica a TODA `nz-card`, actual y futura)

`.ant-card { border: 1px solid var(--color-border); border-radius: 8px;
box-shadow: var(--card-shadow); background: var(--color-card); }` vive en el
bloque de puente de `styles.scss` — **no** en el `.scss` de cada feature. Un
módulo nuevo que use `<nz-card>` hereda esto automáticamente sin tocar nada;
no repitas estas propiedades en un componente a menos que necesites
DESVIARTE (como `.table-card`, ver "Patrón: card de tabla" más abajo — hoy la
única desviación de radius que sigue en pie: 12px en vez de 8px, todo lo
demás se hereda igual). Verificar que esto siga cumpliéndose es tan simple
como: ¿la card nueva se ve con borde + esquinas redondeadas + sombra sin que
su propio `.scss` declare nada de eso? Si no, algo con más especificidad la
está pisando (mismo gotcha de siempre, ver "Gotcha de CSS" en
`sales-dashboard`).

**Gotcha histórico con `.table-card`** (la lección sigue vigente aunque la
regla concreta que la disparó ya no exista): en una versión anterior,
`.table-card` fijaba `border-radius: 0` (las tablas de la app eran
deliberadamente planas, sin borde ni sombra — ver más abajo por qué se
abandonó ese criterio) y dejó de funcionar al agregar el bloque de card base
de arriba — las tablas aparecieron con esquinas redondeadas Y una sombra que
no debían tener. La causa NO fue especificidad (`.table-card` con su
atributo `[_ngcontent-*]` de encapsulación YA es más específico que
`.ant-card` sola) sino **`!important`**: el bloque de card base usa
`!important`, y una declaración con `!important` le gana a CUALQUIER
declaración sin `!important` sin importar cuánto más específico sea su
selector — la especificidad solo desempata entre reglas de la MISMA
importancia. **Regla general**: cualquier excepción puntual a `.ant-card`
(o a cualquier bridge con `!important` en `styles.scss`) necesita su propio
`!important` para poder ganar — confirmar visualmente después de escribirla,
nunca asumir que "más específico" alcanza cuando el otro lado ya usa
`!important`. Por eso `.table-card` sigue usando `border-radius: 12px
!important` hoy, aunque ya no anule border/box-shadow (ver "Patrón: card de
tabla").

### Patrón: card centrada (formulario de una sola columna)

`.card-centered` (`max-width: 560px; margin: 0 auto;` sobre el `<nz-card>`) servía para una pantalla
de UN SOLO formulario sin nada al lado. Ya no tiene consumidores: el alta de usuario pasó a un modal
("Patrón: modal de alta de usuario") y la clase se retiró de `user-detail.scss`.
Si reaparece una pantalla así, no debe estirarse de borde a borde como `.tab-card` o una tabla, y su
botón de guardar va centrado al final del formulario.

### Patrón: modal de alta de usuario (`UserCreateModal`)

Mismo esqueleto que el modal "Nueva conciliación" (ver "Patrón: conciliaciones…"): `nz-modal` sin footer,
`nzWidth="960px"`. **Arriba**, una `nz-card` horizontal (`.new-user__hero`, borde sólido
`2px var(--color-primary)` con `!important`) con el icono de usuario+ sobre `.bank-badge`, el título
"Alta de usuario" y su leyenda. **Debajo**, el formulario en grid de 3 columnas (`.new-user__form`; 2 bajo
720px y 1 bajo 480px con `@container new-user`, no con media queries): etiqueta con icono arriba (`*` en los
obligatorios), control debajo y error en línea con `--color-destructive` (`aria-invalid`, `aria-describedby`,
`aria-live`); al enviar con errores el foco va al primer campo inválido. Al pie, la nota y el botón primario
"Crear usuario". `UserList` lo aloja y lo abre con
`[(open)]="createModalOpen"`; al crear, el modal navega al detalle del usuario nuevo (ahí aparece la contraseña
temporal) y al cerrarse reinicia el formulario. Un solo `FormGroup` (`form`), con `toSignal` para lo que lee la
plantilla (app zoneless).

### Patrón: card de indicador con semáforo (`.status-card`)

`shared/styles/_status-card.scss` — KPI sobre una `nz-card` rectangular con las 3 variantes de
color de los tags (`.status-card-success|warning|error`, tokens `--color-tag-*`; el fondo y el borde
llevan `!important` porque el puente de `.ant-card` también lo usa). Interior: `.status-card__body`
(icono + columna de dos filas: `__label` y `__value`, con `__percentage` junto al valor). Primer
consumidor: el resultado de `reconciliation-process`.

### Patrón: leyenda de resultado "icono + texto" (`.status-legend`)

`shared/styles/_status-legend.scss` — pieza para el RESULTADO de una revisión (p. ej. "Archivo
válido"), distinta del `nz-tag` de estado de una fila: `.status-legend` (pastilla inline-flex,
icono SVG + texto, 12px/600, gap 6px) + una variante `.status-legend-success|warning|error` que usa
los mismos tokens `--color-tag-*` que `.ant-tag-success|warning|error`. Se compone con la clase
estática más el `[class]` de la variante. Primer consumidor: `reconciliation-process`.

### Patrón: botones — radius uniforme + color atado a la paleta

Bloque de puente en `styles.scss` (después del de `.ant-card`). Dos
problemas que resolvió a la vez:

1. **`border-radius` de Ant (2px) → 8px en todos**, mismo valor que las
   cards — `.ant-btn { border-radius: 8px !important; ... }`.
2. **Los botones no reaccionaban al selector de paleta**: `.ant-btn-primary`
   traía su azul de Ant (`#1890ff`) fijo en el CSS precompilado,
   completamente ajeno a `--color-primary`. Se puentea
   `background`/`border-color` a `var(--color-primary)` (y `color` a
   `var(--color-on-primary)`) — como `PaletteService` ya escribe esa
   variable en `<html>` en runtime, el botón cambia solo, sin tocar
   `PaletteService`. Hover/focus/active usan `filter: brightness(1.1/0.9)`
   en vez de un segundo tono fijo (no hay un token "--color-primary-hover" y
   crear uno solo para esto habría sido de más) — funciona con cualquier
   matiz sin necesitar más tokens.
3. **"Semáforo" preservado a propósito**: `nzDanger` (`.ant-btn-dangerous`)
   se puentea a `var(--color-destructive)` — **fijo, no sigue la paleta** —
   mismo criterio que los 3 colores semánticos de la sección de tokens
   ("fijos, no cambian con la paleta"): un botón de eliminar debe seguir
   leyéndose como destructivo sin importar qué acento haya elegido el
   usuario. `.ant-btn-text`/`.ant-btn-link` también se puentearon (color de
   Ant fijo en negro/azul, invisible o desentonado en oscuro) — mismo
   criterio de siempre: revisar el CSS compilado antes de asumir que un
   componente "ya está temeado".
4. **Orden de las reglas = orden de especificidad de Ant** (base → primary →
   dangerous → dangerous+primary → link → dangerous+link → text →
   disabled): todas usan `!important` con la MISMA especificidad (una sola
   clase), así que el orden de declaración decide cuál gana — igual que en
   el CSS fuente de ng-zorro. Cualquier override LOCAL de color sobre un
   `nz-button` (como `.row-menu-trigger` en `user-list`) necesita su propio
   `!important` para poder ganarle a este bloque — mismo gotcha que
   `.table-card` de arriba.

5. **REGLA GENERAL — botón "icono + label"**: todo `nz-button` de la app
   lleva su icono (SVG en línea, el proyecto no registra iconos de ng-zorro)
   ANTES del texto, y se alinea con `display: inline-flex; align-items:
   center; gap: 6px;` (+ `justify-content: center`, para que un botón solo
   icono — `.row-actions` — siga centrado). Vive UNA vez en el bloque de
   botones de `styles.scss`, sobre `.ant-btn`: un botón nuevo la hereda sin
   declarar nada en su `.scss` — **no** repetir esas 3 propiedades por
   pantalla ni crear clases tipo `.x__add-btn` solo para eso. Antes era el
   partial opt-in `shared/styles/_buttons.scss` (cada pantalla tenía que
   agregarse a su lista de selectores; `reconciliation-dashboard`/`user-list`
   además la repetían en clases propias) — se eliminó al volverse global.
   Un botón nuevo SIN icono es una desviación: si no hay un SVG establecido
   para reusar, se dibuja uno (mismo trazo `stroke-width="2"`, 16×16).

   ```html
   <button nz-button nzType="primary" type="button" (click)="onCreate()">
     <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
       <path stroke-linecap="round" d="M12 5v14M5 12h14" />
     </svg>
     Crear rol
   </button>
   ```

Pendiente/deuda deliberada: `nz-radio-group`/`nz-switch` siguen sin
bridgear (azul de Ant fijo) — "los botones" de este pase se entendió como
`nz-button`/`.ant-btn`, no como cualquier control interactivo de ng-zorro.
Si un módulo futuro necesita que un radio-toggle o un switch también se
ajuste a la paleta, es el mismo patrón: revisar el CSS compilado, puentear
`background`/`border-color` al token correspondiente.

`--color-background` y `--color-card` se separaron a propósito (antes casi
idénticos — `#f8fafc`/`#ffffff` en claro, una diferencia de 1-2 puntos de
luminosidad en las paletas derivadas por `PaletteService`) para que la card
se lea como una superficie ELEVADA sobre la página, no como el mismo plano:
en claro el fondo baja de tono (más gris) y la card se queda cerca del
blanco puro; en oscuro es al revés, la card sube de tono (más clara) sobre
un fondo casi negro. `PaletteService.buildPalette()` seedea `--color-muted`/
`--color-border` en cadena a partir de esos dos para que seguir siendo
distinguibles entre sí — si ajustas alguno de los 4, revisa los otros tres
en la misma función antes de dar por bueno un solo hex.

## Tipografía

```scss
--font-heading: 'Fira Sans', sans-serif;
--font-body: 'Fira Sans', sans-serif;
--font-mono: 'Fira Code', monospace;   // cifras/tablas — tabular-nums
```

Google Fonts cargadas en `index.html` (`preconnect` + `<link>`), no `@import`
en CSS. Clase `.font-mono` (o `.nz-table-numeric-cell`) para cualquier celda
numérica — activa `font-variant-numeric: tabular-nums` para alinear dígitos.

## Densidad y layout

```scss
--grid-gap: 16px;      // gap por defecto entre cards/secciones
--card-padding: 16px;  // referencia, no todos los cards lo usan igual
--header-height: 56px;
```

- KPI: **máximo 3 indicadores arriba**, la fila entera topada a
  `max-height: 22vh` (regla dura — nunca más de ~1/3 de la ventana).
- Padding interno de KPI card: `8px` uniforme (no `10px 12px`) cuando el
  card tiene un elemento decorativo (dona) que debe quedar a una distancia
  exacta y conocida del borde.
- Tablas: SIEMPRE dentro de `.table-card` (12px de radius, con o sin
  `.toolbar` de filtros dentro — ver "Patrón: card de tabla"). Ya no aplica
  la regla vieja de "bordes rectos, sin sombra" — eso se abandonó a favor del
  look de card completo. Columnas de texto libre (descripción, categoría,
  referencia, orden) llevan la clase genérica `.col-truncate`
  (`shared/styles/_data-table.scss`) con el ancho vía variable CSS inline —
  `<th class="col-truncate" style="--col-max-width: 220px">` — más
  `[attr.title]` en el `<td>` con el texto completo. Nunca una clase
  `.col-<nombre-de-columna>` por columna (así empezó y se refactorizó a esto).

## Componentes reutilizables (`shared/components`)

| Componente | Selector | Para qué |
|---|---|---|
| `MatchStatusTag` | `<app-match-status-tag [status]="...">` | Traduce `MatchStatus` (cruce venta/liquidación) a `nz-tag` con color+label. Patrón: cualquier enum de estado nuevo debería tener su propio "X-tag" así, no un `[ngSwitch]` inline repetido — así nació también `SaleStatusTag` para `SaleStatus` en `sales-dashboard`. |
| `Sparkline` | `<app-sparkline [values]="number[]" [color]="...">` | Gráfica de área estilizada (línea delgada + degradado bajo la curva), SVG puro, sin librería de charting. |
| `RadialProgress` | `<app-radial-progress [percent]="..." [color]="...">` | Anillo de progreso, llena el 100% de su contenedor (el tamaño lo decide el padre vía CSS). `preserveAspectRatio="meet"` — nunca se distorsiona aunque su caja no sea cuadrada. |

## Patrón de layout: card de KPI (con o sin gráfica)

Las clases `.kpi-grid`/`.kpi-card`/`.kpi-card__*` viven en
**`shared/styles/_kpi-card.scss`** (partial SCSS, no un componente Angular).
Cualquier feature con una fila de KPIs le hace `@use '../../shared/styles/kpi-card';`
al inicio de su `.scss` — **no copiar/pegar estas clases**, es exactamente el
problema que este documento existe para evitar. Mismo patrón para
`shared/styles/_toolbar.scss` (`.toolbar`/`.toolbar__filter`) y
`shared/styles/_data-table.scss` (`.table-card`, `.clickable-row`,
`.col-truncate`, `.text-right/success/destructive/muted`).

Estructura repetible para cualquier KPI (usada en `reconciliation-dashboard.html`):

```html
<nz-card class="kpi-card" [nzBodyStyle]="{ padding: '8px', height: '100%', display: 'flex', flexDirection: 'column' }">
  <span class="kpi-card__title">Título</span>
  <div class="kpi-card__body kpi-card__body--donut"> <!-- o --stacked o --stat -->
    <div class="kpi-card__stat"> <!-- valor + delta --> </div>
    <div class="kpi-card__donut"> <!-- o kpi-card__sparkline; --stat no lleva esto --> </div>
  </div>
</nz-card>
```

Tres variantes de `.kpi-card__body`:

- `--donut` (dona a un costado): la dona se **centra** en el espacio libre
  tras el texto vía `margin: 0 auto` en `.kpi-card__donut` (sin `gap` en el
  contenedor — un `gap` fijo rompe la simetría del centrado).
- `--stacked` (gráfica abajo): info arriba, `app-sparkline` abajo ocupando el
  resto del alto (`flex: 1 1 auto`).
- `--stat` (solo número, sin visual): centra `.kpi-card__stat` verticalmente
  en el card. Úsalo cuando el KPI no tiene (o no necesita) una gráfica de
  apoyo — no fuerces un donut/sparkline decorativo solo por consistencia
  visual. Primer consumidor: los 3 KPI de `user-list` (Usuarios totales /
  Cuentas activas / Cuentas inactivas) — ninguno tiene gráfica de apoyo, solo
  una cifra. (El patrón de "resumen global" de abajo sigue siendo un caso
  distinto: una sola card con varias métricas, no varias cards
  independientes.)

Deltas ("+5 pts vs. ayer", o simplemente una segunda línea con `.text-muted`):
triángulo SVG inline (no icon font, no emoji) + color success/destructive
según signo cuando el delta es una comparación; texto plano `.text-muted`
cuando es solo contexto (p. ej. "3 de 6 transacciones").

## Patrón de layout: resumen global (tira de métricas en una sola card)

Distinto del patrón de KPI cards de arriba — aquí NO son indicadores
independientes, es **una sola card** con varios campos/sumas relacionados en
fila. Usado en `difference-management.html` para la identidad de una orden
puntual: Orden / Medio de pago / Fecha / Estado / Monto vendido / Monto
liquidado / Diferencia. Vive en **`shared/styles/_summary-strip.scss`**
(promovido en su momento desde `tender-detail`, que también lo usó para un
resumen del día — ese feature se retiró por completo, ver "Patrón: cruce
transacción a transacción" más abajo; el partial se quedó porque
`difference-management` lo sigue necesitando).

```html
<nz-card class="summary-card" [nzBodyStyle]="{ padding: '14px 16px' }">
  <div class="summary-strip">
    <div class="summary-strip__item">
      <span class="summary-strip__label">Etiqueta</span>
      <span class="summary-strip__value">{{ valor | currency: 'MXN' : 'symbol-narrow' : '1.0-0' }}</span>
    </div>
    <!-- más .summary-strip__item, separados por borde izquierdo excepto el primero -->
  </div>
</nz-card>
```

Reglas: `grid-template-columns: repeat(N, 1fr)`, `N` configurable con la
variable CSS `--summary-strip-cols` en el `nz-card` contenedor (default `5`;
`difference-management` usa `4` para sus 7 campos) — colapsa a 2 columnas en
`max-width: 900px` sin importar `N`.
Separador `border-left` entre items (no gap solo). El valor NUNCA lleva color
por defecto — solo se colorea (`.text-warning`, `.text-destructive`) cuando
el número representa algo que requiere atención, igual que en las tablas. Un
campo que no es numérico (p. ej. un `*StatusTag`) no usa la clase
`.summary-strip__value` — se coloca el componente directo dentro de
`.summary-strip__item`, sin forzar la tipografía mono/bold pensada para cifras.

## Convención: "hoy" sin backend

No hay reloj real que usar — el `new Date()` del navegador correría
desalineado de los datos mock (fijos en agosto de 2026) y "hoy" mostraría
siempre una tabla vacía. Cada feature que necesite "hoy" define su propia
constante `APP_TODAY_ISO` en su `data/*.service.ts` (ver
`sales-dashboard.service.ts`) — **no** una global compartida todavía (hoy es
1 solo uso; `tender-detail` tenía la suya propia, se fue con el feature al
retirarse, ver nota histórica abajo). Si aparece un segundo consumidor, ese
es el momento de subirla a `shared`.

## Patrón de layout: Header (extraído de Shell) y card de usuario logeado

`core/layout/header/` (`Header`, selector `app-header`) — extraído de
`Shell` para aislar navegación + acciones + identidad del usuario logeado en
su propio componente; `Shell` solo orquesta `<app-header>` +
`<router-outlet>` (`shell.html`/`.ts`).

- El Header **no lleva fondo ni línea divisora** — flota sobre
  `--color-background`, a diferencia de cualquier otra "card" del sistema.
  `.shell__header` (wrapper `nz-header`) solo neutraliza el fondo navy y el
  alto/line-height por defecto de `.ant-layout-header`; el layout real
  (flex, gap, padding) vive en `.app-header` dentro de `header.scss`.
- Card de usuario logeado (`.user-card`, extremo derecho del Header,
  después de los `.icon-button`): rectángulo con el **ancho al doble del
  alto** (`96px × 48px`), `border-radius: 8px`, fondo `--color-card`
  (blanco en modo claro — el único elemento con fondo propio dentro del
  Header). Contenido: `nz-avatar` de iniciales (mismo patrón de
  `avatarTokensFor`/`initialsFor` que `user-list`, ver abajo) + una columna
  con el nombre en negritas arriba y el rol debajo, ambos con
  `text-overflow: ellipsis` + `[attr.title]` con el nombre completo y el rol
  (el card es angosto a propósito, no se agranda por texto largo).
- **"Primer nombre + primer apellido"**, no el nombre completo: se deriva
  con un `computed()` en `Header` que toma los dos primeros tokens de
  `AuthUser.fullName` (`"Ana Martínez López"` → `"Ana Martínez"`) — función
  trivial de un solo consumidor, vive inline en el componente, no en su
  propio archivo (no amerita `shared/utils/` todavía).
- `AuthUser`/`MockUser` (`features/auth/data/`) tienen `fullName` y `role`
  además de `displayName` — `displayName` es histórico y sigue usándose tal
  cual como `actorName` en la auditoría de `user-management`
  (`UserManagementService`); no se reutilizó para el card del Header porque
  no es un nombre real de persona en los datos mock, es un texto tipo-rol.
  Mantenerlos separados evita forzar un campo a cumplir dos propósitos
  distintos.

### Acciones del Header: búsqueda de pantallas y notificaciones

`app-header__actions` (de izquierda a derecha): buscador → notificaciones →
cerrar sesión → card de usuario. **Ya no hay toggle de tema ni selector de
paleta en el Header** (se quitaron a pedido explícito). `ThemeService` sigue
viva porque `login.ts` todavía la usa fuera de `Shell`. Si al leer esto
`PaletteService`/`ThemeService` ya tienen otro punto de entrada de UI (p.
ej. en `Menu`), es porque se movieron ahí después de este cambio — no es
parte de lo que documenta esta sección, revisar el commit que lo haya
introducido.

- **Búsqueda** (`core/layout/header/header-search.util.ts` +
  signals en `Header`): el botón de lupa (`.icon-button`) y el input de
  búsqueda **nunca conviven** — un `@if`/`@else` sobre `searchOpen()` los
  intercambia dentro del mismo `.app-header__search`, así el dropdown de
  resultados se posiciona relativo a ese contenedor sin importar cuál de
  los dos está montado. El input (`.search-box__input`) es un pill
  (`border-radius: 9999px`) con el icono de lupa **dentro**, a la
  izquierda, vía `position: absolute` — mismo criterio de "esquinas
  totalmente redondeadas" que ya usan `.icon-button`/`.palette-swatch`.
  - `SEARCHABLE_PAGES`: registro estático de rutas SIN params (Dashboard,
    Conciliación, Usuarios, Auditoría de usuarios) — las
    rutas con `:param` (`difference-management`, `usuarios/:userId`) se
    excluyen a propósito, no tienen un destino único que buscar. `searchPages()`
    es la función pura de filtrado (label + keywords, substring
    case-insensitive) — sin resultados con query vacío, el dropdown solo
    aparece mientras se escribe.
  - **"pantallas que el usuario pueda tener acceso"**: hoy `AuthUser` no
    tiene permisos granulares (ver bullet de `fullName`/`role` arriba), así
    que el registro es el mismo para cualquier logeado — el comentario en
    `header-search.util.ts` deja explícito que el filtrado por permisos
    llega ahí el día que `AuthUser` los tenga, no inventar un sistema de
    permisos paralelo solo para el buscador.
  - **Foco automático**: `viewChild('searchInput')` + un `effect()` en el
    constructor que llama `.focus()` cuando `searchOpen()` pasa a `true` —
    no se puede enfocar en el mismo tick de `openSearch()` porque el
    `@else` todavía no renderizó el `<input>`.
  - **Cerrar sin perder el click de un resultado**: cada
    `.search-box__result` lleva `(mousedown)="$event.preventDefault()"` —
    evita que el input pierda el foco (y dispare `(blur)="closeSearch()"`)
    antes de que el `(click)` de navegación llegue a correr. Patrón estándar
    de combobox, sin necesidad de `setTimeout`. `Escape` cierra explícito
    (`closeSearch()`), `Enter` navega al primer resultado si hay alguno.
- **Notificaciones**: mismo patrón de `nz-popover` que ya usaba el selector
  de paleta (trigger `click`, `nzPopoverPlacement="bottomRight"`) — hoy solo
  muestra "No tienes notificaciones nuevas." porque no existe todavía un
  sistema de notificaciones real en la app; el botón queda listo para
  conectarse a uno sin cambiar el patrón de interacción.

## Patrón: navegación entre módulos (Menu lateral)

Los módulos de nivel superior se acceden desde `core/layout/menu/` (`Menu`,
selector `app-menu`) — tres links con icono: `Dashboard` (`/dashboard`,
`sales-dashboard`, resumen de venta — la pantalla de aterrizaje tras login),
`Conciliación` (`/conciliacion`, `reconciliation-dashboard` — vivió en
`/dashboard` hasta que ese path pasó a ser el resumen de venta) y `Usuarios`
(`/usuarios`). `routerLinkActive` con su default (`exact: false`) alcanza
para marcar "Conciliación" activo también en
`/conciliacion/:tenderMedia/diferencias/:orderId` (la ruta de
`difference-management`, que cuelga de `conciliacion` pero no tiene entrada
propia en el menú — se llega solo desde una fila accionable de la tabla).

**Si mueves qué vive en qué ruta** (como pasó con `/dashboard`: pasó de
`reconciliation-dashboard` a `sales-dashboard`), revisa TODOS los
`routerLink`/`navigateByUrl` que apuntan al path viejo antes de asumir que el
rename es seguro. `login.ts` apunta a `/dashboard` post-login, y eso sigue
siendo correcto porque el resumen de venta es la pantalla de aterrizaje
deseada, no un accidente.

### Historial: del nav de texto en el Header al Menu lateral

Hasta el tercer link (`/usuarios`, al agregar "Administración de usuarios")
la navegación vivió como texto plano en `.shell__nav`/`app-header__nav`
dentro del Header — este documento ya anticipaba ese punto como el
disparador para evaluar una barra lateral, pero en ese momento se decidió NO
migrar todavía (3 links de texto no apretaban el header en desktop, y
puentear `.ant-menu` a los tokens no se justificaba por un link más). La
migración ocurrió después, no por un cuarto módulo sino porque se pidió
explícitamente un menú lateral colapsable — y se resolvió con links propios
(`<a class="app-menu__link">`) en vez de `nz-menu`/`.ant-menu`: los mismos
efectos de hover/seleccionado que ya existían en `app-header__nav-link` se
reutilizaron tal cual, evitando el trabajo de puentear un componente de
Ant Design nuevo solo para terminar sobrescribiendo su tema por completo.

### Menu lateral: layout, expandido/contraído y tokens

`core/layout/menu/` (`Menu`, selector `app-menu`) + `core/services/menu.service.ts`
(`MenuService` — signal `expanded: boolean`, persistida en `localStorage`,
mismo patrón que `ThemeService`).

- **Layout**: `Shell` (`shell.html`/`.scss`) es un CSS Grid de 2 columnas ×
  2 filas (`grid-template-columns: auto 1fr`, `grid-template-rows:
  var(--header-height) 1fr`), alto fijo `100vh` (no `min-height`) con
  `overflow: hidden`. `.shell__menu` ocupa la columna izquierda y abarca
  **ambas filas** (`grid-row: 1 / 3`) — por eso mide el largo total de la
  pantalla y "se ve por arriba" del header, que solo ocupa la fila 1 de la
  columna derecha junto con `.shell__content` en la fila 2. El ancho de la
  columna del menú es `auto`: lo determina el propio ancho de `.app-menu`
  (64px contraído / 220px expandido), así que expandir/contraer empuja el
  contenido (push layout) en vez de superponerse — sin variables CSS
  compartidas entre `Menu` y `Shell` para el ancho.
- **Scroll**: al ser `.shell` de alto fijo, el scroll de una tabla larga
  queda contenido en `.shell__content` (`overflow-y: auto`), no en la
  página completa — así el menú (y el header) nunca se desplazan fuera de
  vista. Cambio de comportamiento respecto al layout anterior (que sí
  scrolleaba la página completa), necesario para que el menú mida siempre
  el alto real de la pantalla.
- **Despegado de los bordes**: `.app-menu` lleva `margin: 8px 0 8px 8px` y
  `height: calc(100% - 16px)` — **restar los 16px es obligatorio**, si el
  alto se deja en `100%` la caja excede el alto de `.shell` y el margen
  inferior queda recortado por su `overflow: hidden` en vez de verse como
  espacio real (bug real encontrado al implementar esto).
- **Colores compartidos con `.user-card`**: `.app-menu` usa exactamente los
  mismos dos tokens que la card de usuario del Header —
  `background: var(--color-on-primary)` y
  `border: 1px solid var(--color-border)` — para que ambas superficies
  "flotantes" del layout luzcan consistentes. `border-radius: 8px`, igual
  que el resto de cards flotantes del sistema.
- **Contraído/expandido**: `MenuService.expanded` controla la clase
  `.app-menu--expanded` (`width: 220px`; contraído son `64px`). Contraído
  solo se ven los iconos (`.app-menu__label` en `display: none`) — cada
  link lleva `nz-tooltip` (`nzTooltipPlacement="right"`) con el nombre de la
  pantalla, activo solo contraído (`[nzTooltipTitle]` en `null` expandido),
  más `aria-label` con el mismo nombre. Un botón `.app-menu__toggle` (chevron que
  cambia de dirección según el estado) alterna `MenuService.toggle()`.
- **Efectos de hover/seleccionado**: son los mismos que ya existían en
  `app-header__nav-link` antes de la migración (`background:
  var(--color-muted)` + `color: var(--color-foreground)`, en hover y en
  `.app-menu__link--active`) — no se inventó un estilo nuevo. Lo único
  agregado es que el **icono** (`.app-menu__icon`, `color: inherit` por
  defecto) pasa a `color: var(--color-primary)` específicamente cuando el
  link está activo, para que se note cuál pantalla está seleccionada
  incluso contraído (sin la etiqueta de texto visible).
- **Pantalla actual no solo por color**: cada link lleva
  `ariaCurrentWhenActive="page"` y, activo, una barra de 3px al borde inicial
  (`::before`, `--color-primary`); en `forced-colors: active` la barra pasa a
  `Highlight` porque el fondo se anula.
- **Accesibilidad de la estructura**: los links van en `<nav aria-label="Principal">`
  → `ul > li > a`. "Cerrar sesión" es una acción y vive fuera del `<nav>`. El botón
  `.app-menu__toggle` tiene nombre fijo ("Menú lateral") + `aria-expanded` +
  `aria-controls`, con `nz-tooltip` ("Expandir/Contraer menú"). Los SVG llevan
  `aria-hidden="true"`; el nombre accesible es el `aria-label` del link.
- **Movimiento**: la transición de `width` solo corre con
  `prefers-reduced-motion: no-preference`; las de color no se tocan.
- **Anillo de foco**: `.app-menu__items` lleva `padding: 4px 8px` y
  `overflow-y: auto` (no `hidden`): con `hidden` se recortaba el anillo
  (`outline` 2px + `outline-offset` 2px) del primer link.

### Historial: "Detalle por tender media" (retirado)

Existió durante dos iteraciones como módulo aislado (`/detalle`, con su
propio selector `tender-media-picker` y una pantalla `tender-detail` que
mostraba el cruce venta/liquidación **por medio de pago**, uno a la vez) con
entrada propia en el menú de `Shell`. Se retiró por completo al unificar esa
tabla con la de `reconciliation-dashboard` — mostrar el mismo cruce en dos
tablas separadas (una por tender media individual, otra consolidada con
todos) no aportaba nada, así que `reconciliation-dashboard` absorbió el
cruce completo de los 4 medios de pago a la vez (ver "Patrón: cruce
transacción a transacción" abajo) y `tender-detail`/`tender-media-picker` se
borraron junto con su ruta y su link de menú. `difference-management` (la
única pantalla que dependía de `tender-detail`) se reapuntó a colgar de
`/conciliacion/:tenderMedia/diferencias/:orderId` en vez de
`/detalle/:tenderMedia/diferencias/:orderId` — su lógica interna no cambió,
solo su padre de ruta y sus links "Volver".

## Retirado: KPIs + toggle de periodo (día/mes) en sales-dashboard

`sales-dashboard` tuvo, en una iteración anterior, 3 `kpi-card` (Total
vendido con sparkline, Ticket promedio, Transacciones) y un `nz-radio-group`
día/mes arriba de la tabla — se retiraron por completo (no solo se
ocultaron): `SalesDashboardService` ya no tiene `period`/`summary`/
`dailyTrend`/`scopedSales`/`monthSales`, y el `.scss` ya no `@use`a
`kpi-card`. La tabla dejó de estar fija a "hoy" (`todaySales`) — ahora es
`filteredSales`, el catálogo completo de ventas acotado por los 3 filtros de
abajo. Si un futuro pedido resucita un resumen numérico arriba de esta
tabla, revisar primero si encaja mejor como el patrón "resumen global" (una
sola card, `_summary-strip.scss`) que como KPI cards independientes — ver
MASTER.md más abajo.

## Patrón: filtros de tabla (fecha, texto libre, select) — mismo criterio en toda la app

Los 3 filtros de `sales-dashboard` (fecha, cliente, medio de pago) no
inventan nada nuevo — replican exactamente lo que ya usaban
`reconciliation-dashboard` (fecha + medio de pago) y `user-management`
(texto libre + selects), dentro del mismo `.table-card` (ver "Patrón: card
de tabla" abajo):

- **Texto libre** (`cliente`, aquí; `nombre o correo` en `user-list`):
  `<input nz-input class="toolbar__filter toolbar__filter--search">` +
  `signal('')` en el service + `.trim().toLowerCase().includes(term)` sobre
  el campo relevante. `.toolbar__filter--search` vive en
  `shared/styles/_toolbar.scss` (promovida desde `user-list.scss` al
  aparecer `sales-dashboard` como segundo consumidor — mismo criterio de
  siempre).
- **Select de un enum fijo** (`medio de pago`): `signal<X | 'all'>('all')` +
  array `{ value, label }[]` en el componente + `nz-select`/`nz-option`. El
  array de opciones de medio de pago (`tenderMediaOptions`) se repite
  IDÉNTICO en `reconciliation-dashboard.ts` y `sales-dashboard.ts` — no vale
  la pena una constante compartida por 4 líneas de literal hasta que aparezca
  un tercer consumidor con la MISMA lista exacta.
- **Rango de fecha**: `nz-range-picker` + `signal<[Date, Date] | null>(null)`
  + `startOfDay`/`endOfDay` locales al service (ver
  `reconciliation.service.ts`) para comparar contra el rango inclusive del
  día completo, no solo la medianoche.
- Los 3 combinados en un solo `computed` (`filteredSales`) que los aplica en
  cascada con `return false` temprano — no 3 computeds encadenados.

## Patrón: Drawer de detalle al hacer click en una fila (sin navegar)

Usado en `sales-dashboard` para ver el detalle completo de una venta sin
abandonar la tabla — a diferencia de `reconciliation-dashboard`/
`difference-management`, que sí navegan a otra ruta al hacer click en una
fila accionable. Usar Drawer (no ruta) cuando el detalle es puramente
informativo/de solo lectura y no tiene su propio flujo de acciones que
amerite una URL propia; usar ruta cuando el detalle es "gestionable" (como
resolver una diferencia). Mismo criterio que siguió después `UserDetail`
(ruta, no drawer — sí es gestionable).

- Estado en el service, no en el componente: `selectedSale = signal<Sale | null>(null)`,
  `openSale(sale)`/`closeSale()`. El template solo hace
  `[nzVisible]="service.selectedSale() !== null"` y `(nzOnClose)="service.closeSale()"`.
- Contenido con `<ng-container *nzDrawerContent>` + `@if (service.selectedSale(); as sale)`.
- `nzWidth="50%"` — mitad de la pantalla, no un ancho fijo en px (a
  diferencia del ancho fijo típico de otros drawers de Ant); ajustar aquí si
  un futuro drawer necesita otra proporción, no asumir 50% por defecto.
- Primer uso de `nz-drawer` en el proyecto → necesitó su propia entrada en el
  puente ng-zorro↔tokens (`.ant-drawer-content`, `.ant-drawer-header`,
  `.ant-drawer-title`) — mismo patrón de siempre: cualquier componente nuevo
  de ng-zorro, revisar si trae colores fijos antes de darlo por "ya
  temeado".
- **Secciones fijas, en este orden**: Resumen de la venta (estructura
  `.info-fields`/`.info-field`, ver abajo — incluye una sub-sección
  "Cliente" con datos de contacto + fiscales básicos) → Productos (tabla de
  `items`, con fila `TOTAL` = suma de subtotales únicamente, sin
  impuestos/propina) → Métodos de pago (tabla de `payments[]` — TODA venta
  del mock trae ≥2 métodos, ver invariantes de `sales-mock.data.ts` más
  abajo; fila `TOTAL PAGADO` solo se muestra si hay más de un pago) →
  Descuentos y propinas + Impuestos **en la misma fila** (`.sale-drawer__row`,
  ver abajo) → Desglose financiero (el recap final: subtotal, descuento, IVA,
  propina, total). Los montos de impuesto y total son SIEMPRE derivados
  (`saleTaxAmount`/`saleTotal` en `sale.util.ts`), nunca un campo guardado
  aparte que se pueda desincronizar. Excepción deliberada: cuando una venta
  trae `payments` explícito (pago mixto con reparto propio, ver `V-2007`),
  esos montos NO se derivan de `saleTotal()` — el reparto entre métodos es un
  dato propio de esa venta que debe sumar el total, no algo calculable a
  partir de él (ver `withPayment()` en `sales-mock.data.ts`: respeta
  `payments` si ya viene, si no separa el total en un método principal +
  uno secundario — ver invariantes abajo).
- **Productos y Métodos de pago envueltos en `.table-bleed`**
  (`shared/styles/_data-table.scss`): mismo mecanismo que usa `.table-card`
  para que el borde superior de su tabla toque los bordes izquierdo/derecho
  de la card (ver "Patrón: card de tabla" más abajo) — aquí, en vez de
  cancelar el padding de una `nz-card`, cancela el padding de 24px que trae
  `.ant-drawer-body` de fábrica (mismo valor exacto, así que el mismo
  partial sirve sin necesitar una variante propia). Ambas tablas siguen
  siendo `<table>` HTML plana con su propio `.sale-drawer__items` (no
  `nz-table`) — mismo criterio que `.audit-table` en `user-detail`: una
  tabla plana con la MISMA convención visual (header sin fondo, mayúsculas,
  `.col-truncate` en la columna de texto libre — "Producto" y "Referencia"
  de pagos) en vez de montar `nz-table` para un caso que no necesita sus
  demás features (paginación, sort, etc.).

- **Secciones colapsables**: el resumen queda fijo y las demás son `<details class="sale-drawer__collapse">`
  con flecha + `app-sale-icon` + título en el `<summary>`. Abren desplegadas Productos e Importes, más la
  sección del error si lo hay. Toda sección y todo campo llevan ícono. Detalle en
  `docs/codigo/ventas.md#secciones-del-drawer`.

### Patrón "icono + etiqueta arriba, valor abajo" (`.info-fields`)

`shared/styles/_info-fields.scss` (`.info-fields`/`.info-field`/
`.info-field__*`) — nació en `user-detail.scss` ("Información
personal"/"Organización"/"Seguridad y acceso") y se promovió aquí al
aparecer un segundo consumidor: "Resumen de la venta" en el Drawer de
`sales-dashboard` la reutiliza tal cual (de solo lectura ahí, así que no usa
`.info-field__input`/`.info-field__error`). Antes de esta iteración
`sales-dashboard` usaba `.summary-columns`/`.summary-field`
(`_summary-columns.scss`, icono+etiqueta+valor en una sola fila horizontal)
para este mismo bloque — se cambió a `.info-fields` a pedido explícito, para
que "Resumen de la venta" se presente con la MISMA estructura que
Administración de usuarios. `_summary-columns.scss` sigue viva (no quedó
huérfana): la usa el partial compartido para la estructura horizontal — ver
"Patrón 'icono + etiqueta + valor' (2 columnas opcional)" más abajo; el alta de usuario ya no
(es un modal con etiqueta arriba, ver "Patrón: modal de alta de usuario").

- Grid de 3 columnas fijas por defecto (`.info-fields`, colapsa a 2 en
  `max-width: 900px` y a 1 en `max-width: 560px`); `.info-fields--cols-4`
  es la variante de 4 columnas que usa `user-detail` junto al avatar — sin
  consumidor todavía en `sales-dashboard`.
- Cada campo: `.info-field__head` (icono + `.info-field__label`, SIN "`:`"
  al final — a diferencia de `.summary-field__label`) encima de
  `.info-field__value` (o el control en modo edición, ver `user-detail`). Un
  valor que es un `*StatusTag`/`nz-tag` suelto va envuelto en
  `.info-field__value-row` (si no, hereda `align-items: stretch` del
  `.info-field` flex-column y se estira al ancho completo de su celda del
  grid — mismo gotcha ya documentado en `user-detail`, "Patrón: tab con card
  general…").
- **Sub-secciones dentro de un mismo `.info-fields`**: un `<h4
  class="info-fields__subsection-title">` seguido de OTRO `.info-fields`
  independiente (no un `grid-column: 1 / -1` dentro del mismo grid) — mismo
  patrón que "Dirección" en `user-detail`. "Resumen de la venta" lo usa DOS
  veces: separa los campos de la venta (Folio/Fecha/Medio de pago/
  Referencia/Estado de venta/Estado de conciliación) de los del "Cliente"
  (identidad + fiscales) y de los de "Documento electrónico" (la factura),
  ver ambos abajo.
- **Identificación fiscal del cliente (normativa colombiana, DIAN)**:
  `SaleCustomer.personType`/`.taxRegime` (`shared/models/sale.model.ts`),
  ambos opcionales — un cliente de mostrador sin registro no trae ninguno de
  los dos y el campo cae al fallback `.text-muted` ("Sin tipo de persona/
  régimen registrado"), mismo criterio que "Sin asignar" en `user-detail`.
  `PersonType` (`natural`/`juridica`) y `TaxRegime`
  (`responsable_iva`/`no_responsable` — terminología vigente de la DIAN tras
  la Ley 2010 de 2019, reemplazó "Régimen común"/"simplificado") son enums
  cerrados con su propio `Record<..., string>` de labels
  (`PERSON_TYPE_LABEL`/`TAX_REGIME_LABEL`), mismo patrón que `TENDER_MEDIA_LABEL`/
  `STORE_LABEL`. Reemplazó un primer intento con `rfc`/`businessName` (campos
  mexicanos, CFDI) que no aplicaban al negocio real.
- **"Documento electrónico" — la factura electrónica de la venta (DIAN)**:
  sub-sección propia, DISTINTA de "Cliente" — no es un dato del cliente sino
  del documento fiscal de la venta, obligatorio sin importar quién compre
  (a diferencia de `personType`/`taxRegime`, que sí son opcionales). Modelo
  `ElectronicInvoice` (`shared/models/sale.model.ts`, campo `Sale.invoice`,
  NO opcional): `prefix` + `number` (consecutivo autorizado por la
  resolución de facturación — distinto de `Sale.folio`, el folio interno del
  POS sin validez ante la DIAN), `cufe` (Código Único de Facturación
  Electrónica, el mismo que trae codificado el QR de una factura real) e
  `issuedAt` (fecha/hora de expedición). Campos e icono:
  - Prefijo: icono de tag/etiqueta (mismo path que "Código Postal" en
    `user-detail`).
  - Folio de factura: icono de recibo/ticket, DISTINTO del icono de
    documento que ya usa "Folio" (el interno) arriba — mismo bloque
    "Resumen de la venta", dos folios con significado distinto, no deben
    compartir icono.
  - CUFE: icono tipo "marco de escaneo" (evoca un código óptico/QR) — el
    valor es un hex de 96 caracteres, se trunca con el mismo mecanismo de
    `.info-field__value` (`overflow`/`ellipsis`) + `[attr.title]` con el
    valor completo, sin necesitar `.col-truncate` (esa clase es para celdas
    de tabla).
  - Fecha de facturación: mismo icono de calendario que "Fecha" arriba
    (cualquier campo de fecha reusa ese icono, ver "Patrón 'icono +
    etiqueta + valor'" — mismo criterio ya establecido con las fechas de
    `user-detail`). **Timezone fijo `-0500`** en el pipe
    (`date: 'dd/MM/yyyy HH:mm' : '-0500'`) — Colombia no observa horario de
    verano; sin el tercer argumento, Angular renderiza en la zona horaria
    del NAVEGADOR y la hora mostrada aquí puede desalinearse de la hora
    plana de `sale.time` que muestra "Fecha" arriba (mismo dato, sin
    conversión) según dónde se abra la demo — bug real encontrado al
    verificar en un entorno con otro huso horario.
  - Consulta DIAN: icono de link externo, `.info-field__value-row` con un
    `<a target="_blank" rel="noopener">` armado por `dianQueryUrl()`
    (`sale.util.ts`) — el mismo enlace que trae codificado el QR de una
    factura electrónica real
    (`https://catalogo-vpfe.dian.gov.co/document/searchqr?documentkey=<CUFE>`).

### `.sale-drawer__row`: 2 secciones en la misma fila

`sales-dashboard.scss` — "Descuentos y propinas" e "Impuestos" se muestran
como si fueran 2 columnas de un mismo bloque, a pedido explícito. Grid de
2 columnas (`1fr 1fr`, gap 24px, colapsa a 1 en `max-width: 560px`) que
envuelve 2 `.sale-drawer__section` completos (cada uno con su propio
heading) — a diferencia de `.summary-columns`, NO lleva separador vertical:
son 2 secciones independientes compartiendo fila, no una sola lista de
campos partida en 2.

### Patrón "icono + etiqueta + valor" (2 columnas opcional)

`shared/styles/_summary-columns.scss` (`.summary-columns`/`.summary-col`/
`.summary-field*`) — nació en `sales-dashboard.scss` ("Resumen de la venta"
en el drawer, ver arriba: ya NO es su consumidor, migró a `.info-fields`) y
sigue disponible para campos EDITABLES en una fila (nz-input/nz-select dentro de
`.summary-field__control`, con `.summary-field__error` para el mensaje de validación); hoy ninguna
pantalla la usa para edición: el alta de usuario migró a un modal. `.summary-fields` es
la variante SIN el divisor de 2 columnas, para una sola card con pocos
campos que no necesita partirse.

Para cuando un grupo de datos relacionados sí debe verse como dos bloques de
igual jerarquía en vez de una sola lista larga (`.summary-columns`):

- Grid de 2 columnas fijas (el layout no asume ningún número concreto de
  campos por columna — el reparto es decisión de quien lo usa). Colapsa a 1
  columna en `max-width: 640px` (divisor pasa de `border-right` a
  `border-bottom`).
- El separador entre columnas usa `var(--color-primary)` — **no**
  `var(--color-border)` — es la única línea divisoria del proyecto con el
  acento de marca en vez del borde neutro de siempre; úsalo cuando el
  divisor debe sentirse como parte de la identidad visual (responde al
  selector de paleta), no como una simple separación estructural.
- Cada campo: icono SVG inline (`.summary-field__icon`, `color: var(--color-primary)`,
  `stroke="currentColor"`) + `.summary-field__label` (termina en "`:`") +
  `.summary-field__value` — o, si el valor es un estado, el `*StatusTag`
  directo sin envolverlo en `.summary-field__value` (esa clase fuerza
  `white-space: nowrap` pensado para texto, no para un tag).
- Icono por campo, no genérico: cada uno referencia visualmente su dato
  (documento→folio, calendario→fecha, persona→cliente, tarjeta→medio de
  pago, numeral→referencia, check→estado de venta, eslabones→conciliación).
  Si un campo nuevo no tiene un icono obvio, es señal de que ese campo no
  pertenece a este patrón (úsalo para identidad/metadatos, no para
  cualquier lista de datos).

### Invariantes del mock de ventas (`sales-mock.data.ts`)

Pedidas explícitamente para que la demo del Drawer siempre se vea "rica",
aplican a TODA venta del mock — las 7 de `TODAY_SALES` a mano y cualquiera
generada por `buildDay()`:

1. **Total > $1,000 MXN**: `buildDay()` no confía en que la mezcla de
   productos del catálogo dé un subtotal alto por casualidad — calcula un
   `qtyMultiplier` a partir de la suma a cantidad 1 de los productos
   elegidos (`MIN_SEED_SUBTOTAL = 1150`, con margen para el descuento máximo
   del 10% y el 16% de IVA) y lo aplica a la cantidad de cada línea, así que
   el subtotal queda garantizado por arriba del piso sin importar qué tan
   baratos hayan tocado esos productos en ese índice. 3 productos de ticket
   alto (`Plato del día`, `Copa de vino`, `Postre de la casa`) se agregaron
   al catálogo para que las ventas a mano no necesitaran cantidades poco
   realistas.
2. **≥5 productos**: `itemCount = 5 + (idx % 2)` en `buildDay()` (5 o 6);
   las 7 de `TODAY_SALES` se expandieron a mano a 5-6 líneas cada una.
3. **≥2 métodos de pago**: `withPayment()` ya NO deriva un solo pago del
   total — separa el total en un método PRINCIPAL (`sale.tenderMedia`) y uno
   SECUNDARIO (`SECONDARY_TENDER`, efectivo para los 3 medios electrónicos y
   BBVA para efectivo), 80/20, salvo que la venta traiga `payments` explícito
   (reparto propio, ver `V-2007`). Antes de esta iteración, un pago mixto
   real (2+ métodos) era un caso especial que solo tenía `V-2007` — ahora es
   la norma para cualquier venta del mock.
4. **TODA venta trae una `ElectronicInvoice`**: `withInvoice()` la arma para
   las 7 de `TODAY_SALES` y para cualquiera de `buildDay()` por igual — a
   diferencia de `payments`, nunca se declara a mano en el mock (no hay
   ningún caso especial tipo `V-2007` aquí). Un solo prefijo global
   (`INVOICE_PREFIX = 'SETP'`) porque una sola resolución DIAN cubre las 4
   sucursales; el consecutivo (`INVOICE_NUMBER_SEED + índice en
   `RAW_SALES``) es único por venta. El CUFE se genera con `buildCufe()`
   (FNV-1a + LCG sobre `sale.id`) para obtener un hex determinístico de 96
   caracteres — MISMA longitud que un CUFE real (SHA-384) pero sin ser un
   hash real, no hay backend que lo calcule; mismo criterio de "índice, no
   `Math.random()`" que el resto del generador, para que el CUFE de una
   venta no cambie entre builds.

### Gotcha de CSS: una utilidad compartida puede perder contra un selector
### local con más especificidad

`.text-right` (de `_data-table.scss`) dejó de aplicarse en los headers de
"Productos" porque `.sale-drawer__items th { text-align: left; ... }` (1
clase + 1 elemento) es MÁS específico que `.text-right` sola (1 clase) — el
header se quedaba a la izquierda mientras su columna de valores ya estaba a
la derecha, y visualmente parecía que el valor "se corría" a la columna
siguiente. Nunca asumir que agregar una clase utilidad gana solo por venir
después en el HTML — si el selector local del componente apunta al mismo
elemento con igual o mayor especificidad, hay que neutralizarlo
explícitamente ahí mismo (`&.text-right { text-align: right; }` dentro del
bloque del componente), no en la utilidad compartida.
- `sale.reconciliationStatus` reusa `MatchStatus`/`MatchStatusTag` (no un
  enum nuevo "para ventas") — es el mismo concepto que en
  `reconciliation-dashboard`: ¿ya se cruzó este registro contra lo que
  liquidó el proveedor? `SaleStatus` (`completada`/`cancelada`, su propio
  `SaleStatusTag`) es un concepto DISTINTO — si la venta en sí se completó o
  se canceló — y ambos se muestran juntos en "Resumen de la venta" sin
  fusionarse en un solo estado.

## Iconografía

**Nunca emoji.** SVG inline, `stroke="currentColor"`, `viewBox="0 0 24 24"`,
tamaño `18px` para botones de header (`.icon-button`, `.app-menu__toggle`,
ambos en sus respectivos `.scss`) y `20px` para los links de navegación del
`Menu` (`.app-menu__icon` — un poco más grande porque ahí el icono es el
único elemento visible en estado contraído, no un botón secundario). Patrón
`.icon-button` en `core/layout/header/header.scss` — cualquier botón de
icono nuevo (header o menú) lo reutiliza, no lo reinventa. Sin fondo ni
borde en reposo (solo el icono es visible) y `border-radius: 50%` — el
borde y el fondo tenue solo aparecen en `:hover`, nunca en reposo.

## Servicios de tema (`core/services`)

- **`ThemeService`**: signal `mode: 'light'|'dark'`, persiste en
  `localStorage`, alterna la clase `.dark` en `<html>` Y el `href` del
  `<link id="nz-theme-link">` (ng-zorro no tiene toggle de dark mode vía CSS
  vars — solo dos hojas precompiladas alternas, hay que intercambiar el
  `<link>`).
- **`PaletteService`**: ver arriba. Depende de `ThemeService` (recalcula al
  cambiar de modo).

## Patrón: cruce transacción a transacción entre dos fuentes

En **`shared/mock-data/sales-settlements.mock-data.ts`** y
**`shared/utils/cross-match.util.ts`**. `reconciliation-dashboard` (tabla de
"Conciliación", TODOS los tender media a la vez — `ALL_TENDER_MEDIA.flatMap`
en `reconciliation.service.ts`) y `difference-management` (una orden
puntual) son los dos consumidores del mismo dataset y la misma función de
cruce — no tiene sentido duplicar el mock, ambas pantallas cruzan
EXACTAMENTE las mismas ventas/liquidaciones. (Hasta la iteración anterior
había un tercer consumidor, `tender-detail`, que mostraba este mismo cruce
pero acotado a un solo tender media a la vez — se retiró al unificarse con
`reconciliation-dashboard`, ver "Historial: 'Detalle por tender media'"
arriba). Reutilizar este patrón si un módulo futuro necesita comparar dos
listas independientes por un ID común (p. ej. facturas vs. pagos, inventario
vs. conteo físico):

1. Modelo en `shared/models`: dos entidades "lado A"/"lado B" con un campo de
   cruce común (`orderId`), + un tipo unión de resultado (`MatchStatus`) que
   cubre los 4 casos posibles: coincide, existe en ambos pero difiere, solo en
   A, solo en B. + un tipo `*Match` que trae ambos lados (nullable) y el
   resultado.
2. Función pura de cruce en `shared/utils/cross-match.util.ts` (no en ningún
   service): `Map` por ID del lado B, recorre A marcando coincidencias, luego
   agrega lo de B que quedó sin marcar. Sin estado — se puede probar aislada.
3. Cada `<Feature>Service` que la consume solo orquesta: guarda las listas
   fuente (o las importa del mock compartido), expone `computed` con el
   resultado del cruce (`reconciliation.service.ts` lo corre una vez por
   tender media y concatena; `difference-management` busca una orden puntual
   dentro del resultado), y deriva lo demás de ESE intermedio — nunca del
   filtro de UI (`statusFilter`), que solo debe afectar qué se VE, no qué se
   suma/procesa.
4. Cada uno de los 4 estados tiene su propio color en `MatchStatusTag` — no
   reutilizar los estados de otro dominio de estado aunque coincidan
   visualmente (p. ej. `SaleStatus` de `sales-dashboard` es un concepto
   totalmente distinto, aunque ambos usan verde/rojo).

## Patrón: resolución manual de un cruce (candidatos seleccionables + CSV)

Usado en `features/difference-management` ("Gestión de diferencias", ruta
`/conciliacion/:tenderMedia/diferencias/:orderId`) — a dónde se llega SOLO
desde una fila `sale_only`/`amount_mismatch` de la tabla de
`reconciliation-dashboard` (las otras dos, `matched`/`settlement_only`, no
tienen nada que resolver o no tienen una orden propia que gestionar; ver
`ACTIONABLE_STATUSES` en `reconciliation-dashboard.ts`). Reutilizar si un
módulo futuro necesita que un humano elija manualmente entre varias opciones
candidatas para completar un cruce automático incompleto:

1. **Candidatos, no una lista fija**: una función pura
   (`data/candidate-match.util.ts`) ordena el pool disponible por cercanía
   (monto primero, fecha después) a partir del registro que se está
   resolviendo — nunca una lista estática. Si el motor de cálculo ya traía un
   candidato vinculado (mismo `orderId`, cruce `amount_mismatch`), ese va
   siempre primero, marcado `suggestedByBackend`.
2. **Selección con origen, no un simple booleano**: el estado de selección es
   un `Map<id, 'backend' | 'manual'>` en el service (no un `Set<id>` ni un
   array) — la ausencia de una entrada significa "no seleccionada". Cualquier
   toggle del usuario (incluso sobre algo que el backend ya traía marcado)
   pasa a `'manual'`: el humano acaba de intervenir sobre esa fila, deja de
   ser una decisión automática. El tag de origen (`nz-tag` azul "Backend" /
   morado "Match manual") solo se pinta si la fila está seleccionada — no
   hay tag para candidatos disponibles pero no elegidos.
3. **Cards horizontales, no tabla**: cuando cada fila necesita ser un
   objetivo de click grande (seleccionar/deseleccionar) en vez de solo
   mostrar datos, usar `nz-card` con `role="checkbox"` +
   `[attr.aria-checked]` + `tabindex="0"` + `(keydown.enter/space)` en el
   propio `<nz-card>` (no solo `(click)`) — la card completa es el control,
   el `<input type="checkbox">` interno es puramente visual (sin su propio
   listener, para no duplicar el toggle).
4. **Import CSV sin backend**: `<input type="file" hidden>` disparado por un
   botón (`fileInput.click()`), `FileReader.readAsText`, y un parser puro en
   `data/csv-import.util.ts` que devuelve `{ rows, errors }` — nunca lanza ni
   aborta el import completo por una fila inválida, junta los errores para
   mostrarlos todos juntos y sigue importando el resto. Las filas importadas
   entran al mismo pool de candidatos que las del motor de cálculo, sin
   distinción visual salvo que no traen `suggestedByBackend`.
5. **Nota obligatoria, sin `ReactiveFormsModule`**: a diferencia de `login`
   (formulario con varias reglas de validación reales), aquí es un solo
   campo con una sola regla ("no vacío") — se resuelve con `FormsModule` +
   `[ngModel]`/`(ngModelChange)` contra un signal del service, más un signal
   local `touched` que se activa en `(blur)` para mostrar el error. Usar
   Reactive Forms para un solo campo hubiera sido sobre-ingeniería.

## Patrón: módulo de administración (CRUD + estado + auditoría)

`features/user-management` ("Administración de usuarios", rutas `/usuarios`,
`/usuarios/:userId`, `/usuarios/auditoria`; el alta es un modal en `/usuarios`). Primer módulo
del proyecto que no gira en torno al cruce venta/liquidación — sirve de
referencia para cualquier futuro módulo de administración (roles, catálogos,
configuración) con el mismo shape: lista con filtros + alta/edición +
activar-desactivar + acción sensible con confirmación + auditoría.

**Campos del registro (`AppUser`), organizados en 3 secciones** — la lista
(`user-list`) muestra exactamente los campos de "Información general":
Nombre(s)/Apellidos (separados, no un `fullName` guardado — se deriva con la
función pura `fullName()` del model), Correo, Teléfono, Estado, Fecha de
creación, Última conexión. El detalle (`user-detail`) repite esos mismos
campos en su primera tab, junto con una sub-card de "Organización"
(departamento, área, puesto, administrador responsable — `managerId`
referencia a otro `AppUser` con rol superadmin/admin, ver
`MANAGER_ROLE_IDS`; "Organización" fue su propia tab en una iteración
anterior, ver "Patrón: tab con card general…") y una de "Cuenta". La segunda
tab, "Seguridad y acceso", cubre roles asignados (**array `roleIds:
RoleId[]`, no un rol único**), permisos efectivos, estado de la cuenta,
email verificado, último inicio de sesión/última actividad, intentos
fallidos, 2FA, sesiones activas. "Historial" (auditoría) se conservó como
tercera tab aunque no forma parte de las 3 secciones pedidas originalmente —
información valiosa ya construida, ninguna razón para retirarla. Un
rol/permiso NUNCA se re-deriva
solo en cada render: cambiar `roleIds` resetea `permissions` a la UNIÓN de
los defaults de los roles seleccionados (`defaultPermissionsForRoles()`), el
admin ajusta desde ahí — mismo criterio de "rol como punto de partida, no
techo fijo" que ya regía con un solo rol.

1. **Service `providedIn: 'root'`, no `providers` de componente**: a
   diferencia de `SalesDashboardService`/`ReconciliationService`
   (recreados por ruta, un solo componente consumidor), `UserManagementService`
   sirve a 3 rutas de nivel superior (lista, detalle, auditoría) que deben
   ver el MISMO estado — mismo criterio que `AuthService`. Cualquier módulo
   futuro con más de una pantalla operando sobre la misma colección mutable
   necesita este mismo alcance, no `providers` por componente.
2. **Alta en modal, detalle en ruta**: `/usuarios/:userId` es solo detalle/edición (`UserDetail`); el
   alta es `UserCreateModal`, que `UserList` abre con "Nuevo usuario" (sin ruta propia). Rutas
   estáticas (`auditoria`) DEBEN declararse antes que `:userId` en `app.routes.ts` — si no, el
   segmento param las captura primero y nunca se llega a ellas.
3. **Carga/reset de estado por `effect()` sobre el input de ruta**: mismo
   patrón que `DifferenceManagement` con `tenderMedia()`/`orderId()` — un
   `effect()` en el constructor (no un `computed`, porque tiene
   side-effects: `infoForm.reset(...)`, borradores de rol/permisos) reacciona
   a `userId()` y carga el registro. Lee el service con `untracked()` para
   que el efecto solo dispare al NAVEGAR a otro usuario, no cada vez que
   cualquier usuario cambia en la colección (si no, guardar en otra pestaña
   pisaría un formulario a medio llenar).
4. **Reactive Forms + `ngModel` mezclados a propósito**: nombre/correo tienen
   reglas reales (`required`, `email`, `minlength`) → `ReactiveFormsModule`
   (mismo criterio que `login`). Rol/estado/permisos son selección simple sin
   reglas propias → `[ngModel]`/`(ngModelChange)` contra signals locales
   (mismo criterio que los filtros de `reconciliation-dashboard`). Un control
   `ngModel` DENTRO de un `<form [formGroup]>` que no pertenece a ese
   `FormGroup` necesita `[ngModelOptions]="{ standalone: true }"` o Angular
   lanza un error en runtime — solo aplica cuando el control vive dentro del
   `<form>`; fuera de él (como los checkboxes de permisos, en un `<div>`
   normal) no hace falta.
5. **Nunca factorizar campos de formulario compartidos con
   `<ng-template>` + `*ngTemplateOutlet` cuando hay `formControlName` de por
   medio**: se intentó compartir los campos nombre/correo entre el formulario
   de creación y el de edición así, y falla en runtime
   (`NG01050: formControlName must be used with a parent formGroup
   directive`) — el `ControlContainer` no viaja con la vista incrustada de
   `ngTemplateOutlet` de la forma que uno esperaría. La solución fue duplicar
   el bloque de campos (con sus `<ng-template>` de error, renombrados para no
   chocar) en cada `<form>`. Una duplicación pequeña y explícita es preferible
   a una abstracción que rompe en runtime sin error de compilación.
6. **Confirmación de acciones sensibles vía `NzModalService.confirm()`, no
   `nz-popconfirm`**: eliminar/restablecer contraseña se confirman con
   `this.modal.confirm({ nzTitle, nzContent, nzOnOk })` inyectando
   `NzModalService` (requiere `NzModalModule` en `imports` del componente —
   el servicio no es `providedIn: 'root'`, solo se registra vía el módulo).
   Se prefirió sobre `nz-popconfirm` porque estas acciones se disparan desde
   un item de `nz-dropdown-menu` (`user-list`) — un popconfirm anidado ahí
   compite con el cierre automático del menú al hacer click y es un patrón
   frágil ya conocido en Ant Design. `Modal.confirm()` al ser una llamada
   programática independiente del menú no tiene ese problema.
7. **Restablecer contraseña sin backend**: `resetPassword()` genera una
   contraseña temporal legible (`data/password.util.ts`, función pura) y la
   devuelve una sola vez para mostrarla en un `nz-message` — no se simula un
   envío de correo que la app no puede hacer real. El día que exista backend,
   el service deja de devolver la contraseña y dispara el correo real; el
   componente no cambia.
8. **Auditoría como colección independiente, no un campo del usuario**:
   `AuditLogEntry` guarda `targetUserId` + `targetUserName` (snapshot del
   nombre al momento del evento) y sobrevive a que el usuario se elimine —
   el mock incluye a propósito un usuario fantasma (`u9`, ver
   `user-management-mock.data.ts`) que ya no existe en `MOCK_USERS` pero sí
   tiene entradas de auditoría, para forzar justo ese caso. **Gotcha real
   encontrado**: el generador de ids de usuarios nuevos (`nextUserSeq`) debe
   considerar también los `targetUserId` del log de auditoría, no solo
   `MOCK_USERS.length` — si no, un usuario creado en la sesión puede reciclar
   el id de un fantasma y heredar su historial completo (pasó en esta misma
   sesión de desarrollo; el fix quedó en `maxSeq()` dentro del service).
9. **Rol → permisos por defecto, ajustables por usuario**: `RoleDef.defaultPermissions`
   es un punto de partida, no un techo — `AppUser.permissions` es la lista
   EFECTIVA y puede divergir del default de su rol (ver `Carlos Medina` en el
   mock, auditor con "Exportar reportes" de más). Cambiar de rol
   (`changeRole`) resetea el borrador de permisos a los defaults de ese rol;
   el admin ajusta desde ahí — nunca se re-deriva solo en cada render.
10. **Tabs para un detalle "gestionable" con varias secciones**: variante del
    patrón "Drawer vs. ruta" ya documentado — `UserDetail` (ruta, no drawer,
    porque tiene flujo de acciones propio) usa `nz-tabs` (selector real en
    ng-zorro-antd 22: `nz-tabs`/`nz-tab`, **no** `nz-tabset`) para separar
    Información general (incluye Organización, ver "Patrón: tab con card
    general…" abajo) / Seguridad y acceso / Historial cuando un solo
    formulario sería demasiado largo. Modo creación NO muestra tabs (un
    usuario que no existe aún no tiene roles que ajustar en detalle ni
    historial) — un solo formulario mínimo, y tras crear se navega al
    detalle completo con las 3 tabs.

## Patrón: tab con card general + secciones + modo edición (`user-detail`)

Cuarta iteración de la pantalla de detalle — evolucionó de "3 tabs, cada una
con 1-2 `nz-card` lado a lado en un grid" a esta estructura, más consistente
entre tabs y más legible de un vistazo (solo lectura por defecto, en vez de
formularios completos siempre abiertos), y de "editar reemplaza toda la
sección por un formulario" a "editar cambia solo el VALOR de cada campo,
in-place, sin mover nada alrededor".

1. **`Organización` dejó de ser su propia tab**: sus campos ahora son una
   sección más DENTRO de "Información general" — seguían siendo,
   conceptualmente, información del mismo usuario; no había razón fuerte
   para una tab aparte una vez que "Información general" pasó a aceptar
   varias secciones apiladas. `orgForm` (el `FormGroup` en `user-detail.ts`)
   no cambió de forma — solo su ubicación en el `.html`.
2. **`.tab-card` (`user-detail.scss`) — la card general de cada tab**: toma
   todo el ancho de la pantalla, `[nzBodyStyle]="{ padding: '24px' }"`,
   `border-radius: 12px !important` (mismo radius que `.table-card`, ver
   "Patrón: card de tabla" — incluso sin tabla, es el mismo criterio de
   "contenedor general" de una sección). Las 3 tabs (Información general,
   Seguridad y acceso, Historial) la usan por igual.
3. **Las secciones DENTRO de `.tab-card` son `<div class="tab-card__section">`,
   NO `<nz-card>`**: antes cada una era su propia card anidada (8px radius,
   borde + sombra propios) DENTRO de la card general de 12px — dos cards
   una dentro de otra. Ahora son `<div>`s simples apiladas
   (`.tab-card__sections`, reemplaza a `.tab-columns` retirada — el grid de
   2 columnas lado a lado de la segunda iteración), separadas por un
   hairline (`border-bottom: 1px solid var(--color-border)` en
   `.tab-card__section:not(:last-child)`) en vez del borde de una card —
   una sola superficie de card por tab, no cards anidadas. Cada sección
   conserva su `.tab-card__section-title` (encabezado pequeño, mayúsculas,
   mismo estilo que `.sale-drawer__heading` en `sales-dashboard.scss` pero
   feature-local aquí — un segundo consumidor lo promovería a `shared/`).
4. **`.info-field` — estructura "icono + etiqueta" arriba, "valor" (negritas)
   O el control del formulario abajo**: la forma de mostrar/editar
   CUALQUIER dato en esta pantalla (datos personales, organización, cuenta,
   seguridad de la cuenta) — a propósito DISTINTA de `.summary-field`
   (`_summary-columns.scss`, icono+etiqueta+valor en una sola fila
   horizontal), que en su momento seguía siendo el patrón del drawer de
   venta de `sales-dashboard`. Esa distinción ya no aplica: `sales-dashboard`
   migró su "Resumen de la venta" a esta MISMA estructura vertical a pedido
   explícito (ver "Patrón: Drawer de detalle…" más arriba), así que
   `.info-field`/`.info-fields` se promovieron a
   `shared/styles/_info-fields.scss` al aparecer ese segundo consumidor (ver
   "Estructura de carpetas") — ya no viven local a `user-detail.scss`.
   `.info-fields` las acomoda en grid — **3 columnas fijas por defecto**
   (`repeat(3, 1fr)`, ancho completo del `.tab-card__section` contenedor),
   **4 con `.info-fields--cols-4`** (solo "Información personal", para hacer lugar
   al avatar — ver punto 6). `.info-field__value--link` para valores que
   navegan (Administrador responsable → perfil del manager);
   `.info-field__value-row` para cuando el valor lleva una acción a un lado
   (Email verificado → "Marcar como verificado", Sesiones activas →
   "Cerrar sesiones") **o es un `nz-tag` solo** (ver punto 8 — sin este
   wrapper, el tag se estira al ancho de la columna).
5. **Modo edición: el MISMO `.info-field` cambia de valor, no de
   estructura**: "Editar" vive en el header de la pantalla (junto a
   "Eliminar usuario", ver `.user-detail__title-actions`) y activa
   `isEditing` (signal en `user-detail.ts`) para AMBAS secciones de
   "Información general" (datos personales + organización) a la vez. A
   diferencia de la iteración anterior (que reemplazaba TODA la sección por
   un `<form>` con otra estructura), ahora cada `.info-field` individual
   tiene un solo `@if (isEditing()) { <input>/<nz-select>/<nz-date-picker> }
   @else { <span class="info-field__value">... }` — el `<div
   class="info-field">`, su icono y su etiqueta NUNCA cambian, solo el nodo
   de abajo. El `<form>` (`infoForm`/`orgForm`, sin cambios de fondo) envuelve
   TODO el `.info-fields` de su sección — sigue siendo un formulario real
   para validación (`infoForm.invalid` bloquea el guardado; `orgForm` no
   tiene validadores propios), solo que ya no impone su propio layout
   visual ni dispara su propio submit. **Un solo botón "Guardar cambios"
   para AMBAS secciones** (`.tab-card__save-bar`, hermano de
   `.tab-card__sections`, visible solo si `isEditing()`) — antes cada
   `<form>` tenía el suyo con `(ngSubmit)` propio (2 botones, 2 llamadas de
   servicio: `onSaveInfo()`/`onSaveOrganization()` → `updateInfo`/
   `updateOrganization`); se consolidó a pedido explícito ("que no se guarde
   por partes sino que se guarden todos los cambios juntos en un solo
   endpoint") en `onSaveProfile()`, que lee `infoForm.getRawValue()` +
   `orgForm.getRawValue()` y llama a `UserManagementService.updateUserProfile()`
   — una sola actualización + una sola entrada de auditoría. Los 2
   `FormGroup` en sí NO se fusionaron (seguir usando 2 formularios Angular
   separados no tiene costo — el requisito era sobre la ACCIÓN de guardado,
   no sobre la forma de los datos). `Profile` (`/perfil`, self-service —
   ver "Patrón: página de perfil…" si existe, o el propio `profile.ts`)
   sigue usando el `updateInfo()` original, sin tocar: solo edita su propia
   información personal, nunca organización, así que es un caso de uso
   distinto y no participó de esta consolidación. `onSaveProfile()` pone
   `isEditing.set(false)` al terminar. El botón del header cambia a
   "Cancelar edición" mientras `isEditing()` es true —
   `onCancelEditClick()` restaura ambos forms a los valores actuales del
   usuario (descarta cambios sin guardar) antes de salir del modo.
   `isEditing` se resetea a `false` en el mismo `effect()` que reinicia los
   forms al cambiar de usuario — nunca debe sobrevivir a la navegación.
   **No aplica** a "Roles y permisos" (Seguridad y acceso): ese formulario
   sigue siempre visible con su propio botón "Guardar permisos" — es una
   lista de checkboxes/multi-select, no datos con una representación de
   "solo lectura" natural, y no se pidió el mismo tratamiento ahí.
6. **Avatar FUERA del grid, a la izquierda de "Información personal"**:
   segunda iteración — el avatar empezó como la 1ª columna del grid
   (`grid-column: 1; grid-row: span 2`, 1 columna × 2 filas), pero eso
   ataba su alto al alto de 2 filas de campos (variable, y grande). Ahora
   `.info-personal` (flex row) pone el avatar (`<nz-avatar nzShape="square"
   class="user-detail__avatar">`, tamaño FIJO propio — 72×88px, ya no
   `width/height: 100%` de una celda) y el grid de 7 campos
   (`.info-fields--cols-4`, `flex: 1`) lado a lado — el avatar ya no
   participa del grid en absoluto, así que su tamaño es independiente del
   alto de fila de los campos. Mismo `[nzSrc]`/`[nzText]`/`[ngStyle]` que
   `user-list` (ver `AppUser.avatarUrl` — foto real con fallback a
   iniciales+color); `border-radius: 8px` en vez del círculo que usa
   `user-list` — "rectangular", no un avatar de fila de tabla.
   **"Dirección" ya NO comparte grid con estos 7 campos**: es un `<h4>`
   normal (`.info-fields__subsection-title`, sin `grid-column`) seguido de
   su PROPIO `.info-fields` (3 columnas, el default — no
   `--cols-4`) — dos grids independientes, hermanos dentro del mismo
   `<form>`, en vez de uno solo con un hueco de avatar que acomodar.
   `.info-fields--cols-4` (4 columnas, gap más chico que el default — filas
   más bajas ahora que ya no comparte alto con el avatar) es EXCLUSIVA de
   los 7 campos personales; Dirección/Organización/Cuenta/Seguridad de la
   cuenta siguen en 3 columnas.
7. **Campos nuevos de "Información personal" (fecha de nacimiento, SSN,
   género, dirección) y "Organización" (ID empleado, fecha de contratación,
   fecha fin de contrato)**: agregados a `AppUser` — ver `AppUserAddress`
   (sub-objeto propio, no 5 campos sueltos: la dirección siempre se
   edita/muestra como una unidad) y `GENDER_OPTIONS` (lista cerrada, mismo
   criterio que `STATUS_OPTIONS`) en el model. `contractEndDate` es
   `string | null` (contrato indefinido = `null`, muestra "Indefinido" en
   vez de "Sin asignar" — semántica distinta a un campo vacío). Las 25
   entradas de `MOCK_USERS` NO se editaron a mano una por una para estos
   campos nuevos — `extraProfileFields()` en `user-management-mock.data.ts`
   los deriva del ÍNDICE del usuario (determinístico, no `Math.random`,
   mismo criterio que `avatarTokensFor` para el color de avatar por hash de
   id) sobre una semilla (`MOCK_USERS_SEED`, tipada `Omit<AppUser, ...>`)
   que sí conserva los 25 usuarios originales completos a mano.
   `nz-date-picker` trabaja con `Date | null`, no ISO string — `parseIsoDate`/
   `toIsoDate`/`toIsoDateOrNull` (funciones locales en `user-detail.ts`) son
   las únicas que cruzan esa frontera, en los 2 sentidos (reset de forms al
   entrar/cancelar, y al armar el payload de `updateUserProfile` antes de
   guardar — ver punto 5).
8. **Tags "sueltos" (`nz-tag` sin acción al lado) también van en
   `.info-field__value-row`**: "Estado de la cuenta" y "Autenticación de dos
   factores (2FA)" en "Seguridad de la cuenta" se estiraban al ancho
   completo de su columna del grid — un `nz-tag` es hijo directo de
   `.info-field` (flex-column), y por default hereda `align-items: stretch`
   del padre. "Email verificado" nunca tuvo este problema porque su tag YA
   vivía envuelto en `.info-field__value-row` (necesario ahí por el botón
   "Marcar como verificado" al lado) — un `.info-field__value-row` (flex,
   eje horizontal) mide a sus hijos por contenido, no por estiramiento.
   Aplicar el MISMO wrapper a los tags sueltos, aunque no tengan nada al
   lado, es la solución — no un CSS especial para "tags sin acción".
9. **Permisos en grid de 4 columnas**: `.permission-groups` pasó de
   `flex-direction: column` (grupos apilados, cada uno con sus checkboxes
   debajo) a `display: grid; grid-template-columns: repeat(4, 1fr)` — cada
   grupo (Consulta/Operación/Administración/...) en su propia columna. Fijo
   en 4 aunque hoy solo existan 3 grupos (`PERMISSIONS` en el model) — las
   columnas sobrantes quedan vacías a propósito, para no tener que tocar
   este grid el día que se agregue un 4° grupo de permisos.
10. **Icono + etiqueta, misma estructura en TODO el módulo**:
    *(Histórico: hoy es una regla GLOBAL de `styles.scss`, ver "Patrón:
    botones", punto 5 — el partial ya no existe.)*
    `features/user-management/_buttons.scss` (nuevo, feature-local — 3
    consumidores del MISMO feature, no amerita `shared/styles/` todavía) —
    `.user-list ::ng-deep .ant-btn, .user-detail ::ng-deep .ant-btn,
    .user-audit ::ng-deep .ant-btn { display: inline-flex !important;
    align-items: center; gap: 6px; }`. Envuelto con el contenedor raíz de
    cada pantalla (no `.ant-btn` a secas) — SCOPED a este módulo, nunca se
    pidió (ni se necesitó) en el resto de la app; un `::ng-deep` sin nada
    antes se filtraría global. Con esto, cualquier botón nuevo con icono en
    estas 3 pantallas hereda la alineación automáticamente. Se completaron
    además los botones que tenían label pero NO icono (Eliminar usuario,
    Guardar cambios, Guardar permisos, Restablecer contraseña, Crear
    usuario) reutilizando SVGs ya existentes en el módulo cuando aplicaba
    (la llave de "Restablecer contraseña" —el candado se
    reserva para bloqueo y seguridad de la cuenta— es la misma de la fila de
    acciones en `user-list`; el "+" de "Crear usuario" es el mismo de
    "Nuevo usuario") — un ícono nuevo (disco de guardar) para
    "Guardar cambios"/"Guardar permisos", los 2 únicos casos sin un ícono
    ya establecido en la app para reusar. Los links pequeños dentro de un
    `.info-field__value-row` (Marcar como verificado, Cerrar sesiones, Ver
    perfil de X) quedaron sin icono a propósito — son acciones inline
    secundarias, no botones de la misma jerarquía visual que header/forms.
10. **`.ant-tabs-nav` como "pill" propio**: bridge en `styles.scss` (`border`,
    `padding: 0 16px`, `border-radius: 12px`, `background: var(--color-card)`,
    todos `!important` — mismo gotcha de siempre) en vez del texto suelto de
    Ant. Con esto, la línea inferior de ancho completo que Ant dibuja por
    defecto (`.ant-tabs-nav::before`) sobresale por debajo del borde
    redondeado — se oculta entera (`display: none !important`) en vez de
    solo recolorearla. Único consumidor de `nz-tabs` hoy — si aparece un
    segundo, hereda esto automáticamente por vivir en el puente global, no
    en `user-detail.scss`.

## Patrón: card de tabla (estándar de toda la app)

`.table-card` (`shared/styles/_data-table.scss`) es la card que envuelve
**cualquier tabla nueva** de la app, tenga o no filtros — úsala siempre que
construyas una pantalla con `nz-table` (o incluso una tabla HTML plana, ver
`user-detail` "Historial"). Nació como una desviación puntual de `user-list`
(su "segunda iteración": toolbar de filtros y tabla pasaron de vivir en dos
elementos sueltos — card de tabla + `<section class="toolbar">` encima — a
compartir la MISMA `<nz-card>`) y se promovió a estándar global:
`reconciliation-dashboard`, `user-audit` (historial de auditoría) y
`sales-dashboard` (al agregarle sus 3 filtros — fecha, cliente, medio de
pago — ya se migró al mismo patrón; antes de eso vivía sin filtros); el
"Historial" de `user-detail` no tiene toolbar que mover, así que solo
heredó el look (radius, header sin fondo, sin línea vertical) por usar
`.table-card`.

**Con filtros** (toolbar y tabla son conceptualmente una sola unidad — la
vista es de administración/consulta de una lista): toolbar DENTRO de la
card, `[nzBodyStyle]="{ padding: '24px' }"`, tabla envuelta en
`.table-bleed`. **Sin filtros** (tabla sola, o filtros que alimentan también
KPIs/otro contenido fuera de la tabla — ahí el toolbar se queda afuera):
**también** `[nzBodyStyle]="{ padding: '24px' }"`, sin `.table-bleed` y sin un
`.toolbar` vacío — la tabla nunca va pegada a la card (ver "Regla general:
tablas" más abajo; antes este caso usaba padding 0 y la tabla tocaba los 4
bordes). En ambos casos, `.table-card` solo se aplica como clase en el
`.html` — nada que declarar en el `.scss` del feature.

```html
<!-- Con filtros (user-list, reconciliation-dashboard, user-audit, sales-dashboard) -->
<nz-card class="table-card" [nzBodyStyle]="{ padding: '24px' }">
  <section class="toolbar">...</section>
  <div class="table-bleed">
    <nz-table>...</nz-table>
  </div>
</nz-card>

<!-- Sin filtros (Roles y permisos) -->
<nz-card class="table-card" [nzBodyStyle]="{ padding: '24px' }">
  <nz-table>...</nz-table>
</nz-card>
```

1. **Radius propio de `.table-card`, no el "card base" general**: fuerza
   `border-radius: 12px !important` (el resto de la app usa 8px, ver "Patrón:
   card base") — a diferencia de su versión anterior, ya NO anula
   border/box-shadow: los hereda del bridge de `.ant-card`, así que toda
   tabla de la app ahora se ve como una card completa (borde + sombra), no
   plana. `!important` obligatorio — mismo gotcha de siempre (el bridge de
   `.ant-card` en `styles.scss` también usa `!important` con igual
   especificidad).
2. **Header sin fondo y sin línea vertical, en TODA `nz-table` dentro de
   `.table-card`**: `::ng-deep .ant-table-thead > tr > th { background:
   transparent !important; &::before { display: none !important; } }` vive
   en `.table-card` mismo (no en `.table-bleed`) — así aplica igual con o sin
   toolbar. Los dos `!important` son obligatorios: el fondo compite con el
   bridge global de `styles.scss` (misma especificidad, misma importancia),
   la línea vertical compite con un selector de Ant más específico pero SIN
   `!important` propio (sin el nuestro, ninguno de los dos gana).
3. **`.table-bleed`, solo cuando hay `.toolbar` dentro**: la card tiene 24px
   de padding parejo (filtros Y tabla), pero la tabla necesita que su borde
   superior toque los bordes izquierdo/derecho de la card como divisor —
   `margin: 0 -24px; width: calc(100% + 48px); padding: 0 24px; border-top:
   1px solid var(--color-border);` cancela el padding de la card a nivel de
   caja (por eso el `border-top` sí llega a los bordes) y se lo devuelve al
   CONTENIDO de la tabla con su propio `padding`, para que las celdas no
   queden pegadas al borde.
4. **Selección de filas**: checkbox en la primera columna, tanto por fila
   (`UserManagementService.toggleSelect`) como en el header
   (`toggleSelectAllFiltered` — selecciona/deselecciona los usuarios
   FILTRADOS actualmente visibles, no todos los del sistema). Vive en el
   service (`selectedIds`, `isAllFilteredSelected`,
   `isSomeFilteredSelected` para el estado indeterminado del checkbox de
   header) por el mismo motivo que `search`/`roleFilter`/`statusFilter`: es
   estado de ESA pantalla. `deleteUser` purga el id eliminado de la
   selección — evita seleccionar un id que ya no existe.
5. **`StatusChip` (`features/user-management/status-chip/`)**: componente
   compartido entre `user-list` (columna Estado) y `user-detail`
   ("Información general") — el chip cambia de fondo/texto/borde según el
   estado (`STATUS_META` en el model: activo=verde, inactivo=rojo,
   bloqueado=naranja, usando `--color-tag-success/-error/-warning-*` — ver
   "Colores de tag" arriba, mismo look que una `nz-tag`, no relleno sólido) y
   abre un menú con los 3 estados al hacer click. `STATUS_META` también trae
   `tagPreset` (`'success'|'error'|'warning'`) para el `nz-tag` plano de
   "Estado de la cuenta" en "Seguridad y acceso" — así ese `nz-tag` usa
   `[nzColor]="statusMeta[u.status].tagPreset"` igual de simple que los de
   "Email verificado"/"2FA", sin repetir bg/fg a mano ahí. **No aplica el
   cambio por sí solo** — emite `statusChange` y el consumidor decide (hoy:
   ambos muestran `NzModalService.confirm()` antes de llamar a
   `UserManagementService.setStatus`). Vive en el feature, no en
   `shared/components/`, porque sus dos consumidores son de ESTE feature
   (ver "Estructura de carpetas" — la regla de promoción a `shared/` es para
   cuando un SEGUNDO FEATURE lo necesita, no un segundo componente del
   mismo feature).
6. **`UserStatus` pasó de 2 a 3 valores** (`'active' | 'inactive' |
   'blocked'`) — cualquier switch/tag binario que asumiera solo
   activo/inactivo tuvo que revisarse (el switch de "Información general"
   se reemplazó por `StatusChip`; el `nz-tag` de "Estado de la cuenta" en
   "Seguridad y acceso" pasó de un ternario a leer `STATUS_META` directo).
   `AuditAction` ganó su propio valor `'blocked'` — un estado nuevo con
   semántica propia amerita su propia acción de auditoría, no reusar
   `'deactivated'` para dos cosas distintas.
7. **Rol: selector "sin bordes" directo en la fila** — mismo `nz-select
   [nzMode]="multiple"` que `user-detail`, pero con
   `background/border-color: transparent` (clase local `.role-select`) para
   que se lea como parte de la fila, no como un input más. El chevron de
   apertura ya lo trae `nz-select` de fábrica — no hace falta un icono
   propio (a diferencia de `StatusChip`, que si necesita el suyo porque no
   es un `nz-select`). Cambiar el rol aquí llama a
   `UserManagementService.changeRoles` igual que en el detalle — MISMO
   efecto secundario (resetea permisos a la unión de defaults), sin
   confirmación (acción rápida, igual que el resto de ediciones inline de
   la lista).
8. **Columna Acciones: iconos + tooltip, no dropdown**: la iteración
   anterior agrupaba "Ver detalle"/"Restablecer contraseña"/"Eliminar" en un
   `nz-dropdown-menu` (menú "⋮"). Se reemplazó por 3 botones-icono en línea
   (`nz-button nzType="text"`, cada uno con `nz-tooltip`/`nzTooltipTitle`)
   — más click directo (sin abrir un menú primero) a costa de más ancho de
   columna; preferible cuando son pocas acciones (2-3) y todas caben sin
   apretar la fila. Con más de ~4 acciones, volver al dropdown. Header de
   esta columna centrado (`.text-center`, nueva utilidad en
   `_data-table.scss` junto a `.text-right`).
9. **Radius global de selects/inputs (6px)**: bridge en `styles.scss`
   (`.ant-select-selector`, `.ant-input`, `.ant-input-affix-wrapper`,
   `.ant-picker`) — distinto del radius de cards (8-12px) y botones (8px).
   Un input/select/date-picker nuevo lo hereda automáticamente.
10. **Avatar con foto real (`AppUser.avatarUrl`)**: `nz-avatar` recibe
   `[nzSrc]` (URL o `null`→`undefined`) Y `[nzText]`/`[ngStyle]` (iniciales +
   color, ver `avatar-color.util.ts`) al mismo tiempo — no hay que elegir uno
   u otro a mano: `nz-avatar` ya resuelve el fallback solo (muestra la imagen
   si `nzSrc` tiene valor Y carga bien; si no, cae a `nzText`), tanto para
   `avatarUrl: null` como para una URL que falle en runtime. El mock mezcla
   usuarios con y sin foto a propósito (caso real: no todos han subido una).
11. **IDs de usuario, mínimo 4 dígitos**: `u0001`, `u0010`, etc. — el padding
    es cosmético (`String(n).padStart(4, '0')` en
    `UserManagementService.createUser`), `maxSeq` sigue leyendo el número con
    `Number(...)` así que no depende de cuántos ceros traiga. El mock de
    `MOCK_USERS`/`MOCK_AUDIT_LOG` se repobló completo con IDs de 4 dígitos —
    si se agrega un usuario suelto a mano ahí, debe seguir el mismo formato.
12. **Botones de Acciones: circulares y en el color de marca**: `.row-actions`
    fuerza `width/height: 34px` (más grande que `nzSize="small"`, ~24px) y
    `border-radius: 50% !important` sobre `.ant-btn` — así el fondo de
    `:hover` (`.ant-btn-text:hover`, bridge global) se ve como un círculo
    completo, no un cuadrado redondeado. `color: var(--color-primary)
    !important` los ata a la paleta activa (antes heredaban
    `--color-foreground` del bridge de `.ant-btn-text`); Eliminar
    (`.ant-btn-dangerous`) se excluye explícitamente y se queda en
    `--color-destructive` — mismo "semáforo" de siempre. `.row-actions` se
    promovió a `shared/styles/_row-actions.scss` al aparecer un segundo
    consumidor (`reconciliation-dashboard`, ver "Patrón: columna Acciones
    en tablas de cruce" más abajo) — mismo criterio de siempre, ver
    "Estructura de carpetas".
13. **Rol: ancho de la caja vs. ancho del panel de opciones son cosas
    distintas**: `.role-select` pasó de `width: 100%; max-width: 200px` a
    `width: auto` para que el label y la flecha de apertura queden pegados
    (la flecha de Ant se ancla al borde derecho de la CAJA, no al texto — si
    la caja es angosta, quedan juntos gratis). Sin
    `[nzDropdownMatchSelectWidth]="false"` en el `.html`, el panel de
    opciones heredaría ese mismo ancho angosto — con `false` mantiene su
    ancho natural (por contenido), igual que antes del cambio. La "×" de
    quitar un rol individual (que `nz-select[nzMode=multiple]` muestra por
    defecto en el tag visible) se oculta
    (`.ant-select-selection-item-remove { display: none !important; }`):
    cambiar de rol aquí es reabrir el panel y (des)marcar, no remover el tag
    a mano — un solo punto de interacción, igual que `StatusChip`.
14. **Mock de paginación**: `MOCK_USERS` creció de 8 a 25 usuarios (`u0010`
    en adelante, saltando `u0009` — reservado para el usuario eliminado, ver
    comentario en `user-management-mock.data.ts`) para poder probar
    `nzPageSize=10` con 3 páginas reales (10/10/5, la última parcial). Cada
    usuario nuevo mantiene su propia entrada `'created'` en
    `MOCK_AUDIT_LOG` — igual que los 8 originales — para que su pestaña
    "Historial" no se vea vacía solo por ser relleno.

## Patrón: conciliación por tender media y fecha (base POS)

> **Supersedido en la TABLA de `/conciliacion`** por "Patrón: conciliaciones
> (tabla de corridas…)" (más abajo): la tabla ya no lista totales por día +
> medio de pago. Lo de esta sección que sigue vivo: `sales-settlements.mock-data.ts`,
> `cross-match.util.ts`, `ResolvedMatchesStore` y `difference-management`
> (hoy sin entrada desde la tabla). `group-by-tender-day.util.ts`,
> `ReconciliationOverridesStore` y el modal "Ver detalles" quedaron sin uso en
> la pantalla (candidatos a la futura comparativa POS vs. banco).

`reconciliation-dashboard` ("Conciliación") dejó de mostrar UNA fila por
orden — ahora muestra TOTALES agrupados por `tender media + fecha` (un
banco liquida por lote diario, no orden por orden; comparar sumas de un día
es lo que de verdad se concilia contra el estado de cuenta). Motivo del
cambio: la tabla también dejó de tener su propio dataset desconectado — la
base de TODA conciliación es ahora el mismo mock de ventas que ya usa
`sales-dashboard` ("Resumen de venta"), es decir, el sistema POS.

### Fuente única: `sales-settlements.mock-data.ts` deriva de `sales-dashboard`

Antes, `MOCK_SALES`/`MOCK_SETTLEMENTS` (`shared/mock-data/
sales-settlements.mock-data.ts`) traían su propio dataset de `ORD-*`
inventado, sin relación real con las ventas que se ven en `/dashboard` —
fechas, folios y montos que no cuadraban entre pantallas, justo lo que este
cambio corrige:

- **`MOCK_SALES` (lado venta)** se arma mapeando el mock de POS completo
  (`features/sales-dashboard/data/sales-mock.data.ts`, mismo array que pinta
  la tabla de `sales-dashboard`) a `SaleTransaction`: `orderId =
  sale.reference` (la MISMA referencia que ya se ve en su columna
  "Referencia" — usar un id distinto rompía la trazabilidad entre las dos
  pantallas), `amount = saleTotal(sale)` (nunca un monto recalculado a
  mano). Ninguna venta se excluye por estar `cancelada` — el cruce usa
  `sale.reconciliationStatus` tal cual, el MISMO campo que ya pinta
  "Estado de conciliación" en `sales-dashboard`, así que una fila "Cruzado"
  ahí SIEMPRE trae su liquidación aquí y una "Por liquidar" ahí NUNCA la
  trae (excluir canceladas habría dejado el estado "Monto distinto" sin un
  solo caso real de demostración — hoy V-2005, cancelada, es la única venta
  `amount_mismatch` de todo el mock).
- **`MOCK_SETTLEMENTS` (lado banco)** se DERIVA de ese mismo
  `reconciliationStatus`, no se hand-authorea aparte: `matched` → una
  liquidación por el monto exacto; `amount_mismatch` → una liquidación al
  88% del monto (`MISMATCH_RATIO`, determinístico — nunca un delta
  hardcodeado por venta, así sigue siendo válido si el total de la venta
  cambia); `sale_only` → ninguna. Se completa con 4 liquidaciones huérfanas
  (`ORPHAN_SETTLEMENTS`) fechadas el 16 y 23 de agosto — los DOS únicos días
  del rango sin ninguna venta generada (`buildDay` los salta) — para que la
  anomalía "Sin venta" quede limpia, sin mezclarse con una venta `sale_only`
  real de ese mismo día+medio en una sola fila "Monto distinto" confusa.
- **Import cruzado de feature (`sales-dashboard`) hacia `shared/`** —
  única excepción documentada a la regla dura de "shared nunca importa de
  features" (ver "Estructura de carpetas"): mover el mock de ventas
  completo a `shared/` es el cierre correcto (`MOCK_SALES`/`saleTotal` ya
  tienen dos consumidores reales), pero se dejó pendiente porque otra
  sesión tenía esos archivos de `sales-dashboard` en vuelo al escribir esto
  — limpieza futura, no una decisión definitiva.
- **Una orden puede liquidarse en más de un depósito**: `V-2007` (venta de
  "pago mixto", ver `sales-mock.data.ts`) se liquida en 3 abonos parciales
  en vez de 1 — caso real (SPEI puede llegar por abonos) y de paso deja
  ≥3 transacciones bancarias bajo un mismo día+medio para demostrar "Ver
  detalles" con más de una fila. Esto obligó a corregir
  `cross-match.util.ts`: `crossMatchTransactions` ahora SUMA todas las
  liquidaciones de una misma orden para status/`difference` (antes tomaba
  "la última" del `Map`, lo que habría reportado esa orden como
  `amount_mismatch` con solo 1/3 de su monto real) — `TransactionMatch.
  settlement` se queda como una sola fila representativa (compat con lo que
  ya consumía `difference-management`), pero el monto ya no depende de cuál
  fila sea. `DifferenceManagementService.candidatePool` también se corrigió
  para excluir del pool por `orderId` (no por el id de esa fila
  representativa) — si no, las otras liquidaciones de una orden ya
  "cuadrada" quedaban sueltas, disponibles para robárselas a otra orden.

### `group-by-tender-day.util.ts` — agregación para la tabla de página

Función pura nueva (`reconciliation-dashboard/data/`, mismo criterio que
`cross-match.util.ts`: sin estado, testeable aislada) que agrupa
`SaleTransaction[]`/`SettlementTransaction[]` (ya separados por tender
media, mismo shape que el mock) por `date + tenderMedia`, sumando montos.
`ReconciliationService.filteredItems` filtra sobre este resultado
(`TenderDaySummary[]`), no sobre `TransactionMatch[]` — el cruce por orden
(`crossMatchTransactions`) se sigue calculando ahí (`orderMatches`,
privado) pero SOLO como insumo para encontrar la orden puntual de
"Gestionar" dentro de un grupo, nunca para pintar los totales.

- **Status del grupo, misma regla que antes pero a nivel de suma**:
  `soldAmount`/`settledAmount` en 0-y-0 no ocurre (el grupo no existiría);
  vendido>0 y banco=0 → `sale_only`; banco>0 y vendido=0 → `settlement_only`;
  iguales → `matched`; distintos → `amount_mismatch`. Exactamente la misma
  fórmula que usaba `crossMatchTransactions` por orden, solo que ahora
  compara sumas de un día en vez de un solo par venta/liquidación.
- **"Gestionar" sigue siendo por ORDEN**, aunque la fila que lo dispara sea
  un total agrupado: `TenderDaySummary.actionableOrder` guarda la primera
  orden `sale_only`/`amount_mismatch` de `orderMatches` que cae en ese
  `date + tenderMedia` (`null` si el grupo ya está "Cruzado" o es
  `settlement_only` — esos dos no tienen nada que gestionar a mano, mismo
  criterio de siempre). `isActionable(group)` exige AMBOS: el status del
  grupo Y que exista `actionableOrder` — un grupo con errores que se
  cancelan entre sí (una venta sin liquidar + una liquidación huérfana que
  compensan el total) podría verse "Cruzado" en la suma sin que ninguna
  orden individual esté realmente resuelta; ese edge case queda sin botón
  antes que mostrar un "Gestionar" que aterrice en la orden equivocada.
- **Columna "Transacciones"** (`group.soldCount`): cuántas ventas POS entran
  en `soldAmount` ese día — la señal visual de que la fila es un total
  agrupado, no una orden suelta (antes existía una columna "Orden", ya no
  aplica al agruparse).

### Modal "Ver detalles" — título por medio de pago + fecha, tabla `.table-bleed`

El modal ya no se abre "por orden" (no tiene una sola orden que nombrar en
el título) — `modalTitle` (computed en `reconciliation-dashboard.ts`) arma
`"Transacciones bancarias — {medio} · {fecha}"` con formateo manual de la
fecha ISO (evita depender de un pipe dentro de un binding `[nzTitle]`). El
contenido sigue siendo SIEMPRE una tabla (`group.settlements`, ya no
necesita una función `bankTransactionsFor` — el grupo ya trae la lista).

- **Primer `nz-modal` declarativo con header propio** (antes solo se usaba
  `NzModalService.confirm()`, que ya tenía su bridge — ver "Puente
  ng-zorro-antd ↔ tokens"): `.ant-modal-header`/`-title`/`-close` traen
  fondo blanco y texto casi negro fijos en el CSS compilado de Ant, mismo
  gotcha de siempre — se agregaron sus propias entradas en `styles.scss`.
- **`border-radius: 8px !important` + `overflow: hidden`** en
  `.ant-modal-content` (Ant trae `2px` fijo, sin recorte) — mismo radius que
  el resto de contenedores flotantes de la app (ver "Patrón: card base");
  `overflow: hidden` para que el header y la tabla de dentro (sin su propio
  radius) queden recortados por la esquina en vez de sobresalir en las 4
  puntas.
- **Header SIN línea divisoria** (`.ant-modal-header { border-bottom: none
  !important }`) — el divisor visual entre título y contenido lo da el
  propio borde superior de la tabla de dentro, no una línea aparte del
  header.
- **Tabla del modal — "estilos globales de tabla", sin color en su header,
  borde superior tocando los bordes del modal**: un `nz-modal` no es una
  `nz-card`, así que no hereda `.table-card` (ver "Patrón: card de tabla")
  solo por vivir dentro de uno. Se puenteó `.ant-modal-body .ant-table-thead
  > tr > th` en `styles.scss` (fondo transparente + sin línea vertical,
  mismo tratamiento que `.table-card`) para que CUALQUIER tabla futura
  dentro de un modal lo herede igual, sin repetir esto por feature. El
  borde superior tocando los bordes del modal lo resuelve el `.html`
  envolviendo la tabla en `.table-bleed` (`shared/styles/_data-table.scss`)
  — el mismo padding de 24px que trae `.ant-modal-body` de fábrica es
  exactamente lo que ese partial ya asume, así que se reutiliza tal cual,
  sin una variante nueva.

### Simplificación a 3 estados + "Desconciliar"

La tabla de "Conciliación" pasó de mostrar los 4 valores de `MatchStatus` a
solo 3, con su propio tipo — `ReconciliationStatus` (`'conciliado' |
'desconciliado' | 'por_conciliar'`, `shared/models/reconciliation-item.model.ts`)
y su propio tag — `ReconciliationStatusTag`
(`shared/components/reconciliation-status-tag/`, mismo patrón que
`MatchStatusTag`/`SaleStatusTag`: un enum de estado nuevo no se resuelve
reutilizando el tag de otro dominio aunque coincidan en color). **`MatchStatus`
no desaparece** — sigue siendo el tipo real a nivel de ORDEN
(`cross-match.util.ts`, `difference-management`, `sale.reconciliationStatus`
en `sales-dashboard`); `ReconciliationStatus` es solo la vista agrupada por
día + medio de pago de *este* feature.

- **`desconciliado` cubre DOS causas de `MatchStatus`**: `amount_mismatch`
  (monto distinto) y `settlement_only` (liquidación bancaria sin venta) — a
  nivel de día+medio ambas son "esto no cuadra, hay que revisarlo", ver
  `statusFor()` en `group-by-tender-day.util.ts` (ya no compara contra 4
  casos, solo 3: vendido>0 y banco=0 → `por_conciliar`; iguales →
  `conciliado`; cualquier otro caso (banco>0 y vendido=0, o montos
  distintos) → `desconciliado`).
- **Acciones por estado** (columna "Acciones", mismo patrón de iconos +
  tooltip de siempre): `conciliado` → "Ver detalles" (ojo, sin cambios) +
  **"Desconciliar"** (icono círculo-tachado, `nzDanger` — mismo "semáforo"
  que Eliminar en `user-list`). `desconciliado`/`por_conciliar` →
  "Gestionar" (lápiz, sin cambios). `isActionable(group)` ahora depende
  SOLO del status (antes también exigía `group.actionableOrder !== null`) —
  un grupo "Desconciliado" a mano no tiene una orden con discrepancia real
  detrás, y aun así debe mostrar "Gestionar" según lo pedido.
- **`ReconciliationOverridesStore`** (`shared/data/reconciliation-overrides.store.ts`,
  `providedIn: 'root'`, mismo motivo que `ResolvedMatchesStore`: sobrevive
  la navegación aunque `ReconciliationService` sea por-ruta) — un Set de
  claves `tenderMedia|date` marcadas "Desconciliar" a mano. Se aplica en
  `ReconciliationService.dayGroups` DESPUÉS de aplicar `ResolvedMatchesStore`
  (dos pasadas de `.map()` encadenadas): primero un match confirmado en
  "Gestión de diferencias" puede volver `conciliado` a un grupo, y solo
  entonces se evalúa si ese grupo (conciliado por mock o por resolución
  manual, da igual) fue desconciliado a mano. No hay "volver a conciliar"
  todavía — no se pidió, y agregar un `resolve()` simétrico es directo si
  hace falta (mismo archivo, mismo patrón).
- **`resolveLink` con fallback, ya no depende de `actionableOrder`**: antes
  el link a "Gestión de diferencias" solo existía si `group.actionableOrder`
  no era null. Ahora, cuando es null (grupo "Desconciliado" a mano, o una
  anomalía `settlement_only` pura sin `sale_only`/`amount_mismatch` real en
  el grupo), cae a `group.settlements[0]?.orderId` — sigue siendo un
  `orderId` válido para la ruta, aunque `difference-management` no tenga
  nada accionable que ofrecerle. **Limitación conocida, deliberada**: en ese
  caso `difference-management` muestra su estado vacío existente ("Esta
  orden no requiere gestión de diferencias, o no existe") en vez de una
  pantalla de resolución funcional — extender `difference-management` para
  soportar "resolver una orden ya matched pero desconciliada a mano" (o una
  anomalía `settlement_only` sin venta) es trabajo pendiente, no se hizo
  aquí para no tocar a fondo ese feature de paso.

## Patrón: control de acceso por rol (pantallas exclusivas por módulo)

Hasta ahora `RoleId`/`PermissionKey`/`ROLES`/`PERMISSIONS` (user-management.model.ts)
eran un modelo de datos completo pero **decorativo** — se usaban para
asignar/editar roles y permisos en "Seguridad y acceso", pero nada en la app
los CONSULTABA para decidir qué pantallas mostrar. `authGuard` (único guard
que existía) solo verificaba "¿hay sesión?", no "¿puede ver ESTA ruta?". Este
patrón cierra ese hueco.

1. **4 roles, cada uno dueño de UN módulo completo** (reemplazan al set
   anterior — admin/supervisor/analista/auditor, con permisos superpuestos
   dentro de un mismo dominio de conciliación): `superadmin`
   (Superadministrador, todo), `admin` (Administrador, EXCLUSIVO a
   Administración de usuarios), `contabilidad` (Contabilidad, EXCLUSIVO a
   Resumen de venta), `tesoreria` (Tesorería, EXCLUSIVO a Conciliación
   bancaria). `PERMISSIONS` no cambió de claves, solo de `group` — ahora
   nombra la PANTALLA a la que pertenece cada permiso ("Resumen de venta"/
   "Conciliación bancaria"/"Administración de usuarios", antes buckets
   genéricos "Consulta/Operación/Administración") para que el grid de
   "Permisos" en `user-detail` se lea directo: cada columna = un módulo = lo
   que un rol de este set puede tocar.
2. **`AccessControlService`** (`features/auth/data/access-control.service.ts`)
   resuelve QUÉ puede ver la sesión — vive SEPARADO de `AuthService` a
   propósito: `AuthService` debe seguir siendo "tonto" (solo sabe quién
   inició sesión, `AuthUser` sin roles ni permisos, ver "Patrón: módulo de
   administración" más arriba sobre `appUserId`); y como
   `UserManagementService` YA depende de `AuthService` (para `actorName` en
   auditoría), si `AuthService` dependiera de vuelta de
   `UserManagementService` sería circular. `AccessControlService` vive
   "por encima" de ambos: resuelve `AppUser` vía `appUserId` (mismo cómputo
   que antes vivía duplicado en `Header.currentAppUser` — ahora `Header` solo
   delega) y expone `hasPermission(key)` leyendo `AppUser.permissions` — el
   set EFECTIVO, no `defaultPermissionsForRoles(roleIds)`, porque un admin
   puede haber ajustado permisos por usuario a mano (ver "Seguridad y
   acceso") y la sesión debe respetar esa personalización.
3. **`permissionGuard`** (`features/auth/data/permission.guard.ts`) — un
   `CanActivateFn` genérico que lee `route.data['permission']` (un
   `PermissionKey`) y compara contra `AccessControlService.hasPermission()`.
   Se declara por RUTA HIJA en `app.routes.ts` (`dashboard` →
   `view_dashboard`, `conciliacion` y su ruta de detalle →
   `view_reconciliation`, `usuarios`/`usuarios/:userId`/
   `usuarios/auditoria` → `manage_users`) — a diferencia de `authGuard`
   (aplicado UNA VEZ en el `Shell` padre, protege todo el árbol como bloque),
   este necesita ir en cada hija porque cada una requiere un permiso
   DISTINTO. `perfil` no declara `data.permission` — el propio perfil es
   visible para cualquier autenticado, sin importar el rol. Sin el permiso:
   no bloquea en seco, redirige a `AccessControlService.homeRoute()` (la
   PRIMERA pantalla que la sesión sí puede ver, orden fijo: dashboard →
   conciliación → usuarios) — mismo criterio que `authGuard` redirigiendo a
   `/login` en vez de solo devolver `false`.
4. **`redirectTo: 'dashboard'` en la ruta vacía se queda ESTÁTICO** — no se
   volvió una función que calcule el home real de la sesión. Si el usuario
   no puede ver `/dashboard`, el propio `permissionGuard` de ESA ruta lo
   rebota a su `homeRoute()` real: un hop extra (`''` → `dashboard` →
   `homeRoute()`), pero sin duplicar la lógica de "primera pantalla
   accesible" en dos lugares. `login.ts` sí navega directo a
   `access.homeRoute()` tras un login exitoso (ya no `/dashboard` fijo) para
   no pagar ese hop en el caso más común.
5. **Menu lateral (`core/layout/menu`) filtra sus 3 links por permiso**:
   cada `<a>` de `menu.html` quedó envuelto en `@if
   (access.hasPermission('view_dashboard'|'view_reconciliation'|'manage_users'))`
   — antes los 3 se mostraban a cualquier logeado sin importar su rol. Mismo
   criterio aplicado a la búsqueda de pantallas del Header
   (`header-search.util.ts`): `SearchablePage` ahora declara un `permission?`
   opcional (sin él, visible para cualquiera — hoy solo "Perfil"), y
   `Header.results` filtra `SEARCHABLE_PAGES` por permiso ANTES de buscar por
   texto — ya no hay resultados de búsqueda que lleven a una pantalla que el
   guard va a rebotar de todas formas.
6. **Una cuenta de demo por rol** (`features/auth/data/auth-mock.data.ts`) —
   antes 2 cuentas (`admin`/`analista`) sin relación con los roles nuevos;
   ahora 4, una tomada de `MOCK_USERS` (user-management) por cada rol:
   `superadmin` (`u0001`), `administrador` (`u0006`), `contabilidad`
   (`u0018`), `tesoreria` (`u0011`) — así se puede entrar con cada rol y
   comprobar en vivo que cada uno ve solo su módulo. Las 4 se listan también
   en `login.html` ("Cuentas de demo", reemplazó el hint de una sola línea
   "Demo: admin / ...") para poder probarlas sin abrir el mock.
7. **Los 25 usuarios de `MOCK_USERS` se reasignaron a los 4 roles nuevos**
   por su `area`/`jobTitle` existente (no al azar): `area === 'Contabilidad'`
   → rol `contabilidad`; el resto de analistas/supervisores (Conciliación
   Bancaria, Tesorería, y los "Supervisor de Conciliación" de Sistemas) →
   `tesoreria`; los antiguos `auditor` (Auditoría Interna/Cumplimiento) →
   `admin`; el único `admin` antiguo (Administrador de Plataforma) →
   `superadmin`. `jobTitle`/`department`/`area` NO se reescribieron — son
   datos organizacionales independientes del rol de acceso al sistema (un
   "Auditor de Procesos" puede perfectamente tener hoy el rol `admin`).
8. **Gotcha evitado a propósito**: `AccessControlService` NUNCA debe
   importarse desde `AuthService` (dependencia circular vía
   `UserManagementService`, que ya importa `AuthService`) ni desde
   `UserManagementService` (mismo problema, en el otro sentido). Cualquier
   lógica que necesite cruzar sesión + registro completo (`AppUser`) va en
   `AccessControlService` o en el componente consumidor — nunca empujada
   "hacia abajo" a `AuthService` o `UserManagementService` para "estar más
   cerca de los datos".

## Patrón: importar movimientos bancarios (carga masiva, no por orden)

> **Retirado de `/conciliacion`**: el botón "Importar" y su modal se
> reemplazaron por "Nueva conciliación" (ver "Patrón: conciliaciones…"). Siguen
> en el repo, sin referencias desde la pantalla, `bank-import.util.ts` (parser
> y simulación de rechazo) y `bank-accounts.mock-data.ts` (cuentas
> colombianas), por si la importación de archivos bancarios vuelve en la
> comparativa; `_import-dropzone.scss` sigue en uso por `difference-management`.

Botón "Importar" en `reconciliation-dashboard`, arriba de la tabla y
alineado a la derecha (`.dashboard__actions`) — icono + label centrados
como una sola unidad (`.dashboard__import-btn`), distinto de una acción de
fila: no pertenece a ninguna orden puntual, es una carga masiva de un
estado de cuenta bancario completo.

- **Dos selectores independientes**: "Medio de pago" (mismo catálogo de
  siempre, `TenderMedia`) y "Cuenta bancaria" — catálogo nuevo,
  `BankAccount` (`reconciliation-dashboard/data/bank-accounts.mock-data.ts`),
  bancos colombianos (Bancolombia, Davivienda, Banco de Bogotá, BBVA
  Colombia, Nequi) porque la app está pensada para conciliaciones en
  Colombia — no se cruzan entre sí (una cuenta cualquiera puede recibir
  liquidaciones de cualquier medio de pago).
- **Botón de importación de archivo reutilizado, no reinventado**:
  `.import-dropzone`/`.import-dropzone-row` se promovieron de
  `difference-management` ("Importar CSV") a
  `shared/styles/_import-dropzone.scss` al aparecer este segundo consumidor
  — mismo criterio de siempre (ver "Estructura de carpetas"). Único agregado
  nuevo: un estado `:disabled` (primer consumidor que lo necesita — el
  import de un archivo bancario exige elegir antes medio de pago + cuenta;
  `difference-management` lo deja disponible siempre, así que no le cambia
  nada). Acepta `.csv`/`.txt` (`difference-management` solo aceptaba `.csv`).
- **Simulación de backend, `IMPORT_SIMULATED_DELAY_MS` (1.8s)**:
  `onImportFileSelected` en `reconciliation-dashboard.ts` lee el archivo con
  `FileReader` y espera con `setTimeout(…, IMPORT_SIMULATED_DELAY_MS)` antes
  de resolver — mismo espíritu que el resto del mock ("no hay backend
  todavía"), aquí explícito y deliberadamente perceptible (subido desde
  500ms) para que el estado de carga se alcance a leer.
- **Estado de carga**: mientras `importing()` es `true`, el icono del botón
  de importación cambia a un spinner (`.import-dropzone__spinner`, SVG
  inline con `@keyframes` — mismo criterio de iconografía del proyecto,
  nunca un `nz-spin`/librería para no puentear un componente nuevo por un
  solo consumidor) y el texto pasa a "Conectando con el banco…"; ambos
  selectores (`[nzDisabled]="importing()"`) y el propio botón se
  deshabilitan para que no se pueda disparar un segundo import superpuesto.
- **Nombre del archivo elegido**, debajo del label del botón
  (`selectedFileName`, `.import-dropzone__filename`) — se fija apenas se
  elige el archivo (antes de simular la llamada) y se conserva mientras el
  modal siga abierto, incluida la transición a "Conectando…"; se limpia en
  `closeImportModal()`.
- **`console.log` de lo que el parser obtiene del archivo**: un solo
  `parseBankImportFile(text)` por intento (no uno distinto por función) —
  se loguea tal cual (archivo, medio de pago, cuenta, número de intento,
  filas parseadas, errores de formato) y ESE MISMO resultado se reutiliza
  para el resumen/rechazo de abajo, en vez de volver a leer/parsear el
  archivo dos veces. Por eso `summarizeBankImport`/`simulateBankImportRejection`
  en `bank-import.util.ts` reciben un `BankImportParseResult` ya calculado,
  no el texto crudo.
- **Resultado — icono + valor + label, apilados y centrados** (`.import-result`,
  `.import-result__item`): a diferencia de `.summary-strip` (horizontal, con
  divisores — ya no se usa aquí), cada uno de los 3 números es su propia
  columna con un icono arriba, el número al centro y la etiqueta abajo,
  todo centrado. **Color = el mismo que usan los `*StatusTag`**
  (`--color-tag-success-fg`/`-warning-fg`/`-error-fg`, ver "Colores de tag"
  arriba) — no los semánticos de relleno sólido — para que
  incorporados/duplicados/con error se lean con la MISMA paleta que ya
  asocia el usuario a "Conciliado"/"Por conciliar"/"Desconciliado" en la
  tabla. `bank-import.util.ts` (parser propio, mismo formato
  `referencia,descripcion,monto,fecha` que `csv-import.util.ts` pero SIN
  atar el resultado a una orden — aquí no hay filas seleccionables, solo un
  resumen) clasifica "duplicado" contra las referencias que YA existen en
  `MOCK_SETTLEMENTS` del medio de pago elegido — anclado a data real de la
  app, no un número inventado. **El archivo importado nunca se inyecta de
  vuelta** a `MOCK_SALES`/`MOCK_SETTLEMENTS` ni recalcula la tabla — es un
  resumen de la carga, no una fuente nueva de datos (deliberado, fuera de
  alcance de lo pedido).
- **Segundo intento en adelante → rechazo simulado, no el resumen**: un
  contador `importAttempts` privado en el componente (se reinicia si se
  navega fuera de `/conciliacion` y se vuelve — no es una persistencia real
  entre sesiones, mismo criterio que `ReconciliationOverridesStore` pero sin
  necesitar sobrevivir la navegación). `simulateBankImportRejection` en
  `bank-import.util.ts` es INCONDICIONAL a partir del 2do intento — no
  depende de que el archivo esté realmente mal formado: si el parser
  encuentra un error real lo usa (más creíble), si no, sintetiza uno sobre
  la última línea CON DATOS del archivo (`parsed.rows.at(-1)`, ya no cuenta
  líneas del texto crudo — no hace falta, el `parsed` ya trae esa
  información). Se muestra con `nz-alert` (`nzType="error"`), formato
  "Línea N: motivo".

## Patrón: refresh token de un solo uso + cambio obligatorio de contraseña + bloqueo por intentos fallidos

Tres features de sesión, las tres dadas por contrato del backend (así llegan
los datos/reglas, no son decisiones de este frontend). Las dos primeras se
diseñaron sobre la especificación verbal del backend; la tercera se agregó
después, al validar el diseño contra el contrato REAL y ya probado
(`Auth_Service_Endpoints.pdf`, Coctel del Mar — Auth Service, endpoints y
ejemplos reales contra Postgres) — ese mismo documento confirmó que el
diseño de refreshToken/mustChangePassword ya construido coincidía punto por
punto con el backend real, y reveló el bloqueo como la brecha funcional más
concreta (HTTP 423, no estaba implementado en absoluto).

> "Cada vez que usas el refreshToken para pedir un accessToken nuevo,
> también te mando un refreshToken nuevo, y el anterior queda invalidado de
> inmediato (de un solo uso)."
>
> `mustChangePassword`: booleano que activa el cambio obligatorio de
> contraseña en el primer inicio de sesión.
>
> "Usuario bloqueado (5 intentos fallidos)" → HTTP 423 → "Usuario bloqueado
> por intentos fallidos. Contacte al administrador."

### RefreshToken (rotación de un solo uso)

`AuthService` (`features/auth/data/auth.service.ts`) pasó de guardar solo
`AuthUser` a guardar una `AuthSession` completa (`user` + `accessToken` +
`refreshToken` + `accessTokenExpiresAt`), persistida igual que antes en
`sessionStorage`. `features/auth/data/mock-token.util.ts` (`issueMockTokenPair`)
simula al backend emitiendo el par — un contador + sufijo aleatorio, para que
cada emisión sea distinta y la comparación de "¿es este el vigente?" (abajo)
tenga sentido.

1. **`ACCESS_TOKEN_TTL_MS` corto a propósito** (45s, no minutos como sería
   real) — para poder OBSERVAR la rotación automática en una sesión de
   prueba normal sin esperar. `REFRESH_MARGIN_MS` (8s) dispara la renovación
   ANTES de que expire, no exactamente al vencer — mismo margen que usaría
   un interceptor HTTP real.
2. **Un solo `setTimeout` recursivo** (`scheduleRefresh`/`clearRefreshTimer`
   en `AuthService`) — se reprograma a sí mismo en cada `setSession`
   (login, refresh) y se limpia en `logout`. Lee la sesión FRESCA al
   disparar (`this.session()`, no un valor capturado al programar) para no
   depender de que solo exista un timer vivo a la vez, aunque en la
   práctica siempre es así.
3. **`refreshAccessToken(presentedRefreshToken)` valida contra el vigente,
   no "siempre rota"**: si el token presentado NO coincide con
   `session().refreshToken`, es un reuso de uno ya invalidado por una
   rotación anterior — un backend real trataría eso como señal de robo de
   token y cerraría la sesión POR COMPLETO (`logout()`), no solo rechazaría
   esa llamada; mismo criterio aquí. El propio timer automático pasa por
   este MISMO método (con el token vigente) — un solo camino de código para
   "renovar", nunca una implementación separada para el caso automático vs.
   uno manual/futuro (p. ej. un interceptor HTTP en un 401).
4. **El `refreshToken` nunca sale de `AuthService`** — no hay getter
   público para él (a diferencia de `accessToken`, sí expuesto en
   `computed`, para el día que exista un interceptor que necesite mandar
   `Authorization: Bearer <token>`). Nada fuera de este service debe
   presentarlo directamente; mismo espíritu que un refreshToken real
   viviendo en una cookie httpOnly que el JS de la página no puede leer.
5. **`changePassword(currentPassword, newPassword)` vive en `AuthService`**
   (no en `UserManagementService`) porque verifica/actualiza la MISMA lista
   (`MOCK_USERS` de `auth-mock.data.ts`) que `login()` ya usa como fuente de
   verdad de credenciales — mutación en el propio registro, mismo criterio
   mock que el resto de la app (p. ej. `AuthService` ya mutaba sesión antes).
   No toca `mustChangePassword` (ver abajo, por qué).

### Cambio obligatorio de contraseña

`mustChangePassword: boolean` vive en `AppUser` (`user-management.model.ts`),
NO en `AuthUser`/`AuthSession` (`features/auth`) — aunque a primera vista
parece "dato de sesión", es en realidad un ATRIBUTO DE SEGURIDAD del
usuario, igual que `twoFactorEnabled`/`emailVerified`/`failedLoginAttempts`
(mismo bloque de `AppUser`, ver "Seguridad y acceso" en `user-detail`), y
`AuthService` debe seguir siendo "tonto" (ver "Patrón: control de acceso por
rol" arriba) — no puede conocer `AppUser` sin arriesgar la dependencia
circular que esa sección ya documentó.

1. **`AccessControlService.mustChangePassword`** (computed, mismo patrón que
   `hasPermission`/`homeRoute`) resuelve el cruce sesión+registro — es la
   ÚNICA fuente que tanto los guards como `login.ts`/`ChangePassword`
   consultan, nunca leen `AppUser.mustChangePassword` directo.
2. **Dos guards, uno por sentido** (mismo criterio que
   `authGuard`/`permissionGuard`, cada uno resuelve una dirección):
   - `authGuard` (Shell, protege TODO lo de adentro): si
     `access.mustChangePassword()`, redirige a `/cambiar-password` ANTES de
     evaluar nada más — ni siquiera llega a que corra el `permissionGuard`
     de la ruta hija (Angular evalúa guards de afuera hacia adentro), así
     que el cambio obligatorio bloquea CUALQUIER pantalla, sin importar el
     permiso que tenga el rol.
   - `mustChangePasswordGuard` (`features/auth/data/must-change-password.guard.ts`,
     solo en la ruta `/cambiar-password`): si NO hace falta, rebota a
     `access.homeRoute()` — nadie debería poder visitarla por curiosidad ni
     quedarse ahí tras completar el cambio.
   Sin loop entre los dos: `/cambiar-password` vive FUERA del árbol de
   `Shell` (ver siguiente punto), así que `authGuard` nunca se evalúa al
   navegar hacia ella.
3. **`/cambiar-password` fuera de Shell** (`app.routes.ts`, sibling de
   `/login`, no child) — mismo criterio que login: es un paso de la puerta
   de entrada, no una pantalla del menú; nadie debería ver header/menú
   mientras esta obligación siga pendiente. `ChangePassword` (componente)
   reutiliza los tokens/patrón visual de `login.scss` pero NO su layout de
   dos paneles — una sola card centrada (`change-password.scss`), porque no
   es la bienvenida a la app, es un paso intermedio obligatorio de una sola
   tarea.
4. **`login.ts` resuelve el destino post-login en el propio componente**,
   no delega solo en el guard: `mustChangePassword` → `/cambiar-password`
   directo; si no, `access.homeRoute()` — mismo "evitar el hop extra"  que
   ya se documentó para `homeRoute()` en "Patrón: control de acceso por
   rol" (el guard igual lo haría cumplir si se saltara este chequeo, pero
   resolverlo aquí evita el viaje redondo en el caso más común).
5. **Validación cruzada de campos con `nzErrorTip`: un gotcha real** —
   `ChangePassword.form` NO usa un validator de GRUPO
   (`fb.group(..., { validators: [...] })`) para "nueva ≠ actual" y
   "confirmar == nueva". `nz-form-control`/`nzErrorTip` solo miran el
   estado del control INDIVIDUAL que envuelven (vía `NzFormStatusService`,
   atado al `NgControl` descendiente) — un validator de grupo deja
   `form.invalid` en `true` (el botón sí se deshabilita correctamente) pero
   NUNCA marca inválido al control hijo, así que el mensaje de error jamás
   llega a mostrarse aunque la lógica sea correcta. La solución: los
   validators se agregan en el CONSTRUCTOR (después de que `this.form`
   exista) directo al control DEPENDIENTE (`newPassword.addValidators(...)`
   comparando contra `currentPassword`; `confirmPassword.addValidators(...)`
   comparando contra `newPassword`), más una suscripción a
   `valueChanges` del control del que depende cada uno para forzar
   `updateValueAndValidity()` — sin eso, escribir en `currentPassword` no
   re-evalúa la validez de `newPassword` (Angular solo revalida un control
   cuando SU PROPIO valor cambia). Aplicar este mismo patrón para
   cualquier validación cruzada futura que necesite mostrarse con
   `nzErrorTip` — nunca un validator de grupo si el mensaje debe aparecer
   junto a un campo puntual.
6. **`resetPassword`/`createUser` (`UserManagementService`) ponen
   `mustChangePassword: true`** — una cuenta nueva o una contraseña
   restablecida por un admin SIEMPRE fuerza el cambio en el siguiente
   login, no es exclusivo del mock de demo de abajo.
   `clearMustChangePassword(userId)` (nuevo método, sin entrada de
   auditoría propia: el evento que importa, "Contraseña restablecida", ya
   quedó registrado cuando se ORIGINÓ la obligación) la apaga tras un
   cambio exitoso.
7. **Una sola cuenta demo con el flag activo**: `u0018` (Gabriela Vargas,
   cuenta `contabilidad`) — ver `user-management-mock.data.ts`, el
   `.map()` que construye `MOCK_USERS` desde `MOCK_USERS_SEED` lo defaultea
   a `false` para las 25 y lo prende SOLO para esa. `login.html` la marca
   con "(pide cambiar contraseña)" en "Cuentas de demo" para que quien
   pruebe la app sepa qué esperar sin tener que abrir el mock.

### Bloqueo automático por intentos fallidos

`AppUser.failedLoginAttempts`/`status: 'blocked'` ya existían como DATOS
(incluso con usuarios mock sembrados a mitad de camino, p. ej. `u0016` con
`failedLoginAttempts: 5`) desde antes de este cambio, pero nada en el login
los leía ni los incrementaba — la brecha que reveló validar contra
`Auth_Service_Endpoints.pdf`. `MAX_FAILED_LOGIN_ATTEMPTS` (`user-management.model.ts`,
= 5) es el único número nuevo.

1. **La orquestación vive en `Login` (componente), no en `AuthService` ni
   en `UserManagementService` solos** — mismo criterio que
   `ChangePassword` (ver arriba): la operación cruza las dos fuentes
   (credenciales en `AuthService`, contador/estado en `AppUser`) y ninguna
   de las dos puede depender de la otra (`AuthService` sigue "tonto"), así
   que quien las cruza es el componente que ya inyecta ambas.
   `AuthService.findAppUserIdForUsername(username)` (nuevo, sin
   contraseña) resuelve el `appUserId` ANTES de intentar el login — hace
   falta conocerlo tanto si el login falla (a quién sumarle el intento)
   como si ni siquiera se intenta (cuenta ya bloqueada).
2. **El bloqueo es de CUENTA, no de intento** — igual que el backend real:
   una cuenta con `status === 'blocked'` se rechaza ANTES de verificar la
   contraseña (`Login.onSubmit`, primer chequeo), así que ni siquiera la
   contraseña CORRECTA entra mientras siga bloqueada. Verificado a mano:
   tras el 5° intento fallido, el 6° intento con la contraseña BUENA sigue
   mostrando "Usuario bloqueado...".
3. **`UserManagementService.recordFailedLogin`/`clearFailedLogins`** —
   simétricos a como ya funcionaba `resetPassword` (que también limpia el
   contador). `recordFailedLogin` no hace nada si la cuenta YA está
   bloqueada (no tiene sentido seguir sumando), y solo agrega entrada de
   auditoría (`'blocked'`, `actorName: 'Sistema'` — nadie con sesión
   causó esto) cuando el intento ES el que cruza el umbral, no en cada
   intento fallido individual (eso sería ruido en el historial).
   `clearFailedLogins` no tiene entrada propia: un login correcto no es un
   evento de seguridad que reportar.
4. **`resetPassword` ahora TAMBIÉN reactiva la cuenta si estaba bloqueada
   por intentos** — antes solo limpiaba el contador, dejando `status`
   intacto; con el bloqueo automático agregado, eso habría dejado sin
   forma de recuperar una cuenta bloqueada más que el control manual de
   "Estado de la cuenta". Ojo: NO reactiva una cuenta `inactive` (decisión
   administrativa aparte, sin relación con intentos fallidos) — el `? :`
   en `resetPassword` compara explícitamente contra `'blocked'`, no
   "cualquier estado distinto de activo".
5. **Copys alineados TEXTUAL con el PDF** (`login.ts`,
   `INVALID_CREDENTIALS_MESSAGE`/`BLOCKED_MESSAGE`) — "Usuario o contraseña
   inválidos." / "Usuario bloqueado por intentos fallidos. Contacte al
   administrador.", no una paráfrasis propia. El día que esto se conecte al
   backend real, la UI ya muestra las mismas palabras que verá cualquiera
   probando la API directo.
6. **Fuera de alcance a propósito** (se validó contra el PDF pero no se
   construyó): distinguir "refresh token inválido/expirado" de "reutilizado"
   con mensajes propios (nuestro mock no modela una expiración de
   refreshToken separada de la rotación — ver sección de arriba, sigue
   siendo la misma decisión) y notificar proactivamente al usuario si un
   refresh en segundo plano fuerza un logout (hoy es silencioso, se
   resuelve solo en el siguiente intento de navegación vía `authGuard`) —
   ninguna de las dos tiene hoy un disparador real dentro de la app (no
   hay interceptor HTTP todavía), así que se documentan como huecos
   conocidos en vez de construir infraestructura para un caso que nada
   dispara aún.

### Actualización: login apuntado al backend real (coctel-del-mar)

Todo lo de arriba describía el mock; esta sección documenta qué cambió al
conectar `AuthService` al `auth-service` real de "coctel-del-mar"
(login/refresh/logout/change-password), NO una reescritura del patrón —
los guards, `AccessControlService.mustChangePassword`/`homeRoute`, y el
resto de esta sección siguen vigentes tal cual.

1. **`AuthService.login()`/`refreshAccessToken()`/`logout()`/`changePassword()`
   ahora llaman al backend real** (`POST {environment.apiUrl}/auth/...`,
   ver `features/auth/data/auth.service.ts`) en vez de mutar un arreglo en
   memoria. `features/auth/data/mock-token.util.ts` y
   `features/auth/data/auth-mock.data.ts` (`MOCK_USERS`, credenciales) se
   ELIMINARON — el comentario que tenían literalmente decía "el día que
   exista backend, esta lista desaparece".
2. **`environment.apiUrl` es `''` a propósito, no la URL del gateway** — las
   llamadas van a rutas relativas (`/auth/login`, etc.) que `ng serve`
   reenvía al gateway vía `proxy.conf.json` (`/auth`, `/users` →
   `http://localhost:8082` en este entorno local — remapeado desde el 8080
   por defecto de coctel-del-mar, ya ocupado por otro proyecto en esta
   máquina; ver el comentario en `docker-compose.yml` de ese repo). El
   gateway de coctel-del-mar no tiene CORS configurado; el proxy evita el
   problema por completo (mismo origen desde el navegador) sin tocar ese
   repo. En producción, `apiUrl` pasaría a ser el origen real del gateway o
   la app se serviría tras un reverse proxy en el mismo origen — mismo
   criterio.
3. **`AuthService.login()` YA NO arma la sesión directo** — devuelve un
   `Observable<LoginResult>` (email/displayName/mustChangePassword/tokens
   del backend, sin `appUserId` todavía) y expone `completeLogin(result,
   appUserId)` como segundo paso. Sigue sin poder depender de
   `UserManagementService` (misma dependencia circular de siempre, ver
   "Patrón: control de acceso por rol"), así que **`Login.onSubmit` (el
   componente, no el service) resuelve `appUserId` vía el NUEVO
   `UserManagementService.findUserByEmail(result.email)`** antes de llamar
   `completeLogin` — reemplaza a `findAppUserIdForUsername`, que buscaba en
   la lista de credenciales ahora eliminada. Solo las cuentas de demo cuyo
   `email` coincide con lo sembrado en la base de coctel-del-mar quedan
   vinculadas a un `AppUser`; el resto se autentica igual mas sin
   nombre/foto/permisos derivados de `user-management` (no existe todavía
   un backend de administración de usuarios que comparta el mismo
   registro).
4. **`mustChangePassword` ahora tiene DOS fuentes, no una** —
   `AccessControlService.mustChangePassword` hace OR entre
   `currentAppUser()?.mustChangePassword` (el `AppUser` mock, cuando hay
   match) y `auth.currentUser()?.mustChangePasswordHint` (nuevo campo en
   `AuthUser`, copiado tal cual de `UserSummaryDto.mustChangePassword` en
   cada login) — una cuenta real SIN match en el mock (p. ej. el admin
   sembrado por `AdminUserSeeder`, `admin@cocteldelmar.local`) sigue
   forzando el cambio de contraseña correctamente gracias a la segunda
   fuente. `AuthService.changePassword()` apaga `mustChangePasswordHint` en
   la sesión al confirmar el backend, simétrico a como
   `UserManagementService.clearMustChangePassword` ya apagaba la del mock.
5. **Bloqueo por intentos fallidos: ya NO hay chequeo/contador local en
   `Login`** — el backend real es quien cuenta los intentos y devuelve HTTP
   423 (`AccountLockedException`, ver `GlobalExceptionHandler` en
   auth-service); `AppUser.failedLoginAttempts`/`recordFailedLogin`/
   `clearFailedLogins` (`UserManagementService`) se QUEDAN (siguen
   existiendo como datos/acciones de "Seguridad y acceso" en
   `user-detail`), pero `Login.onSubmit` ya no los llama — hubiera sido un
   segundo contador desincronizado del real. 401/423 del backend se
   traducen a `INVALID_CREDENTIALS_MESSAGE`/`BLOCKED_MESSAGE` (mismos
   textos que antes, ahora sí alineados con el backend real, no una
   simulación); un error de red/conexión (status 0, p. ej. el stack de
   Docker no está levantado) muestra un mensaje aparte, no "usuario
   inválido".
6. **`UserSummaryDto.permissions` del backend real NO se usa (actualizado
   más abajo)** — en su momento el catálogo de permisos
   (`app_permission`/`app_role_permission`) no tenía filas sembradas en
   ningún backend probado, así que esa lista siempre llegaba vacía.
   `UserSummaryDto.roles` SÍ se usa — ver siguiente actualización. **Esto
   cambió**: coctel_midd sembró ese catálogo citando el PDF de permisos de
   este mismo frontend — ver "Actualización: endpoints de administración de
   usuarios + manejo de errores" más abajo, punto sobre `UserSummaryDto`.

### Actualización: unificación de roles con el backend real

`RoleId` (`user-management.model.ts`) dejó de ser un vocabulario inventado
por este frontend (`superadmin`/`admin`/`contabilidad`/`tesoreria`) y pasó a
ser EXACTAMENTE los códigos que siembra el backend real (`app_role.code`,
ver `V1__init_schema.sql`/`V2__auth_schema.sql` de coctel-del-mar/coctel_midd):
`'ADMIN' | 'ALTAS' | 'CONTABILIDAD' | 'TESORERIA' | 'COSTOS'`. Motivo: antes
de esto, CUALQUIER cuenta autenticada por el backend real que no tuviera un
`AppUser` mock vinculado por email (ver `UserManagementService.findUserByEmail`)
quedaba con `permissions: []` — sin acceso a ninguna pantalla — porque no
había forma de traducir su rol real a algo que este frontend reconociera.

1. **Mapeo 1:1, no una traducción con lógica propia** — `admin` (frontend
   viejo, "Administrador — solo Administración de usuarios") pasó a
   `ALTAS` (backend, "Encargado de altas de usuarios") por ser la
   descripción más cercana; `superadmin` pasó a `ADMIN`. `contabilidad`/
   `tesoreria` ya coincidían en significado, solo cambiaron de
   mayúsculas/minúsculas. `COSTOS` (quinto rol del backend, sin
   equivalente previo) se agregó a `ROLES` con `defaultPermissions: []` a
   propósito — no se inventó a qué pantalla debería dar acceso; una cuenta
   solo-`COSTOS` se autentica igual, pero `homeRoute()` la manda a
   `/login` por falta de permisos, mismo criterio que cualquier cuenta sin
   permisos reconocidos.
2. **`AuthUser.roles` (nuevo campo, `AuthService`)** — copia tal cual
   `UserSummaryDto.roles` de la respuesta de `/auth/login`, cast a
   `RoleId[]` sin validar en runtime (si el backend agrega un código nuevo
   que este frontend no conoce, simplemente no aporta permisos, ver
   `defaultPermissionsForRoles`).
3. **`AccessControlService.permissions` ahora tiene DOS fuentes** (antes
   una sola, el `AppUser` mock): si hay `currentAppUser()` vinculado (match
   por email), se usa su `permissions` EFECTIVO tal cual (respeta ajustes
   manuales de un admin, ver "Seguridad y acceso" en user-detail); si NO
   hay match, se calculan los defaults del rol real
   (`defaultPermissionsForRoles(auth.currentUser()?.roles)`). Esto es lo
   que ahora permite que CUALQUIER cuenta del backend real (no solo las 4
   de demo con email coincidente) aterrice en la pantalla correcta según su
   rol real, sin necesitar un registro en el mock de `user-management`.
4. **Las 25 filas de `user-management-mock.data.ts` se renombraron** —
   mismo `roleIds` semántico, nuevo código (`superadmin`→`ADMIN`,
   `admin`→`ALTAS`, `contabilidad`→`CONTABILIDAD`, `tesoreria`→`TESORERIA`).
   Ninguna fila usa `COSTOS` (no había equivalente en el set anterior).
5. **Las 4 cuentas demo del login mock (rama feature/header-layout-component,
   `auth-mock.data.ts`, ya eliminado) se sembraron en el backend real** vía
   SQL directo contra el contenedor de Postgres corriendo (`crypt()`+
   `gen_salt('bf')` para el hash bcrypt) — NUNCA como archivo/migración en
   el repo del backend, para no modificarlo: `admin@conciliacion.mx` /
   `Conciliacion2026` (ADMIN), `carlos.medina@conciliacion.mx` /
   `Administrador2026` (ALTAS), `roberto.sanchez@conciliacion.mx` /
   `Tesoreria2026` (TESORERIA), `gabriela.vargas@conciliacion.mx` /
   `Contabilidad2026` (CONTABILIDAD, con `mustChangePassword: true` — la
   misma que ya lo tenía en el mock). Es un dato de RUNTIME del contenedor
   Postgres (se pierde si se hace `docker compose down -v`), no algo que
   viva en ningún repo — hay que re-ejecutar el script si el volumen se
   recrea.

### Actualización: desbloqueo de cuenta + catálogos reales de subsidiaria/ubicación

Dos piezas nuevas del backend real conectadas al frontend — cambio de
backend a "coctel_midd" (rama `feature/login`, sucesor de coctel-del-mar,
mismo contrato): el endpoint de desbloqueo (`PATCH /users/{id}/unlock`,
CU6 paso 5) y las listas `subsidiarias`/`ubicaciones` que ya venían en
`UserSummaryDto` pero no se usaban (ver punto 6 de la actualización
anterior).

**Desbloqueo de cuenta**

1. **`AuthService.unlockUser(backendUserId)`** — `PATCH /users/{id}/unlock`
   con `Authorization: Bearer <accessToken>`, requiere que la sesión activa
   tenga rol `ADMIN` o `ALTAS` (`SecurityConfig.hasAnyRole` en el
   auth-service real; 403 si no alcanza). `backendUserId` es el id NUMÉRICO
   del `app_user` real, no ningún id de este frontend — ver siguiente punto.
2. **`AppUser.backendUserId`** (nuevo campo, `user-management.model.ts`) —
   puente hacia el `app_user.id` real, solo para las 4 cuentas demo
   sembradas en el backend (ver `BACKEND_USER_ID` en
   `user-management-mock.data.ts`); `null` para el resto. Sin este puente
   no hay forma de saber a qué cuenta REAL corresponde un registro de este
   mock — no existe un `GET /users` que permita resolverlo al vuelo.
3. **"Desbloquear cuenta" (`UserDetail`, sección "Cuenta") es un botón
   APARTE del chip "Estado"** — a propósito, NO condicionado a que
   `u.status === 'blocked'`: ese `status` es del registro MOCK y ya no
   refleja el bloqueo real desde que el login dejó de simular intentos
   fallidos localmente (ver actualización anterior, punto 5); el backend no
   expone un `GET` para consultar si una cuenta real sigue bloqueada, solo
   el propio `PATCH` para desbloquearla. El botón solo aparece cuando
   `u.backendUserId` no es `null`.
4. **Probado end-to-end por la UI real** (no solo por API): formulario de
   login con la contraseña incorrecta 5 veces seguidas sobre una cuenta
   demo → "Usuario bloqueado por intentos fallidos" (423 real); login como
   `admin@conciliacion.mx` (rol `ADMIN`) → `UserDetail` de la cuenta
   bloqueada → "Desbloquear cuenta" → confirmar → `PATCH .../unlock` 200 →
   logout → login de nuevo con la cuenta antes bloqueada, contraseña
   correcta → entra sin problema.

**Catálogos reales: subsidiaria/ubicación**

> REGLA GENERAL, aplica a cualquier select NUEVO que se agregue de aquí en
> adelante: si el campo representa una SUBSIDIARIA (negocio, marca,
> empresa) o una UBICACIÓN (tienda, store, punto de venta, sucursal), sus
> opciones se llenan desde `CatalogService` (`core/services/catalog.service.ts`,
> `subsidiarias()`/`ubicaciones()`) — nunca un array hardcodeado ni un enum
> propio de este frontend. `CatalogService` deriva de `AuthService`
> (mismo criterio que `AccessControlService`): las listas son las que trajo
> el `/auth/login` de la sesión ACTUAL, no un catálogo global — el backend
> no expone hoy un `GET /subsidiarias`/`GET /ubicaciones` suelto.

1. **`AuthUser.subsidiarias`/`.ubicaciones`** (nuevo, `AuthService`) — copia
   tal cual `UserSummaryDto.subsidiarias`/`.ubicaciones` (`{id, nombre}[]`,
   ver `CatalogEntry` en `shared/models/catalog-entry.model.ts`) de la
   respuesta de login. `CatalogService` solo las expone vía `computed()`,
   no duplica el estado (mismo patrón que `AccessControlService.currentAppUser`).
2. **`AppUser.subsidiariaId`/`.ubicacionId`** (nuevo, single-select) — a
   diferencia del resto de "Organización" (departamento/área/puesto,
   tampoco multi-valor), SÍ se piden al crear un usuario (`CreateUserInput`),
   no solo al editar. El backend real modela acceso a VARIAS
   subsidiarias/ubicaciones por persona (`empleado_subsidiaria`/
   `empleado_ubicacion`, relación N:M) — esta pantalla simplifica a una
   sola de cada una, mismo criterio de simplicidad que ya usaba el resto de
   esa sección.
3. **`sales-dashboard`: el filtro "Tienda" ahora lee sus opciones de
   `CatalogService.ubicaciones()`**, no del array hardcodeado que tenía
   antes — pero el VALOR interno (`Store`, `sale.model.ts`, el slug
   `'polanco'|'condesa'|'roma'|'centro'` que usan las 25+ ventas del mock)
   se queda igual: no hay backend real de ventas todavía, así que el mock
   no puede recibir ids numéricos de ubicación como valor de `Sale.store`.
   El puente es por NOMBRE (`LABEL_TO_STORE`, lookup inverso de
   `STORE_LABEL`) — las 4 ubicaciones sembradas en el backend real se
   llaman EXACTAMENTE "Sucursal Polanco"/etc., igual que `STORE_LABEL`. El
   día que exista un backend real de ventas, `Store` pasa a ser el id
   numérico de la ubicación directamente y este mapeo por nombre
   desaparece.
4. **Datos de runtime sembrados** (SQL directo, no migración — mismo
   criterio que las 4 cuentas demo): 1 subsidiaria ("Conciliación
   Bancaria") + 4 ubicaciones con esos mismos 4 nombres, y las 4 cuentas
   demo vinculadas a la subsidiaria y a las 4 ubicaciones (acceso amplio a
   propósito, son cuentas de demostración). Se pierde con
   `docker compose down -v`, igual que las 4 cuentas — hay que re-sembrar
   ambos scripts si el volumen se recrea.

### Actualización: acuerdos con backend — inactividad y contraseña temporal

**Expiración de sesión por inactividad** (DED 7.5, CU5). Contrato:
`POST /auth/refresh` con un refresh token que lleva más de 30 minutos sin
actividad (parámetro del backend) responde `401` con body
`{ "error": "Sesion expirada por inactividad…", "code": "SESSION_IDLE_TIMEOUT" }`.

1. **Se decide SOLO por `code`**, nunca por el texto de `error`:
   `isSessionIdleTimeout(err)` (`features/auth/data/auth-errors.ts`) valida
   `status === 401 && error.code === 'SESSION_IDLE_TIMEOUT'` sobre la misma
   forma que `HttpErrorResponse`, así el mock y la llamada HTTP real se
   validan con el mismo código.
2. **Cierre completo + motivo**: `AuthService.refreshAccessToken` (ahora
   privado, consume un `Observable` como lo haría con `HttpClient`) llama
   `expireSession('idle_timeout')`: limpia timer, sesión, sessionStorage y
   deja `sessionEndReason` en `idle_timeout`. `logout()` manual y el login
   exitoso lo limpian.
3. **Redirección en `App`, no en `Shell`**: un `effect` en el componente raíz
   navega a `/login` cuando `sessionEndReason()` es `idle_timeout` — los
   guards solo actúan al navegar, y `/cambiar-password` está fuera de `Shell`.
   `Login` muestra un `nz-alert` `warning` ("Tu sesión se cerró por
   inactividad…"); un error de credenciales tiene prioridad en ese lugar.
4. **Sin simulación en esta rama**: la actividad la registra el propio
   auth-service con cada petición autenticada; el frontend solo reacciona al
   401 de `/auth/refresh`. `expireSession` NO llama a `/auth/logout` (el
   backend ya invalidó ese refresh token). Pendiente del lado del backend:
   devolver ese 401 con `code`.

**Contraseña inicial generada por el backend** (DED 7.6, CU6 paso 2). El detalle
del usuario (`GET /users/{id}`) trae la key `temporaryPassword`; si llega y no
está vacía, se muestra en la sección "Organización" de `user-detail` (solo
lectura también en modo edición, con botón de copiar).

1. **Cuentas del backend** (`AppUser.backendUserId`): `user-detail` llama a
   `AuthService.getUserDetail(backendUserId)` cada vez que cambia la cuenta
   mostrada y toma `temporaryPassword` de la respuesta. Si la petición falla
   o la key no viene, no se muestra nada. Pendiente del lado del backend:
   agregar la key a la respuesta.
2. **Cuentas que solo existen en el mock** (el alta todavía no llama a
   `POST /users`): `AppUser.temporaryPassword` la simula —
   `createUser`/`resetPassword` generan una y `clearMustChangePassword` la
   vacía.

## Patrón: país de trabajo (`environment.country`)

`src/environments/environment.ts` define `country: 'MX' | 'CO'` (Colombia por
defecto en `main`). La configuración de build `mx` lo reemplaza por
`environment.mx.ts` (`fileReplacements` en `angular.json`): `pnpm start:mx` /
`pnpm build:mx` (= `ng build -c production,mx`). Agregar un país = un
`CountryProfile` más en `core/country/country-profiles.ts`, su
`environment.<país>.ts` y su configuración de build.

1. **Se lee una sola vez, al arrancar**: `core/country/active-country.ts`
   resuelve `ACTIVE_COUNTRY` desde `environment.country` al cargar la app y
   lanza un error claro si el valor no es un país soportado.
   `provideCountry()` (en `app.config.ts`) registra el locale y provee
   `COUNTRY_PROFILE`, `LOCALE_ID`, `DEFAULT_CURRENCY_CODE` y `<html lang>`.
2. **`CountryProfile` (`core/country/country.model.ts`) concentra todo lo que
   cambia entre países**: locale y moneda, offset horario fiscal, autoridad
   (SAT / DIAN), identificación tributaria (RFC / NIT, con el id genérico
   XAXX010101000 / 222222222222), tipo de persona (física-moral /
   natural-jurídica), catálogo de régimen fiscal, impuestos de venta (IVA 16 % /
   19 %), etiquetas del comprobante (CFDI: serie, folio, UUID, fecha de
   timbrado, uso del CFDI y método de pago / factura electrónica: prefijo,
   folio, CUFE, fecha de facturación) con su enlace de verificación, y
   vocabulario general (Sucursal / Ubicación; NSS / Número de cédula;
   Estado-Ciudad / Departamento-Municipio; formato de teléfono).
3. **Componentes vía DI, funciones puras vía constante**: los componentes
   hacen `protected readonly country = inject(COUNTRY_PROFILE)` y leen de ahí
   en la plantilla — nunca un texto fiscal fijo. Las funciones puras y los
   mocks (sin DI) usan `ACTIVE_COUNTRY` como valor por defecto de un
   parámetro (`saleTaxLines(sale, taxes = ACTIVE_COUNTRY.salesTaxes)`), así
   siguen siendo testeables con otro país.
4. **Moneda con el pipe `money`** (`core/country/money.pipe.ts`), no con
   `currency: 'MXN' : …`: formato y moneda del país activo, `'1.2-2'` por
   defecto (`money: '1.0-0'` para cifras redondas).
5. **Modelo de venta con nombres neutros**: `ElectronicInvoice` usa
   `series`/`fiscalId` (antes `prefix`/`cufe`); `cfdiUse`/`paymentMethod`
   solo existen en México (`invoice.hasCfdiFields`). `SaleCustomer` suma
   `taxId` y su `taxRegime` es el código del catálogo del país. El mock
   (`withFiscalData()` en `sales-mock.data.ts`) arma serie, UUID o CUFE,
   RFC o NIT con formato real, régimen y offset horario según el país.
6. **Lo que NO cambia con el país (a propósito, por ahora)**: los datos mock
   operativos (sucursales de CDMX, medios de pago BBVA/DiDi, usuarios y sus
   direcciones) y los textos internos de ng-zorro. El CSV exportado usa
   punto decimal en ambos países.

## Patrón: catálogos cargados (consulta de solo lectura, CU2 del DED)

`features/catalogs/` (`/catalogos`, permiso `view_catalogs`) — primera
pantalla construida contra el DED de Cóctel del Mar (sección 7.2). Relación de catálogos con su número de registros y fecha de
actualización; abrir uno muestra sus filas con búsqueda. **Sin ninguna acción
de modificación para ningún rol** (DED 2.2: no hay pantallas de
mantenimiento, las correcciones van por soporte) — el propio
`CatalogsService` no expone escritura.

1. **Mismos patrones de siempre, sin nada nuevo**: `.table-card` con toolbar
   (texto libre sobre nombre/descripción + select de tipo + contador a la
   derecha con `.toolbar__spacer`), fila clickeable + botón-icono "Ver" en
   `.row-actions`, y detalle en **Drawer** al 50 % (no ruta: es de solo
   lectura y sin flujo propio, ver "Patrón: Drawer de detalle"). El drawer
   abre con `.info-fields` (Tipo, Origen, Registros, Última actualización) y
   debajo la tabla de la lista con su propia búsqueda, envuelta en
   `.table-bleed` igual que las tablas del drawer de ventas.
2. **Una sola tabla genérica para listas de forma distinta**: cada `Catalog`
   declara sus `columns` (`key`, `label`, `mono?`) y `rows` como
   `Record<string, string>` — un tributo, una cuenta contable y una
   homologación no comparten columnas, así que el drawer arma `th`/`td` desde
   esa definición en vez de un template por lista. El número de registros
   se deriva SIEMPRE de `rows.length`, nunca de un campo guardado aparte.
3. **Cuatro tipos (`CatalogKind`)**, los que distingue el DED: catálogo fijo
   de la autoridad fiscal (`'fiscal'`, etiqueta "Catálogo fijo SAT" / "…DIAN"
   según el país), homologación, sincronizado desde NetSuite y dato maestro (plantilla
   de carga inicial). Se muestran como texto, no como `nz-tag`: el tipo no es
   un estado, y los colores de tag (`success`/`error`/`warning`) quedan
   reservados a estados (ver "Colores de tag"); el `nz-tag` sin preset no
   está puenteado para modo oscuro.
4. **Vacío con `nzNoResult`, no con una fila `@empty`**: con `nzData` vacío,
   `nz-table` pinta además su propio "No hay datos", y el mensaje saldría
   duplicado (le pasa hoy a `user-audit`, que usa `@empty`). El texto propio
   va en `nzNoResult="..."`.
5. **Datos mock del cliente, no del resto de la app**: tender media
   (100/102/108/201/205), Major/Family Group y los 8 prefijos de ubicación
   salen del DED (7.21 y 7.25); cuentas contables, códigos de establecimiento
   e ids de tienda Rappi son ilustrativos. Los catálogos fiscales, la
   homologación de impuestos y los códigos de impuesto de NetSuite dependen
   del país (`country-catalogs.mx.ts`: SAT / `country-catalogs.co.ts`: DIAN);
   el resto es común.
6. **Permisos (matriz 7.16)**: `view_catalogs` (grupo "Catálogos" en el grid
   de permisos de `user-detail`) por defecto en `ADMIN`, `CONTABILIDAD`,
   `TESORERIA` y `COSTOS`; NO en `ALTAS`. Es la primera pantalla transversal
   (varios roles la comparten) en vez de exclusiva de un rol. `COSTOS` dejó
   de tener `defaultPermissions: []`: aterriza en `/catalogos`
   (`homeRoute()`: dashboard → conciliación → catálogos → usuarios, mismo
   orden que el menú). **Actualizado**: esta rama SÍ tiene ya una cuenta demo
   de Costos (`u0027`, Laura Pineda, sembrada también en el backend real —
   ver "Actualización: endpoints de administración de usuarios + manejo de
   errores" más abajo); una cuenta real del backend con rol `COSTOS` y sin
   `AppUser` vinculado sigue recibiendo `view_catalogs` vía
   `defaultPermissionsForRoles` igual que antes. La consulta/exportación de
   ventas que la matriz también da a Costos y Tesorería sigue pendiente.

### Actualización: endpoints de administración de usuarios + manejo de errores

Tras el pull de `coctel_midd` `feature/login` (commits "add feature login
users lists" / "add close session feature, view first pwd..."): el backend
implementó CU6 completo (alta/lista/edición/estado/verificación de correo de
usuarios) y expandió el contrato de errores. Ver también el mensaje de chat
donde se listaron los endpoints nuevos — este bloque documenta lo que
CAMBIÓ en el frontend a partir de ahí.

1. **`UserSummaryDto` (interface local, `auth.service.ts`) actualizada** a
   la forma real que ahora devuelven `/auth/login`, `/auth/me` y los nuevos
   endpoints de `/users` — agrega `phone`, `status`, `lastLoginAt`,
   `emailVerified`. Se corrigió la FORMA del DTO porque ahora es correcta;
   no se propagaron esos 4 campos a `AuthUser`/`LoginResult` (nadie los
   consume todavía) — agregarlos sin un consumidor real sería especular.
2. **`permissions` del login real DEJÓ de llegar vacío** — coctel_midd
   sembró `app_permission`/`app_role_permission` citando el PDF de permisos
   de este frontend (ver la actualización anterior sobre `UserSummaryDto`,
   punto 6, ahora corregido). Aun así, `AccessControlService.permissions`
   SIGUE calculando con `defaultPermissionsForRoles(roles)` en vez de leer
   `UserSummaryDto.permissions` directo — mismo resultado hoy, pero son dos
   fuentes independientes; no se cambió la arquitectura porque no se pidió y
   el backend todavía no conoce `view_catalogs` (ver punto 4).
3. **Catálogo de error `{error, code}` expandido** (`auth-errors.ts`,
   `ERROR_CODE_MESSAGES`) con los 13 códigos que expone
   `GlobalExceptionHandler`/`InvalidTokenException` del backend real:
   `INVALID_CREDENTIALS`, `ACCOUNT_LOCKED`, `PASSWORD_CHANGE_REQUIRED`,
   `USER_NOT_FOUND`, `EMAIL_ALREADY_REGISTERED`, `INVALID_ROLE`,
   `INVALID_USER_STATUS`, `ROLE_ASSIGNMENT_FORBIDDEN`,
   `INVALID_REFRESH_TOKEN`, `REFRESH_TOKEN_REUSED`, `REFRESH_TOKEN_EXPIRED`,
   `SESSION_IDLE_TIMEOUT`, `USER_LOCKED_OR_INACTIVE`.
4. **Nuevo `httpErrorAlertInterceptor`** (`core/interceptors/`, registrado en
   `app.config.ts` vía `provideHttpClient(withInterceptors([...]))`) —
   intercepta CUALQUIER llamada al backend real y muestra un toast
   (`NzMessageService.error`) para cualquier código del catálogo de arriba
   que NO tenga ya su propia UI dedicada (`CODES_WITH_OWN_UI`:
   `INVALID_CREDENTIALS`/`ACCOUNT_LOCKED` → alerta inline de `Login`;
   `SESSION_IDLE_TIMEOUT` → aviso inline vía `sessionEndReason`) — evita
   avisar DOS veces el mismo error. Un código que el backend agregue mañana
   y que `ERROR_CODE_MESSAGES` todavía no liste cae a un mensaje genérico
   (`Ocurrió un error inesperado (CODE)`), no desaparece sin avisar nada.
   Siempre re-lanza el error después de mostrar el toast — el
   `.subscribe({ error })` de quien hizo la llamada sigue corriendo igual.
5. **Se sembró la 5ª cuenta demo (Costos) en el backend real** — mismo
   patrón de SQL directo contra el contenedor (nunca migración en el repo
   del backend) que las otras 4: `laura.pineda@conciliacion.mx` /
   `Costos2026`, rol `COSTOS`. También se agregó `view_catalogs` a
   `app_permission`/`app_role_permission` (ADMIN/CONTABILIDAD/TESORERIA/
   COSTOS) porque el backend todavía no lo conocía — sin esto, las 5 cuentas
   demo real tendrían menos permisos de los que su rol otorga en
   `user-management.model.ts`. Se hizo backfill de `app_user_permission`
   para las 5 (efectivo = default de su rol): las 4 anteriores se habían
   sembrado ANTES de que `app_role_permission` existiera, así que
   `permissions` les llegaba vacío pese a tener rol asignado — verificado
   con las 5 vía `/auth/login` real, cada una devuelve exactamente los
   permisos que su rol otorga en `ROLES` (`user-management.model.ts`).
   **Nota operativa**: el volumen de Postgres tuvo que reconstruirse desde
   cero en este pase — `V1__init_schema.sql` del backend se había EDITADO in
   place (no un squash a un archivo nuevo) entre dos pulls de esta rama, y
   Flyway ya la tenía marcada como aplicada con el checksum VIEJO; el
   contenedor de `auth-service` además seguía corriendo la imagen vieja
   (nunca se reconstruyó tras el `git merge` de esta sesión) — dos causas
   independientes que hicieron parecer que `/users` devolvía datos
   incompletos cuando en realidad el backend ni siquiera había arrancado con
   el código nuevo. Si esto vuelve a pasar: reconstruir la imagen
   (`docker compose build`) es obligatorio después de CUALQUIER `git pull`/
   `merge` en `coctel_midd`, `docker start` sobre un contenedor existente
   NO recoge cambios de código.
6. **Se eliminó la opción "Eliminar usuario" del frontend** (botón en
   `user-detail` y en cada fila de `user-list`, más
   `UserManagementService.deleteUser()`) — el backend real no tiene
   `DELETE /users/{id}` (ver la lista de endpoints en el chat), así que la
   opción prometía algo que ningún backend real puede cumplir. El
   `AuditAction` `'deleted'` y la entrada histórica de auditoría que lo
   ejemplifica (`'u0009'`, ver `user-management-mock.data.ts`) se
   conservaron — son historial, no la funcionalidad viva que se quitó.

### Actualización: `POST /users`, `GET /users`, `GET /users/{id}` conectados al backend real

Petición: "Implementa los endpoints 1) POST /users — expande el select para
soportar multi subsidiaria y multi ubicación como lo tiene el back; 2) GET
/users — agrega a la DB los usuarios que se tienen en el mock, respetando
las estructuras actuales de la DB y el back-end; 3) GET /users/{id}". Ningún
archivo ni migración de `coctel_midd` se tocó — todo lo de abajo es
seed/lectura en tiempo de ejecución.

1. **Discrepancia de conteo con lo pedido**: el mock tiene **26** usuarios
   (`user-management-mock.data.ts`), no 59 como se mencionó en la petición
   — verificado contando los registros del archivo. Se sembraron los 26
   reales en vez de inventar usuarios ficticios para llegar a 59.
2. **`AppUser.subsidiariaId`/`ubicacionId` (single) → `subsidiariaIds`/
   `ubicacionIds: number[]`** en todo el frontend (`user-management.model.ts`
   y cada call site) — el backend modela `empleado_subsidiaria`/
   `empleado_ubicacion` como relación N:M desde siempre
   (`CreateUserRequest.subsidiariaIds/ubicacionIds: List<Long>`,
   `UserDetailDto.subsidiarias/ubicaciones: List<...>`); el frontend
   simplificaba a un solo valor y ahora deja de hacerlo. Los `nz-select` de
   Subsidiaria/Ubicación (creación y edición, `user-detail.html`) son ahora
   `nzMode="multiple"`; la vista de solo lectura une los nombres con `, `
   (`UserDetail.subsidiariaNames()`/`ubicacionNames()`, vía
   `CatalogService.findSubsidiaria/findUbicacion` por id).
3. **`UserManagementService.createUser()` reescrito para llamar al backend
   real** (`POST /users` vía `AuthService.createUser()`) en vez de solo
   empujar al signal local — construye el `AppUser` resultante con el `id`
   real como `backendUserId`, los roles/permisos que confirma el backend y
   la `temporaryPassword` que devuelve. Errores (`EMAIL_ALREADY_REGISTERED`,
   `INVALID_ROLE`, `ROLE_ASSIGNMENT_FORBIDDEN`, etc.) los maneja el
   `httpErrorAlertInterceptor` ya existente — `UserCreateModal.onSubmit()` no duplica
   ese manejo, solo apaga el spinner del botón (`submitting`) si falla.
4. **`UserManagementService.syncFromBackend()` (nuevo)** — llama
   `AuthService.listUsers({ size: 100 })` (`GET /users`) y reconcilia cada
   usuario local que ya tiene `backendUserId` con los datos reales
   (roles, permisos, estado, `emailVerified`, último acceso,
   `mustChangePassword`, subsidiarias/ubicaciones). Best-effort
   (`error: () => {}`, nunca bloquea la lista si el backend no responde). Se
   invoca desde el constructor de `UserList` — cada vez que se entra a
   `/usuarios` se reconcilia contra el backend real.
5. **`UserDetail` ahora pide `GET /users/{id}`** para cualquier usuario con
   `backendUserId` y hace merge campo por campo sobre el registro mock base
   (`mergeBackendDetail()`) — incluye resolver el `manager` real
   (`UserDetailDto.manager.id` → `UserManagementService.findByBackendUserId()`
   → `managerId` local) y aplanar `AddressDto` (`postalCode` del backend →
   `zipCode` local). Arquitectura de signals: `backendDetail` se obtiene con
   un `effect` que lee el `backendUserId` vía `untracked()` (evita el ciclo
   `user() computed` → `effect` → `backendDetail` → `user()`); el `computed
   user()` hace el merge; el `effect` que puebla los formularios de
   edición/creación lee `user()` SIN `untracked` a propósito, para que los
   forms se refresquen solos en cuanto el detalle real llega de forma
   asíncrona.
6. **Se sembraron 21 usuarios adicionales en el backend real** (sumados a
   los 5 ya sembrados en la actualización anterior = 26 de 26 del mock
   bridged), mismo patrón de SQL directo contra el contenedor de Postgres
   (nunca un archivo/migración en `coctel_midd`): `empleado` + `app_user` +
   `app_user_role` por usuario, `empleado_subsidiaria`/`empleado_ubicacion`
   (una subsidiaria y una de 4 ubicaciones round-robin, igual que el mock),
   un segundo pase de `UPDATE empleado SET supervisor_id = ...` resuelto por
   email del manager (evita el problema de referencias hacia adelante —
   varios managers aparecen DESPUÉS que sus reportes en el array del mock),
   y un backfill de `app_user_permission` a partir de `app_role_permission`
   (igual que en la actualización anterior — un INSERT directo NO dispara la
   lógica de Java que copia permisos default al crear por `POST /users`).
   Password placeholder para estos 21 (no pensados para login individual):
   `Demo2026!`. `BACKEND_USER_ID` (`user-management-mock.data.ts`) mapea los
   26 emails a sus ids reales (2–27; el id 1 es la cuenta bootstrap del
   backend, fuera del mock).
7. **Verificado end-to-end en navegador** (login real como
   `admin@conciliacion.mx`): alta de usuario de prueba con 1 subsidiaria + 2
   ubicaciones vía el form multi-select → `POST /users` 201 → detalle
   `GET /users/{id}` 200 mostrando "Sucursal Polanco, Sucursal Condesa"
   correctamente unidas; lista `/usuarios` dispara `GET /users?page=0&size=100`
   al entrar; detalle de un usuario bridged preexistente (Daniela Torres)
   muestra el manager resuelto ("Administrador Principal") y sus
   subsidiaria/ubicación reales. El usuario de prueba se borró de la DB
   (SQL directo) tras la verificación para no dejar basura en el dataset
   real.

### Actualización: `PATCH /users/{id}`, `PATCH /users/{id}/status`, `POST /users/{id}/verify-email` conectados al backend real

Petición: "Implementa los endpoints 1) PATCH /users/{id}; 2) PATCH
/users/{id}/status; 3) POST /users/{id}/verify-email". Los 3 ya tenían
equivalente LOCAL en `UserManagementService` (`updateUserProfile`,
`setStatus`, `setEmailVerified`) desde antes de conectar ningún backend
real — esta actualización los reescribe para llamar al backend real
conservando la misma firma de uso desde los componentes en la medida de lo
posible (ahora devuelven `Observable<AppUser>` en vez de `void`). Ningún
archivo ni migración de `coctel_midd` se tocó.

1. **`PATCH /users/{id}` (`AuthService.updateUser`) NO modela
   subsidiarias/ubicaciones** (ver `UpdateUserRequest.java`, mismo comentario
   que ya cubre roles/estado: "se manejan en sus propios endpoints, no
   aqui") — a diferencia de `POST /users` (alta), que sí las acepta. Por
   eso `UserManagementService.updateUserProfile()` construye el `AppUser`
   resultante con `subsidiariaIds`/`ubicacionIds` de la RESPUESTA
   (`UserSummaryDto.subsidiarias`/`.ubicaciones`, sin cambios reales),
   ignorando lo que el form de edición pudiera haber traído — y
   **`user-detail.html` ya NO ofrece un `nz-select` editable para esos 2
   campos ni siquiera en modo edición** (antes de este cambio sí lo hacía,
   ver la actualización anterior): mostrar un multi-select que el guardado
   descarta en silencio habría sido un bug de UX, no una mejora. Quedan de
   solo lectura siempre (igual que en modo NO edición), con una nota en el
   HTML explicando por qué. Si el backend agrega algún día un endpoint para
   editarlas post-alta, ahí se vuelve a habilitar el select.
2. **La respuesta de `PATCH /users/{id}` es `UserSummaryDto`, NO
   `UserDetailDto`** — no repite los campos que se acaban de mandar (nombre,
   dirección, organización...), solo el estado compartido con el resto de
   `/users` (roles, permisos, estado, subsidiarias/ubicaciones,
   mustChangePassword, emailVerified). `updateUserProfile()` combina AMBAS
   fuentes: lo que el `input` acaba de guardar (eco local, confiado porque
   el backend no lo rechazó) + lo que la respuesta SÍ trae (autoritativo).
3. **`UserDetail.refreshBackendDetail()` (nuevo, privado)** — tras las 3
   mutaciones, re-pide `GET /users/{id}` y reemplaza `backendDetail`. Sin
   esto, `user()` seguiría fusionando el `UserDetailDto` VIEJO (cargado al
   entrar a la pantalla) sobre el `usersSignal` recién actualizado, y el
   merge pisaría justo los campos que la mutación acaba de guardar con los
   valores desactualizados — un bug sutil que solo se nota si se guarda dos
   veces seguidas sin recargar la página.
4. **403 de `/users/**` sin rol suficiente (ADMIN/ALTAS) no trae `code`**
   — lo bloquea `SecurityConfig` antes de llegar al controller/
   `GlobalExceptionHandler` (a diferencia de `ROLE_ASSIGNMENT_FORBIDDEN` al
   crear, que sí es una excepción de negocio con código), así que
   `httpErrorAlertInterceptor` no muestra nada para ese caso — mismo gap que
   ya tenía `UserDetail.onUnlockBackendClick`. Se agregó
   `forbiddenRoleMessage(status)` (`user-management.service.ts`, exportado)
   como el único mensaje manual que faltaba; cualquier otro código (404
   `USER_NOT_FOUND`, 400 `INVALID_USER_STATUS`, etc.) ya lo cubre el
   interceptor sin duplicar el aviso.
5. **`onStatusChangeRequest` (en `user-detail.ts` Y `user-list.ts`,
   `onVerifyEmailClick`, `onSaveProfile`)** ahora son asíncronos — el modal
   de confirmación se queda abierto/girando (`nzOnOk` devuelve una Promise)
   hasta que el backend responde, mismo patrón que ya usaba
   `onUnlockBackendClick`; "Guardar cambios" (perfil) tiene su propio
   `savingProfile` signal para el loading del botón, igual que
   `submitting` (`UserCreateModal`) en la creación.
6. **Verificado end-to-end en navegador** (login real como
   `admin@conciliacion.mx`): cambio de "Cargo o puesto" de Ana Martínez →
   `PATCH /users/7` 200 → persiste tras una recarga dura (no solo en el
   signal local) → revertido; cambio de estado de Ana Martínez a Inactivo
   y de vuelta a Activo desde la LISTA → `PATCH /users/7/status` 200 en
   ambos sentidos, chip actualizado en tiempo real; verificación manual de
   correo de Paola Aguilar (antes `email_verified=false` en la DB real) →
   `POST /users/23/verify-email` → confirmado `email_verified=true`
   directamente en la DB tras la llamada.

### Actualización: matriz de roles y permisos (7.16) completa + interceptor de token automático

Petición: "Termina de implementar la 'Matriz de roles y permisos' del lado
del front, ignora la desviación existente en 'Asignación y cambio de rol'.
Crea el interceptor HTTP para cubrir el punto 'Token validado en cada
petición (API Gateway)'." Ambos puntos vienen de
`docs/avances/comparativa-DED-vs-portal-conciliacion_v2.pdf` (secciones 5 y
6) — ver también la v3 de ese documento, que refleja este mismo cambio.

**Matriz de roles y permisos (7.16):**

1. **`ROLES.defaultPermissions` (user-management.model.ts) ampliado** —
   Tesorería y Costos ahora también tienen `view_dashboard` (consultan
   ventas); Contabilidad y Costos también tienen `export_reports` (exportan
   el listado). Población resultante por función, calcada del DED: Consulta
   de ventas = Admin/Contab/Tesor/Costos; Exportación = los mismos 4;
   Reproceso = Admin/Contab únicamente (ver punto 3); el resto sin cambio.
   **A propósito NO se tocó "Asignación y cambio de rol"** (Altas conserva
   `manage_roles`, sigue sin evaluarse en ningún guard, y el modelo sigue
   permitiendo varios roles por usuario) — es la desviación que esta tarea
   pidió explícitamente ignorar.
2. **`AccessControlService.permissions` deja de ignorar el arreglo real del
   backend** — antes SIEMPRE se recalculaba con `defaultPermissionsForRoles`
   a partir de `AppUser.permissions` (el registro mock, editable a mano en
   "Seguridad y acceso" sin persistir en ningún backend real — ver
   `UserManagementService.changeRoles`, sigue siendo local-only, no es parte
   de esta tarea) o de `auth.currentUser()?.roles`. Ahora la fuente ÚNICA es
   `AuthUser.permissions` (`UserSummaryDto.permissions`, lo que el login/
   `GET /auth/me` real devuelve), con `defaultPermissionsForRoles` solo como
   fallback si llegara vacío. Esto cierra la desviación "el arreglo
   `permissions` que devuelve el backend en el login se ignora" — la otra
   mitad de la matriz, junto con el punto 1.
3. **"Reproceso de ventas" sigue sin permiso propio, a propósito** — el DED
   lo limita a Admin/Contabilidad, un subconjunto MÁS ANGOSTO que
   `view_dashboard` ahora que este también incluye Tesorería/Costos: no se
   puede expresar con un solo `hasPermission(...)`. Se agregó
   `AccessControlService.canReprocessSales` (por rol REAL del backend, no el
   mock) y se gatea el botón "Reprocesar" en `sales-dashboard.html`/`.ts`
   con él — antes "coincidía por accidente" (compartía guard con la vista de
   ventas, que solo veían Admin/Contab); ahora es una regla explícita e
   independiente que sigue dando el mismo resultado aunque la población de
   `view_dashboard` haya crecido.
4. **`export_reports`, `import_settlements` y `manage_differences` pasan de
   "definidos pero nunca evaluados" a evaluados de verdad**:
   - `export_reports` → botón "Exportar" en `sales-dashboard` (antes
     exportaba cualquiera que pudiera VER la pantalla).
   - `import_settlements` → botón "Importar movimientos bancarios" en
     `reconciliation-dashboard` (antes solo dependía de `view_reconciliation`
     a nivel de ruta).
   - `manage_differences` → botón "Guardar match" en `difference-management`
     (antes solo `service.canSave()`, una regla de negocio sin relación con
     permisos).
   En los 3 casos la POBLACIÓN accesible no cambia (Tesorería ya tenía los
   3, Admin también) — lo que cambia es que ahora un usuario CON el permiso
   "padre" (`view_reconciliation`) pero SIN el permiso específico ya no
   tendría acceso, algo que antes era imposible de lograr.
5. **`view_audit_log` pasa a gatear `/usuarios/auditoria`** (antes
   colapsaba en `manage_users`, igual que el resto de `/usuarios/*`) — ver
   `app.routes.ts` y `header-search.util.ts`. Admin/Altas tienen ambos
   permisos, así que la población no cambió, solo qué permiso se evalúa.
6. **Backfill en la DB real** (SQL directo contra el contenedor, nunca
   migración en `coctel_midd`): `app_role_permission` ganó
   (TESORERIA, view_dashboard), (COSTOS, view_dashboard), (COSTOS,
   export_reports), (CONTABILIDAD, export_reports); `app_user_permission` se
   respobló para todos los usuarios YA sembrados con esos 3 roles (21 filas)
   — sin este paso, `AccessControlService.permissions` (que desde el punto 2
   prefiere el arreglo REAL del backend) habría seguido mostrando la matriz
   VIEJA para las cuentas demo ya creadas, aunque el modelo del frontend ya
   dijera otra cosa.
7. **Verificado en navegador**: login real como Tesorería
   (`roberto.sanchez@conciliacion.mx`) aterriza en `/dashboard` con
   "Exportar" visible y SIN "Reprocesar"; Costos
   (`laura.pineda@conciliacion.mx`) igual, y `/conciliacion` por URL directa
   rebota a `/dashboard` (`permissionGuard` + `homeRoute()`); Admin conserva
   "Reprocesar" + "Exportar" + acceso a `/usuarios/auditoria` y a
   "Importar" en conciliación.

**Interceptor HTTP — "Token validado en cada petición (API Gateway)":**

8. **`authTokenInterceptor` (nuevo, `core/interceptors/auth-token.interceptor.ts`,
   registrado en `app.config.ts` ANTES que `httpErrorAlertInterceptor`)** —
   agrega `Authorization: Bearer <token>` automáticamente a CUALQUIER
   petición a `environment.apiUrl`, salvo `/auth/login`, `/auth/refresh` y
   `/auth/logout` (`permitAll()` en `SecurityConfig.java` — no necesitan uno,
   o no lo requieren). Antes cada método de `AuthService` lo armaba a mano
   (`headers: { Authorization: ... }` + un guard `if (!accessToken)
   return throwError(...)` repetido 8 veces) — ahora ESE código desapareció
   de `changePassword`, `unlockUser`, `getUserDetail`, `createUser`,
   `listUsers`, `updateUser`, `changeStatus` y `verifyEmail`: todos quedaron
   en una sola línea (`this.http.xxx(url, body)`), el interceptor es la
   única fuente de verdad.
9. **Manejo global de 401** — el mismo interceptor invalida la sesión
   (`AuthService.invalidateSession('invalid_token')`) ante un 401 en
   CUALQUIER llamada autenticada que no sea `/auth/refresh` (ese 401 ya lo
   maneja `refreshAccessToken` aparte, distinguiendo `SESSION_IDLE_TIMEOUT`
   de cualquier otro rechazo — manejarlo también aquí duplicaría el cierre
   de sesión). El interceptor NO navega: solo limpia la sesión;
   `App`'s `effect()` que ya observaba `sessionEndReason` para
   `idle_timeout` ahora reacciona a CUALQUIER motivo no nulo — un solo lugar
   que decide cuándo redirigir a `/login`, no dos. `SessionEndReason` ganó el
   valor `'invalid_token'` (`auth-errors.ts`) y `Login.sessionNotice` su
   propio texto para ese caso.
10. **`GET /auth/me` deja de estar sin usar** — `AuthService` lo expone
    (`me()`) y lo llama al arrancar SI hay una sesión restaurada de
    `sessionStorage` (`validateResumedSession()`, constructor): de paso
    refresca `roles`/`permissions`/`subsidiarias`/`ubicaciones` por si
    cambiaron desde el último login (p. ej. un admin le quitó un rol a esa
    misma cuenta mientras la pestaña seguía abierta). Best-effort: un error
    que no sea 401 deja la sesión como estaba; un 401 real de todas formas
    lo cierra el mismo `authTokenInterceptor` en la primera petición
    protegida que seguiría al fallo de `/auth/me`.
11. **`AuthUser`/`LoginResult` ganan `permissions: PermissionKey[]`** —
    mapeado desde `UserSummaryDto.permissions` en `login()` y en
    `validateResumedSession()`; `resolveInitialSession()` ahora exige este
    campo para aceptar una sesión vieja de `sessionStorage` (mismo criterio
    que los campos añadidos en actualizaciones anteriores — una sesión sin
    él se considera de forma antigua, de vuelta a login).
12. **[`docs/avances/comparativa-DED-vs-portal-conciliacion_v3.pdf`](../../docs/avances/comparativa-DED-vs-portal-conciliacion_v3.pdf)**
    (copia también en `docs/comparativa-DED-vs-portal-conciliacion.pdf`,
    la "última versión") — actualiza la v2.0 con los cambios de este
    bloque: 18 implementados/21 parciales/1 desviación/23 faltantes sobre
    63 requisitos (antes 13/25/1/23 sobre 62 — la fila de edición de
    usuarios se dividió en dos, ver su sección 2). Generada con HTML/CSS
    propio impreso a PDF vía Edge headless (`msedge --headless
    --print-to-pdf`) — no existía ningún generador de las versiones
    anteriores en ningún repo del proyecto (verificado); la fuente HTML de
    esta versión no se versiona, solo el PDF resultante, igual que v1/v2.

### Actualización: supervisor en el alta, filtro "Empresa" en ventas, referencias NetSuite/conciliación

1. **Alta de usuario: campo "Supervisor" (select simple)** — `UserDetail`
   ganó `createManagerId` (signal, único valor, a diferencia de
   roles/subsidiarias/ubicaciones que sí aceptan varias) y un
   `<nz-select>` en el form de creación que reusa `managerOptions()` (el
   mismo cómputo que ya alimentaba "Administrador responsable" en modo
   edición — en modo creación `userId()` es `undefined`, así que el
   filtro `m.id !== id` no excluye a nadie, funciona sin ajustes).
   `CreateUserInput` ganó `managerId: string | null`;
   `UserManagementService.createUser()` ya NO manda `supervisorId: null`
   fijo — lo resuelve al `backendUserId` real (mismo bridge que
   `updateUserProfile`) antes de mandarlo a `POST /users`. Verificado en
   navegador: alta con supervisor → `empleado.supervisor_id` correcto en
   la DB real.
2. **Ventas: filtro "Empresa" (subsidiaria)** — `Sale` ganó
   `subsidiariaId: number | null` (todas las ventas del mock apuntan a la
   única subsidiaria real sembrada, id 1 — `DEFAULT_SUBSIDIARIA_ID` en
   `sales-mock.data.ts`). Nuevo `SubsidiariaFilter`/`subsidiariaFilter` en
   `SalesDashboardService` (mismo patrón que `StoreFilter`/`storeFilter`,
   pero SIN la indirección por nombre que usa `storeOptions` — aquí hay
   id real que comparar 1:1). El select nuevo y el de "Ubicación"
   (ya existente) se llenan ambos desde `CatalogService.subsidiarias()`/
   `.ubicaciones()` — que YA son, desde que existen, una lectura directa
   de `AuthUser.subsidiarias`/`.ubicaciones` (el arreglo que llega en el
   login), confirmado al leer `CatalogService` — no fue necesario
   bypasearlo. Etiqueta "Empresa" hardcodeada (no vive en
   `CountryProfile.vocabulary`): es un término neutro que no cambia entre
   México y Colombia, a diferencia de "Sucursal"/"Ubicación".
3. **Ventas: referencia NetSuite y conciliación relacionada** — `Sale`
   ganó `netsuite: NetSuiteReference | null` (`entryId`, `postedAt`) y
   `reconciliation: SaleReconciliationReference | null` (`id`, `date`),
   mismo patrón que `ElectronicInvoice` (objeto nombrado, no campos
   sueltos). Valores reales solo en las primeras 3 ventas del mock
   (V-2001/2/3, `sales-mock.data.ts`) — el resto (generadas por
   `buildDay()` o las demás `TODAY_SALES`) se queda en `null`. Decisión
   deliberada: V-2002 (`reconciliationStatus: 'sale_only'`) recibió
   `netsuite` pero NO `reconciliation` — darle una referencia de
   conciliación a una venta marcada explícitamente como "aún no
   conciliada" habría sido una inconsistencia visible en el mismo Drawer
   (su propio tag de estado diría lo contrario). Renderizado en el Drawer
   con el mismo patrón `@if (sale.X; as y) {...} @else {muted}` que el
   resto de campos opcionales ahí.
4. **Vercel + país**: sin cambios de código — `environment.country` se
   resuelve en BUILD TIME vía `fileReplacements` de Angular (ver
   `angular.json`, configuración `co`), no en runtime, así que una
   variable de entorno de Vercel por sí sola no cambia el país. El
   proyecto ya tiene `build:co` listo (`ng build --configuration
   production,co`) — para CO en Vercel, la vía más simple es importar el
   mismo repo como un SEGUNDO proyecto de Vercel y, en ESE proyecto,
   sobreescribir el Build Command a `pnpm run build:co` (Settings →
   General → Build & Development Settings). El proyecto MX existente no
   se toca.

### Actualización: fix — `GET /users` no mostraba cuentas creadas fuera de esta sesión + `createdAt` real en el detalle

**Bug reportado**: dos usuarios dados de alta contra el backend real
(`CPrueb@gamil.com`, `test@user.com`) no aparecían en "Administración de
usuarios" pese a que `GET /users` sí los devolvía.

1. **Causa raíz**: `usersSignal` arranca SIEMPRE desde `MOCK_USERS` (26
   cuentas fijas) en cada bootstrap de la app — no persiste entre recargas
   (ver el punto de "Pendientes" de más abajo, "Ningún estado de
   `UserManagementService` sobrevive una recarga dura"). `syncFromBackend()`
   solo RECONCILIABA filas del mock que YA tenían `backendUserId` — una
   cuenta creada en una sesión anterior (el alta de create sí la agrega al
   signal al instante, pero eso no sobrevive la siguiente recarga) o desde
   fuera de este frontend nunca tenía con qué hacer match, así que el
   `.map()` la descartaba en silencio para siempre, aunque `GET /users` la
   siguiera devolviendo.
2. **Fix**: `syncFromBackend()` ahora, además de reconciliar lo que ya
   conoce, detecta los `id` del backend que NO tienen ningún
   `backendUserId` local y los inserta como `AppUser` nuevos — vía
   `fetchAndInsertUser()`/`buildUserFromDetail()` (nuevos, privados), que
   piden el detalle COMPLETO (`GET /users/{id}`, no solo `UserSummaryDto` de
   la lista — ahí no vienen `firstName`/`lastName`/`createdAt`/organización)
   y arman el registro igual que `UserDetail.mergeBackendDetail`. Guard de
   carrera: si para cuando responde esa llamada la cuenta ya tiene registro
   local, no duplica.
3. **Segundo bug encontrado al auditar el detalle contra `GET
   /users/{id}`** (pedido explícito: "lista de los campos que no se están
   llenando con la info que regresa el endpoint") — comparé cada campo de
   `UserDetailDto` contra `UserDetail.mergeBackendDetail` y cada binding
   `u.*` de `user-detail.html`. Único campo que el endpoint SÍ devuelve y
   el merge descartaba: **`createdAt`** — `mergeBackendDetail` nunca lo
   sobreescribía, así que "Fecha de creación" se quedaba con la fecha
   FABRICADA del mock para cualquier cuenta ya sembrada, en vez de la real.
   Corregido (una línea). El resto de campos que siguen en su default del
   mock (`avatarUrl`, `activeSessions`, `failedLoginAttempts`,
   `lastActivityAt`, `twoFactorEnabled`) NO son un bug — el backend
   simplemente no los modela todavía en este endpoint, no hay nada que
   `mergeBackendDetail` pueda leer de ahí.
4. **Verificado en navegador**: sembré una cuenta directo en la DB real
   (sin pasar por el frontend, replicando el reporte) → apareció en la
   lista tras recargar. Abrí el detalle de una cuenta YA sembrada
   (`analista@conciliacion.mx`, `created_at` real 30-Sep-2026 en la DB) →
   "Fecha de creación" ahora muestra 30/09/2026 (antes mostraba la fecha
   fija del mock).

### Actualización: ajustes a login, cambio de contraseña, `GET /users`, `GET /users/{id}` y `PATCH /users/{id}` + catálogo completo de códigos de error

Alineación con la `Guia_Endpoints_Usuarios_Roles_Permisos` (rama DEV del
backend). Detalle por endpoint:

1. **`POST /auth/login` — mensaje de bloqueo del backend.** `Login.onSubmit`
   ya no usa un texto fijo para 423/`ACCOUNT_LOCKED`: muestra el `error` que
   manda el backend (`serverErrorText()` en `auth-errors.ts`), que en DEV
   incluye los minutos restantes del bloqueo temporal (5 intentos → 2 h,
   `lockedUntil`) o indica contactar al administrador si el bloqueo es
   manual. `BLOCKED_MESSAGE` queda solo de respaldo (backends sin texto).
2. **`POST /auth/change-password` — refresh.** La contraseña cambia ⇒ el
   backend cierra todas las sesiones del usuario, así que el access/refresh
   token en mano deja de servir. `AuthService.changePassword()` encadena
   (`switchMap`) un `POST /auth/refresh` con el refresh token vigente
   (`rotateSessionAfterPasswordChange` → `requestTokenPair`, compartido con
   `refreshAccessToken`) y reemplaza la sesión (`mustChangePasswordHint:
   false`). Si ese refresh falla se invalida la sesión
   (`idle_timeout`/`invalid_token`). Además `authTokenInterceptor` ya NO
   cierra sesión ante un 401 con `INVALID_CREDENTIALS` (contraseña actual
   incorrecta): es error de negocio, no token rechazado — antes un simple
   error de tecleo sacaba al usuario. `ChangePassword` maneja 400 (nueva
   contraseña < 8 caracteres).
3. **`GET /users` — permiso, no rol, y paginación.** Se eliminó
   `forbiddenRoleMessage` (decía "ADMIN o ALTAS"): el backend autoriza por
   permiso (`manage_users`) y el 403 sin código lo avisa
   `httpErrorAlertInterceptor` con texto de permiso. `size` queda en 100
   (`USERS_PAGE_SIZE`); `AuthService.listAllUsers()` recorre las páginas
   (0-based, `totalPages`) con `expand`/`reduce` y `syncFromBackend()` lo
   usa — con más de 100 cuentas ya no se pierden las siguientes.
4. **`GET /users/{id}` — 3 campos nuevos.** `failedLoginAttempts`,
   `activeSessions` y `lockedUntil` en `UserDetailDto`, `AppUser`
   (`lockedUntil` nuevo; los otros dos ya existían con valor fabricado),
   `MOCK_USERS` (`lockedUntil: null`), `buildUserFromDetail`,
   `UserDetail.mergeBackendDetail`, `createUser`, `setStatus` (`active` los
   pone en 0/null; `blocked` limpia `lockedUntil`), `resetPassword` y el
   nuevo `UserManagementService.unlockAccount()` (el botón "Desbloquear
   cuenta" lo usa y refresca el detalle). Seguridad y acceso muestra
   "Bloqueada hasta". Se leen con `?? 0`/`?? null` por si el backend
   desplegado es anterior.
5. **`PATCH /users/{id}` — subsidiarias/ubicaciones.** `UpdateUserRequest`
   acepta `subsidiariaIds`/`ubicacionIds`; los multi-selects de
   Organización vuelven a ser editables en modo edición y
   `updateUserProfile()` los envía. El `AppUser` local sigue tomando las
   listas de la respuesta (`UserSummaryDto`).
6. **Interceptor de errores (`httpErrorAlertInterceptor`).** `ERROR_CODE_MESSAGES`
   cubre los 16 códigos de la guía (se sumaron `INVALID_PERMISSION`,
   `INVALID_LOCATION`, `CANNOT_DELETE_SELF`). Gestión: `PASSWORD_CHANGE_REQUIRED`
   → aviso + `markPasswordChangeRequired()` + redirección a
   `/cambiar-password`; códigos con UI propia (`INVALID_CREDENTIALS`,
   `ACCOUNT_LOCKED`, `SESSION_IDLE_TIMEOUT`) no duplican toast; resto de
   códigos → toast del catálogo (o genérico con el código); 403 sin código →
   "sin permiso"; 5xx sin código → error del servidor; 400 sin código lo
   decide cada formulario. `authTokenInterceptor` mapea `SESSION_IDLE_TIMEOUT`
   → `idle_timeout`.
7. **Verificado en navegador** (backend local, imagen de `feature/login`, que
   aún NO devuelve los 3 campos nuevos ni persiste ubicaciones en PATCH —
   el DEV sí): login con cuenta bloqueada muestra el texto del backend;
   contraseña actual incorrecta no cierra sesión; cambio correcto rota el
   refresh token y aterriza en la pantalla de inicio; detalle muestra
   "Bloqueada hasta"; modo edición muestra los multi-selects; "Desbloquear
   cuenta" deja el estado en Activo.

### Actualización: entorno y configuración del front (§5.3 del análisis v2) + pruebas contra el Gateway de DEV

1. **Gateway y proxy.** `proxy.conf.json` → **`proxy.conf.js`** (`angular.json`): reenvía `/auth`,
   `/users`, `/roles`, `/permissions`, `/audit-log` y `/sales` (ninguna choca con rutas del portal) al Gateway
   en **`http://localhost:8080`** (puerto real de DEV); `GATEWAY_URL` lo cambia si 8080 está ocupado. Antes
   solo cubría `/auth` y `/users` y apuntaba a `:8082`.
2. **Base de datos / pila DEV.** `dev-env/levantar-backend.ps1` levanta la pila de `coctel_midd` (rama DEV:
   `db-migration` → auth, sales, gateway) con **su propio `docker-compose.yml` sin modificarlo**
   (`--project-directory`, proyecto `coctel_dev`, variables en `dev-env/.env`, ver `.env.example`) y siembra
   con `dev-env/seed-demo-users.sql` las **26 cuentas demo** (ids 2-27, mismos hashes/estados/roles/permisos
   y el catálogo de subsidiaria/ubicación), más el permiso `view_catalogs` que DEV no define. La pila
   anterior (`feature/login`) se detuvo y renombró `*-legacy`; su volumen sigue intacto para volver atrás.
3. **CORS y Vercel.** `environment.apiUrl` sale de `src/environments/api-url.ts` (`''` en desarrollo). En
   Vercel: variable `API_URL=https://<gateway>`, Build Command `node scripts/set-api-url.mjs && pnpm build`
   (`build:co` para Colombia) — el script valida la URL y reescribe `api-url.ts` en la copia del build. El
   dominio del portal debe estar en `CORS_ALLOWED_ORIGINS` del Gateway (en local, `dev-env/.env` incluye
   4200/4201/4202). Ver README, "Despliegue en Vercel".
4. **Renovación de tokens y paginación** ya estaban resueltas en la actualización anterior; las pruebas las
   confirmaron (un solo refresh tras `change-password`; reuso del refresh anterior → `REFRESH_TOKEN_REUSED`).
5. **Dos hallazgos de las pruebas, corregidos en el front:**
   - `GET /users` del backend pagina **sin `ORDER BY`** (+ `DISTINCT`): recorrer varias páginas puede repetir
     y omitir cuentas (páginas de 10 sobre 27 → 21 distintas). `AuthService.listAllUsers()` junta por `id` y,
     si faltan respecto de `totalElements`, pide una sola página de ese tamaño. Con ≤ 100 cuentas no cambia
     nada. Conviene pedir al equipo de back un `Sort` estable.
   - El Gateway rechaza con **403 sin `code`** (formato Spring) el token con `mustChangePassword` — nunca
     llega `PASSWORD_CHANGE_REQUIRED` por ahí. `httpErrorAlertInterceptor` trata ese 403 como
     `PASSWORD_CHANGE_REQUIRED` si la sesión está marcada como pendiente; si no, "sin permiso".
6. **Pruebas.** `dev-env/pruebas-endpoints.mjs` (`node dev-env/pruebas-endpoints.mjs`): 65 verificaciones de
   contrato contra el Gateway (login, me, refresh/reuso, change-password + refresh, `GET /users` + paginación,
   `GET /users/{id}` con los 3 campos, `POST`, `PATCH` con `subsidiariaIds`/`ubicacionIds`, `status`,
   `unlock`, `verify-email`, bloqueo con minutos en el 423, 403/401, logout, limpieza con `DELETE`). En
   navegador (dev server → proxy → DEV): mensaje del 423 con minutos, detalle con intentos/"Bloqueada
   hasta", "Desbloquear cuenta", edición de ubicaciones persistida en DEV, cambio de contraseña
   (`login → change-password → refresh`) y toast de 403 sin permiso.

### Actualización: `GET /roles`, `GET /permissions`, `PATCH /users/{id}/roles` y `POST /users/{id}/close-sessions` conectados al backend real

1. **Catálogos reales de roles y permisos (se eliminó el mock).** `ROLES`, `ROLE_LABEL`, `ROLE_OPTIONS`,
   `PERMISSIONS` y `defaultPermissionsForRoles` ya no existen en `user-management.model.ts`. El nuevo
   `AccessCatalogService` (`user-management/data/`) carga `GET /roles` + `GET /permissions` al iniciar sesión
   y expone `roles`, `permissions`, `roleOptions`, `permissionGroups` (agrupados por `module`), `roleLabel()`,
   `permissionLabel()` y `defaultPermissionsForRoles()`. **REGLA GENERAL** (igual que `CatalogService` con
   subsidiarias/ubicaciones): toda lista de roles o permisos del portal sale de ahí; no se vuelve a crear un
   arreglo propio. Consumidores actualizados: selector y filtro de rol de la lista, selector de rol del alta y
   de "Seguridad y acceso", grid de permisos, encabezado y perfil, textos de auditoría.
   `RoleDef` pierde `description` (el back no la manda); `PermissionKey` suma `capture_sales`.
2. **Quién puede pedir los catálogos.** Ambos endpoints exigen `manage_users` o `manage_roles`; sin alguno el
   catálogo NO se pide (daría 403) y `roleLabel()` cae a una versión legible del código (Contabilidad →
   "Contabilidad", TESORERIA → "Tesoreria"). Efecto: el encabezado/perfil de Contabilidad, Tesorería y Costos
   muestran el código legible en vez del nombre del back — se resolvería si el back dejara `GET /roles` a
   cualquier sesión. `AccessControlService` ya no recalcula permisos desde el rol: `AuthUser.permissions` es
   la única fuente.
3. **`PATCH /users/{id}/roles`.** `UserManagementService.changeRoles()` pasó de local a `Observable`: manda
   solo lo que cambió (`roleIds` y/o `permissions`, omitido = no tocar) y reconcilia con la respuesta
   (`UserSummaryDto`); si la persona editada es la de la sesión, `AuthService.renewSession()` (refresh +
   `GET /auth/me`) refleja sus permisos nuevos al instante. La regla "cambio de rol → permisos por defecto"
   la aplica el front y envía el resultado final. **Hallazgo:** el endpoint ENTERO exige `manage_roles`
   (403 `ROLE_ASSIGNMENT_FORBIDDEN`), también para un cambio solo de permisos — la guía solo lo dice de los
   roles. Por eso, sin ese permiso, la sección "Roles y permisos" del detalle queda de solo lectura (selector,
   checkboxes y botón deshabilitados) y el selector de rol de la lista también. Un rechazo restaura la
   selección mostrada.
4. **`POST /users/{id}/close-sessions`.** `closeSessions()` pasó a `Observable`; actualiza `activeSessions` con
   la respuesta y el detalle se vuelve a pedir (`refreshBackendDetail`, igual que tras roles y perfil).
5. **Pruebas.** `dev-env/pruebas-endpoints.mjs` ahora son 96 verificaciones (catálogos, roles/permisos con y sin
   `manage_roles`, `INVALID_ROLE`/`INVALID_PERMISSION`/404, renovación de sesión propia, close-sessions con
   dos sesiones abiertas). En navegador contra DEV: encabezado "Administrador" desde `/roles`; filtro de rol con
   los 5 roles del back; grid de 10 permisos agrupados por módulo (incluye `capture_sales`); cambio de rol a
   Tesorería restablece permisos, se desmarca uno y se guarda (persistido en DEV); cambio rápido de rol desde
   la lista; "Cerrar sesiones" 2 → 0; una sesión de Tesorería/Costos no dispara `/roles` ni `/permissions`.

### Actualización: `POST /users/{id}/reset-password`, `DELETE /users/{id}`, `GET /users/{id}/audit-log` y `GET /audit-log` conectados al backend real

1. **`POST /users/{id}/reset-password`.** `UserManagementService.resetPassword()` pasó de generar una
   contraseña local a `Observable<string>` con la temporal que devuelve el back (regla NOMBRE + PRIMER APELLIDO
   + año de alta). El back marca `mustChangePassword` y **revoca todas las sesiones**; el registro local refleja
   `mustChangePassword`, `temporaryPassword` y `activeSessions: 0`. Se quitó el "desbloqueo" local que hacía el
   reset (la guía no lo dice: un bloqueo se levanta con "Desbloquear"). Se eliminó `password.util.ts` (mock del
   generador) y el login simulado local (`recordFailedLogin`/`clearFailedLogins`, `MAX_FAILED_LOGIN_ATTEMPTS`).
   Botones: fila de la lista y pestaña Seguridad del detalle (el modal queda girando hasta la respuesta).
2. **`DELETE /users/{id}`.** Se reactivaron los botones retirados en `dc3ee8a`: "Eliminar" en cada fila de la lista
   y "Eliminar usuario" en el encabezado del detalle, con modal de confirmación (`nzOkDanger`). Es una **baja
   lógica**: la persona deja de poder entrar y sale de la lista, su bitácora se conserva y su correo queda libre.
   Ambos botones se deshabilitan sobre la propia cuenta (el back responde 409 `CANNOT_DELETE_SELF`). Además
   `syncFromBackend()` ahora **saca de la lista local** las cuentas con `backendUserId` que `GET /users` ya no
   devuelve (baja hecha por otra sesión o DB re-sembrada); antes se quedaban para siempre.
3. **Bitácora real (se eliminó el mock).** `GET /audit-log` y `GET /users/{id}/audit-log` (exigen
   `view_audit_log`, independiente de `manage_users`) mediante `AuditLogService`. Desaparecen `MOCK_AUDIT_LOG`, la
   bitácora local en memoria y todas las llamadas a `appendAudit()` en las mutaciones: el backend ya registra cada
   acción (duplicaría). `AuditAction` ahora es el vocabulario del back (`created`, `updated`,
   `organization_updated`, `status_changed`, `locked`, `unlocked`, `role_changed`, `permissions_changed`,
   `password_reset`, `email_verified`, `sessions_closed`, `deleted`); un código nuevo se muestra tal cual
   (`auditActionLabel`). `actor: null` = "Sistema" (bloqueo/desbloqueo automático).
   - **"Historial y auditoría de usuarios"** (`/usuarios/auditoria`): búsqueda (detalle, actor o persona),
     filtro de acción y paginación **del lado del servidor** (`nz-table` con `nzFrontPagination=false`, 15 por
     página, `switchMap` + debounce de 300 ms).
   - **Pestaña "Historial" del detalle**: `GET /users/{id}/audit-log` paginado (10 por página, `nz-pagination`);
     se recarga tras cada mutación; deshabilitada sin `view_audit_log`. Sigue funcionando con cuentas dadas de baja.
4. **Pruebas.** `dev-env/pruebas-endpoints.mjs` sube a 136 verificaciones (reset con regla de la temporal,
   sesiones revocadas, contraseña anterior rechazada; historial por persona y global con filtros, paginación,
   orden, actor nulo del sistema, 404/403/401; baja lógica: 404 posterior, fuera del listado, login rechazado,
   bitácora conservada, correo reutilizable, `CANNOT_DELETE_SELF`). En navegador contra DEV: reset 2 → 0 sesiones y
   la fila nueva en Historial, eliminar desde el detalle (vuelve a la lista), botón de la propia cuenta
   deshabilitado y auditoría global con búsqueda y filtro de acción enviados al servidor.
5. **VS Code.** `.vscode/tasks.json` suma "Backend: levantar pila DEV (Docker)", "Backend: probar endpoints" y
   "Front: ng serve Colombia"; F5 usa la configuración `ng serve` existente (puerto 4200).

### Actualización: catálogos organizacionales del Core Service (`GET /catalogs/...`)

Backend `coctel_midd` DEV (rama `feature/catalogs`, Guia_Integracion_Frontend §5.2, §5.4 y §7.1):

1. **`OrganizationCatalogService`** (`core/services/`) pide `GET /catalogs/subsidiarias`, `/ubicaciones`,
   `/cargos`, `/puestos`, `/departamentos` y `/areas` (Core Service; basta una sesión válida). Carga
   perezosa (`ensureLoaded()`, la llama `UserDetail`), una vez por sesión, cada catálogo por separado (la
   falla de uno no vacía los demás); se limpian al cerrar sesión. `ubicaciones` trae `subsidiariaId`:
   `ubicacionesFor()` filtra por las subsidiarias elegidas y `pruneUbicaciones()` quita las ubicaciones de
   una subsidiaria que se deselecciona (solo por acción del usuario, nunca al precargar).
2. **Alta y "Organización" usan el catálogo GLOBAL**, ya no `CatalogService` (que sigue siendo lo que la
   sesión puede ver, para filtros de pantallas operativas): antes un admin solo podía asignar las
   subsidiarias/ubicaciones a las que él mismo tenía acceso.
3. **`department`/`area`/`jobTitle` (texto libre) se retiraron** — el backend ya no los devuelve y los
   ignora en silencio si llegan. `AppUser` guarda `cargoIds`/`puestoIds`/`departamentoIds`/`areaIds`;
   `GET /users/{id}` trae `cargos`/`puestos`/`departamentos`/`areas` como `{ id, nombre }`
   (`organizationIdsFromDetail`) y `PATCH /users/{id}` manda siempre el conjunto completo de las seis
   listas. "Cargo o puesto" se separa en **Cargos** y **Puestos**; los cuatro son multi-select. Se eliminó
   `user-management/data/organization-catalog.ts` (listas fijas del front).
4. **Nombres en modo lectura:** del catálogo y, si un id no está ahí (dado de baja: el catálogo solo trae
   habilitados), del `{ id, nombre }` que trajo el detalle; los multi-select también agregan esas opciones
   para no mostrar ids sueltos.
5. Error nuevo `INVALID_CATALOG_ITEM` (400) en `ERROR_CODE_MESSAGES`; `/catalogs` agregado a
   `proxy.conf.js` (no choca con la ruta `/catalogos` del portal). En una base nueva cargos, puestos,
   departamentos y áreas llegan vacíos hasta que el cliente entregue las listas: el select muestra "Sin
   opciones en el catálogo".

### Actualización: fechas de calendario en hora local + pila DEV v2 con catálogos sembrados

1. **Fechas sin hora (`yyyy-MM-dd`) ↔ `nz-date-picker`: siempre en hora LOCAL** —
   `shared/utils/iso-date.util.ts` (`parseIsoDate`, `toIsoDate`, `toIsoDateOrNull`), compartido por
   `UserDetail` y `Profile`. Antes `new Date('2025-01-10')` se leía como medianoche UTC y en México/Colombia el
   selector mostraba el día anterior (09/01/2025). Todo campo de fecha de calendario nuevo debe usar estas
   funciones, nunca `new Date(iso)` ni `toISOString().slice(0, 10)`.
2. **Sin mock de organización:** `MOCK_USERS` ya no siembra subsidiarias/ubicaciones (ni cargo, puesto,
   departamento, área): llegan del backend (`GET /users` y `GET /users/{id}`).
3. **`dev-env/levantar-backend.ps1`** levanta la pila DEV actual (auth, capture, core, gateway) en el proyecto
   de compose `coctel_dev_v2` (base nueva: DEV reescribió la migración V1). Quita contenedores de pilas anteriores
   con el mismo nombre, pero no sus volúmenes. **`seed-demo-users.sql`** siembra además los 5 roles de la matriz
   7.16 (DEV ya no los trae), `capture_sales` para ADMIN, la subsidiaria Hipermar Fish con sus 2 tiendas de
   Facturiza y los catálogos de cargo/puesto/departamento/área con su asignación por empleado.

### Actualización: `GET /sales` (Resumen de venta) y CRUD de roles (`/roles`)

1. **Resumen de venta sobre `GET /sales`** (Core Service). `SalesApiService` (`sales-dashboard/data`) y
   `SalesDashboardService` traducen los filtros a la query (`dateFrom`/`dateTo` en hora local, `store` = id de
   las ubicaciones del LOGIN, `tenderMedia`/`status` = ids de `SalesCatalogService`, `search` con 300 ms de
   espera) y la tabla **pagina en el servidor** (`nzFrontPagination` apagado, `page` base 1, 10/20/50/100 por
   página). Un cambio de filtro vuelve a la página 1; una consulta nueva cancela la anterior. Se retiraron el
   mock de la pantalla (`MOCK_SALES` sigue solo para la conciliación simulada), el puente por nombre de tiendas
   (`LABEL_TO_STORE`), el puente de filtros y `sale-export.util.ts`.
   - **Exportar** recorre todas las páginas de los filtros actuales (de 100 en 100; no existe
     `GET /sales/export`) y arma el CSV con `sale-list-export.util.ts`.
   - **Drawer:** muestra lo que trae la fila (folio, tipo, fecha y hora, tienda, cliente, medio con pago mixto,
     estado, importes). El detalle completo espera `GET /sales/{id}`.
   - **Empresa (subsidiaria):** select deshabilitado con tooltip: `GET /sales` no filtra por subsidiaria y las
     ubicaciones del login no traen la suya.
   - **Reprocesar:** sigue simulado (`POST /sales/capture` pendiente); su objetivo ya usa el id de la tienda.
2. **CRUD de roles.** `AuthService.createRole/getRole/updateRole/deleteRole`. `RoleCreate` sirve para el alta
   (`/gestion-de-roles/nuevo`, `POST`) y la edición (`/gestion-de-roles/:code`, precarga con `GET`, guarda con
   `PATCH` solo lo que cambió, confirmación con permisos agregados/quitados y a cuántas personas afecta).
   - El nombre se valida contra los roles existentes por nombre y por **código derivado**
     (`user-management/data/role-code.util.ts`, réplica de `toCode` del back); máximo 80 caracteres. La
     pantalla muestra el código que tendrá el rol.
   - Tras editar permisos: recarga del catálogo, `syncFromBackend()` y `renewSession()` si la sesión propia
     tiene el rol (el back propaga el cambio a sus personas).
   - **Baja** (`DELETE`, con confirmación) desde la columna **Acciones** de "Roles y permisos" y desde el
     encabezado de la edición ("Eliminar rol"). Se deshabilita con tooltip mientras el rol tenga personas
     asignadas (el back respondería 409 `ROLE_IN_USE`). La fila completa abre la edición.
   - Códigos nuevos: `ROLE_NOT_FOUND`, `ROLE_ALREADY_EXISTS`, `ROLE_IN_USE`.
3. **`dev-env`:** proyecto `coctel_dev_v3` (la V1 agregó `app_user_special_permission`), siembra de permisos
   especiales y **`seed-demo-sales.sql`**: 168 ventas de prueba deterministas (7 días × 6 tiendas × 4, notas
   crédito, pagos mixtos, los 3 estados), porque la captura real necesita credenciales de Facturiza.

### Actualización: "Reprocesar" = `POST /sales/capture` + ajustes por DEV 541c538

1. **"Reprocesar" conectado** a `POST /sales/capture` (Capture Service), con las mismas condiciones de siempre:
   **un solo día y una tienda específica** (`reprocessTarget`). Body `{ ubicacionIds: [tienda], dateFrom: día }`.
   Es síncrono: la confirmación queda en carga hasta que responde. El aviso sale de `capture-result.util.ts`
   (`describeCaptureResult` / `describeCaptureError`, función pura con pruebas):
   - 200 OK → éxito con conteos (recibidos, nuevos, ya existían); 207 parcial → advertencia con el detalle del día;
   - **502 trae el mismo resultado** (Facturiza no respondió / sin credenciales) → error con su `errorMessage`;
   - 409 (ya se está capturando) y 400/404 → el `detail` del `ProblemDetail`; 403 → falta `capture_sales`.
   Si entraron documentos nuevos, la tabla se recarga (`SalesDashboardService.reload()`).
2. **`SKIP_HTTP_ERROR_ALERT`** (`HttpContextToken` en `http-error-alert.interceptor.ts`): una llamada que muestra
   sus propios errores lo activa y el interceptor no agrega su toast genérico (sí conserva la redirección por
   contraseña pendiente). Lo usa `SalesApiService.capture`.
3. **"Reprocesar" se decide por permiso:** `AccessControlService.canReprocessSales` = `capture_sales` (antes rol
   ADMIN/CONTABILIDAD). Es el permiso que exige el endpoint; con la regla por rol, quien no lo tiene recibía 403.
4. **Roles (DEV 95db1f3):** el nombre se valida como el backend: duplicado solo si otro rol **activo** tiene el
   mismo nombre ignorando mayúsculas y espacios (los acentos cuentan); ya no se compara el código derivado. Al
   crear se muestra "Código estimado" (el backend agrega `_2`, `_3`… si está ocupado). La confirmación de baja ya
   no dice que el nombre queda reservado: queda libre.
5. **Baja de roles con usuarios:** DEV sigue respondiendo **409 `ROLE_IN_USE`** si alguna persona habilitada
   tiene el rol (verificado contra la pila local), así que el botón Eliminar sigue deshabilitado en ese caso.
6. `TenderMediaOption.dianCode?` (código DIAN del medio de pago, `null` si no está homologado).

## Patrón: encabezado de página (en el header de la aplicación) — regla general

**El título de toda pantalla lo pinta `app-header`**, que renderiza un `nz-page-header` a la izquierda de
la búsqueda, las notificaciones y el avatar. Ninguna pantalla usa `nz-page-header`, ni `<h1>` propios, ni
`NzPageHeaderModule`/`NzBreadCrumbModule` para su título. Los estilos del `nz-page-header` viven una sola
vez en `styles.scss` (bloque "nz-page-header"): sin padding ni fondo, título en `--font-heading` 18/600,
flecha circular con hover y breadcrumb en `--color-muted-foreground`. El header mide 72px como mínimo y,
con breadcrumb, también cabe en 72px.

1. **Título y pantalla padre: en la ruta** (`app.routes.ts`, `data`). Una pantalla de primer nivel solo
   declara `title`; una hija añade `parent: { label, path }`, y el header agrega solo la **flecha de
   volver** (navega a `parent.path` con el `Router`, no `Location.back()`; así el `canDeactivate` de la
   pantalla sigue aplicando) y el **breadcrumb** `padre › título`.

   ```ts
   data: { permission: 'view_audit_log', title: 'Historial y auditoría de usuarios',
           parent: { label: 'Administración de usuarios', path: '/usuarios' } }
   ```

2. **Lo dinámico, con `PageHeaderService.bind()`** (`core/layout/header/page-header.service.ts`), en el
   constructor del componente: título que depende de datos (nombre del usuario, "Editar rol"/"Nuevo rol",
   "Gestión de diferencias — Orden X"), `subtitle` (p. ej. "CON-0011 · tienda · periodo" del proceso de
   conciliación) y `actions`. Lo que se pasa a `bind` sustituye lo de la ruta y se quita al destruir el
   componente.

3. **Botones de la pantalla (`actions`)**: se declaran en la propia pantalla como un
   `<ng-template #headerActions>…</ng-template>` (con sus `(click)` y condiciones) y se entregan con
   `viewChild`; el header los pinta a la derecha del título (donde antes iba `nz-page-header-extra`).

   ```ts
   private readonly headerActions = viewChild<TemplateRef<unknown>>('headerActions');
   constructor() { this.pageHeader.bind(() => ({ actions: this.headerActions() ?? null })); }
   ```

4. **Un texto largo de apoyo no va al header**: se queda como un párrafo en el contenido de la pantalla
   (p. ej. la nota de "Catálogos cargados"). El `subtitle` es una sola línea corta.

`/login` y `/cambiar-password` (fuera del shell) quedan como están.

### Actualización: detalle de conciliación y varios reportes (DED, seguimiento v2.0)

1. **Detalle de conciliación** (`/conciliacion/:runId`):
   - arriba, la franja `.summary-strip` de 3 columnas con una línea de reportes ligados;
   - en medio, los 3 KPI `.status-card` clicables;
   - abajo, la tabla del paso 2 en `.table-card` **sin checkbox ni acciones**.
   - Pie alineado a la derecha con "Continuar conciliación" si sigue pendiente. Estado vacío
     centrado con el motivo y el mismo botón.
2. **Paso 1 con varios reportes:** bajo la zona de carga, una lista (`.process-reports`, `role="list"`
   porque es `flex` sin viñetas):
   - cada reporte es una fila con borde de 1px y radio de 8px: banco en 14px y detalle en 12px
     atenuado (archivo, registros, total);
   - a la derecha, "Quitar" (`nzType="text"`, icono de papelera + label).

   Los reportes ya ligados se listan en un `.process-notice` aparte.
3. **"Resultado de la carga" oculta** por ahora (el componente sigue disponible).
4. **Nota crédito en ventas:** bajo el folio, un `.cell-subtitle` en la fuente del cuerpo (la celda es
   monoespaciada) con "Excluida — registro manual" y un tooltip. En el drawer, el campo
   "Contabilización".

### Actualización: alineación con el DED de observaciones (15-oct)

1. **Estado de venta:** `ReconciliationStatusTag` suma "Con diferencia" (`orange`) y "Sin
   coincidencia" (`volcano`). Un código desconocido usa la descripción del backend en gris
   (`default`); ya no se muestra como "Por conciliar".
2. **Reprocesar por rango (CU14):**
   - El botón de la toolbar siempre está habilitado (con `capture_sales`) y abre un modal de 520px
     con label 13px semibold + control a todo el ancho: rango, empresa y ubicación. Bajo los campos,
     una pista con "N ubicaciones × M días = K capturas".
   - Pie del modal: "Cancelar" + "Reprocesar" (icono + label).
3. **Tarea en curso:** `CaptureJobCard` sobre la card de la tabla, con borde izquierdo de 4px
   (primario mientras corre; éxito, advertencia o error al terminar).
   - Mientras corre: un **`<progress>` nativo** con estilo mínimo (`accent-color`, `inline-size:
     100%`).
   - Al terminar: el resumen en `role="status"` (siempre en el DOM) y las capturas con problemas en
     un `<details>` con fondo de advertencia. Botón "Cerrar" solo al terminar.
4. **Resultado de la carga (CU8 paso 6):**
   - Card propia en el paso 2 del proceso, sobre los KPI: título 16px bold, subtítulo con banco,
     archivo y rango.
   - 4 métricas en grid (leídos, incorporados, omitidos por duplicado, con error; esta en rojo si es
     mayor que 0) y las líneas rechazadas en un `<details>` con fondo de error.
5. **Enlace externo (consulta DIAN):** `<a target="_blank" rel="noopener noreferrer">` con icono de
   "abrir fuera" de 14px, `inline-flex` + `gap: 4px`, y un `aria-label` que agrega "(se abre en una
   pestaña nueva)" al texto visible.

### Actualización: conciliación ligada a sus reportes (rama conciliations, 131475b)

1. **Paso 1:** sobre la zona de carga, campo **"Banco o canal"** (label 13px semibold + `nz-select` de
   máx. 320px, `nzLoading` mientras llega `GET /reconciliations/banks`). Varios reportes, uno por banco
   (ver la actualización de "Detalle de conciliación y varios reportes").
   Si la conciliación ya está confirmada, una nota `.process-notice` lo dice y el select queda
   deshabilitado.
2. **Paso 2:** el botón primario del pie dice **"Confirmar conciliación"** (icono de escudo) y usa
   `nzLoading` mientras el backend confirma; con error se queda en el paso 2 con un `message.error`.
3. **Paso 3:** bajo el banner de éxito, `.completion__note` con el código y cuántas ventas quedaron
   conciliadas, con diferencia y sin coincidencia.
4. Las conciliaciones se citan por su **código** `CON-0011` (subtítulo del encabezado, mensajes del
   alta y de "Desconciliar").

### Actualización: proceso con Bancolombia, detalle de venta y roles por permiso (DEV ef1b0de)

1. **Proceso de conciliación** (`/conciliacion/:runId/proceso`) contra `/reconciliation/bank-reports`:
   el paso 1 muestra la vista previa del back en el mismo card de resumen ("Reporte de Bancolombia
   (.xlsx)"); el paso 2 carga, cruza y pinta el resultado del back. Si falla, el card del paso 2 muestra
   el motivo centrado con "Volver a la carga" (default) y "Reintentar" (primary), ambos icono + label.
   El subtítulo de cada línea es la franquicia del banco ("MASTERCARD DEBITO NACIONAL").
2. **Drawer de la venta** (`GET /sales/{id}`): debajo del resumen, secciones con `.sale-drawer__heading`:
   Cliente y Comprobante fiscal en `.info-fields`; Productos, Pagos, Descuentos y propinas e Impuestos
   en `nz-table` `nzSize="small"` sin paginación (`nzScroll.x = max-content`, montos `.font-mono` a la
   derecha). El CUFE parte la línea (`.sale-drawer__cufe`). Carga y error van como `.sale-drawer__note`.
3. **Roles y permisos** se muestra con `manage_roles` (menú, buscador y ruta), sin exigir el rol ADMIN.

### Actualización: "Conciliación bancaria" conectada a `GET` / `POST /reconciliations` (DEV 01197b1)

1. **Tabla en el servidor:** filas de `GET /reconciliations`, paginación `nzFrontPagination=false`
   (10/20/50/100), filtros de estatus y fecha de creación enviados al back. Columna nueva **"Ventas"**
   (`salesCount`, `.font-mono` alineada a la derecha). Si falla la carga: `nzNoResult` "No se pudieron
   cargar…" y botón "Reintentar" (icono + label) en el toolbar.
2. **"Nueva conciliación"** se muestra con `create_reconciliation`. El modal pide Empresa, Tienda y Periodo
   (el banco se elige en el paso 1 del proceso); "Iniciar conciliación" usa `nzLoading`
   mientras responde y el modal no se cierra con error (aviso con `NzMessageService`: advertencia en 409).
3. **Desconciliar** sigue solo en la sesión (sin endpoint); los textos citan la conciliación como `#id`.
4. **Bitácora:** una entrada sin usuario afectado (p. ej. "Conciliación creada") muestra "—" en la
   columna "Usuario".

### Actualización: "Catálogos cargados" conectada a `GET /catalogs` y `GET /catalogs/items` (DEV fae5944)

1. **Datos reales:** la tabla sale de `GET /catalogs` (35 catálogos: 6 NetSuite, 2 internos, 27 DIAN) y el
   Drawer de `GET /catalogs/items`. Se retiraron `catalogs-mock.data.ts`, `country-catalogs.mx|co.ts` y
   `catalog-filter.util.ts`.
2. **Tipos del backend:** el filtro y la columna "Tipo" usan `DIAN` / `NETSUITE` / `INTERNAL` ("Catálogo fijo
   DIAN", "Sincronizado desde NetSuite", "Interno del sistema"); "Origen" muestra `origin` tal cual. El select
   lleva `[nzDropdownMatchSelectWidth]="false"` para que las opciones no se corten.
3. **Búsqueda y paginación en el servidor:** la búsqueda de la lista y la del Drawer esperan 300 ms (borrarlas
   aplica en el acto) y llevan `maxlength="100"` (límite del back). La tabla del Drawer pagina en el servidor
   (`nzFrontPagination=false`, 10/20/50/100) con `nzScroll.x = max-content` porque cada catálogo trae sus
   columnas; abrir otro catálogo limpia la búsqueda y vuelve a la página 1.
4. **Formato por tipo de columna** (`catalog-value.util.ts`): `datetime` → `dd/MM/yyyy HH:mm`, `boolean` →
   Sí/No, `number` tal cual (códigos e ids, con `.font-mono` y alineado a la derecha), vacío → "—".
5. **Sin permiso propio:** como en el back, la pantalla la ve cualquier persona con sesión (ruta sin
   `data.permission`, menú y buscador sin condición). `homeRoute()` cae en `/catalogos` si no hay otra pantalla.
6. **Error de carga:** `nzNoResult` cambia a "No se pudieron cargar…" y aparece "Reintentar" (icono + label) en
   el lugar del contador o junto a la búsqueda del Drawer.

### Actualización: NetSuite en ventas, capturas del día y descripción del rol (DEV, seguimiento v4.0)

1. **Estado de NetSuite** (`IntegrationStatusTag`, `shared/components`): `nz-tag` con el texto del back y
   color por código: pendiente `default`, enviada `blue`, contabilizada `success`, con advertencia
   `warning`, con error `error`, excluida `purple`. En "Resumen de venta" es la columna **"NetSuite"**
   (la de conciliación pasa a llamarse **"Conciliación"**) y el campo "Contabilización" del drawer, para
   toda venta. La nota crédito ya no lleva el subtítulo bajo el folio: lo dice su tag, con tooltip.
2. **Filtro "NetSuite"**: `nz-select` con `[nzDropdownMatchSelectWidth]="false"` (los textos del back son
   más largos que el control) y primera opción "NetSuite: todos".
3. **Tabla de ventas sin scroll horizontal** (cabe desde 1024px): sin columna "Acciones" (la fila abre el
   detalle con clic, Enter o Espacio), folio + fecha y hora en la celda principal (`.cell-title` +
   `.cell-subtitle`), cliente truncado a 95px, texto 13px y `padding-inline` 4px (8px antes de cada
   importe), y los tags de estado sin margen derecho, partiendo línea con máximo 120px.
4. **Drawer "Integración con NetSuite"**: `.info-fields` (Cash Sale, contabilizada, código, tipo) y el
   mensaje en un bloque `--color-muted` de radio 8px. Un valor que debe leerse completo (el tipo de error)
   usa `.sale-drawer__wrap` en vez del `ellipsis` de `.info-field__value`.
5. **Folios por día en la Bitácora de captura** (sustituye al drawer "Capturas del día", retirado del
   Dashboard el 17-Dic-2026): "Folios" solo con lo recibido (`.cell-list` por serie: `.cell-title` prefijo
   y tipo + `.cell-subtitle` rango y recibidos, sin partir línea) y "Folios faltantes" con un `nz-tag`
   `warning` «N faltantes» y, por serie, los rangos en `--color-tag-warning-fg` (3 visibles + «y N más» con
   tooltip); «Ninguno» con 0 y "—" con `null`. Ver `docs/codigo/ventas.md#servicio-de-folios`.
6. **`.chip--warning`** (`_chip.scss`): variante de aviso del chip de solo lectura con los tokens fijos de
   tag (folios no recibidos > 0).
7. **Descripción del rol**: `textarea` junto al nombre con contador "N / 300" y `field-sizing: content`
   (2 a 6 líneas, `resize: vertical`). En "Roles y permisos" va como un `.cell-subtitle` más bajo el
   código (máx. 320px).
8. **Paginación**: el selector de tamaño dice **"10 líneas"** en toda la app (`NZ_LOCALE` en
   `app.config.ts`, `Pagination.items_per_page`), en vez de "10 / página".
9. **`color-scheme`** en `:root` (`light`) y `html.dark` (`dark`): las barras de scroll y los controles
   nativos siguen el tema; antes salían claras en modo oscuro.

## Patrón: creación de roles (`/gestion-de-roles/nuevo`) + `nz-collapse` estándar

`features/user-management/roles-permissions/role-create/` ("Nuevo rol", pantalla hija de
"Roles y permisos" — flecha de volver + breadcrumb). Misma protección que su
padre (`manage_roles` + rol ADMIN, ver la sección siguiente); el botón "Nuevo
rol" vive en el encabezado de "Roles y permisos" (ya no en `user-list`).

1. **Arriba, una card con nombre + contador + crear** (`.role-create__bar`):
   input "Nombre del rol" (Reactive Forms: requerido, máx. 50, no repetido
   contra `GET /roles` sin distinguir mayúsculas/acentos), contador "N permisos
   asignados de T" y botón "Crear rol" (icono + label, ver "Patrón: botones"
   punto 5), deshabilitado sin nombre válido o sin permisos.
2. **Confirmación con `NzModalService.confirm()`** y `nzContent` como
   `TemplateRef`: nombre del rol, permisos por módulo (solo módulos con al
   menos uno) y total.
3. **Sin `POST /roles` en el back** (Guía de endpoints §4: los roles se cargan
   por migración). Al aceptar NO se simula un guardado: un `nz-message` avisa
   que el rol no se guardó por falta del endpoint. El día que exista, solo
   cambia el `nzOnOk` (llamar al servicio y recargar `AccessCatalogService`).
4. **Abajo, permisos en `nz-collapse`** — un panel por `module` de `GET
   /permissions` (`AccessCatalogService.permissionGroups`, nunca una lista
   propia). Header: nombre del módulo + `nzExtra` con "marcados / total" (se
   tiñe de `--color-primary` cuando hay al menos uno). El primero abre por
   defecto. Contenido: `<table class="permission-table">` plana con look de
   `nz-descriptions` con borde: Código (mono) y Descripción sobre
   `--color-muted` (como las etiquetas), check sobre `--color-card`; checkbox
   en el encabezado para marcar/desmarcar el módulo (con estado indeterminado).
   Los checkboxes sin texto visible llevan su nombre en un `.visually-hidden`
   dentro del `label` (un `aria-label` en el `label` no llega al `input`).
5. **`nz-collapse` estándar (puente global en `styles.scss`, primer uso)**: sin
   borde exterior ni radius propio (vive dentro de una card con padding 0),
   CON divisor entre paneles y CON divisor entre header y contenido
   (`border-top` del panel, que la variante `nzBordered=false` de Ant quita),
   todo en `--color-border`; hover del header en `--color-muted`. Gotcha:
   `ng-zorro-antd.min.css` trae una regla suelta `.ant-collapse
   .ant-collapse-header { padding: 0 !important }` — el puente usa `html body`
   + `!important` para ganarle. La flecha va por `[nzExpandedIcon]` con un SVG
   propio (chevron) y gira 90° por CSS con `.ant-collapse-item-active`.
   `nz-checkbox` sigue sin bridge (azul de Ant), igual que en el resto de la app.

## Patrón: "Roles y permisos" (`/gestion-de-roles`) — pantalla exclusiva de un rol

`features/user-management/roles-permissions/` — entrada propia en el menú lateral (escudo con
check, después de "Usuarios") y en el buscador del Header.

1. **Solo ADMIN, no solo un permiso.** `manage_roles` también lo tiene ALTAS,
   así que el permiso no alcanza. `permissionGuard` acepta ahora un
   `data.role` opcional ADEMÁS de `data.permission` (`{ permission:
   'manage_roles', role: 'ADMIN' }`), resuelto por
   `AccessControlService.hasRole()` con el rol REAL del backend
   (`auth.currentUser().roles`, mismo criterio que `canReprocessSales`). El
   menú (`hasPermission(...) && hasRole('ADMIN')`) y `SearchablePage.role` usan
   la misma regla. Sin el rol: rebota a `homeRoute()` como cualquier permiso.
2. **Tabla** — es la tabla de referencia de la "Regla general: tablas" (abajo):
   un rol por fila. Columnas: **Rol** (nombre + código en mono), **Permisos**
   (los `defaultPermissions` de `GET /roles`, con la descripción de `GET
   /permissions` vía `permissionLabel()`, lista en dos columnas con viñeta
   `--color-primary`) y **Usuarios** (encabezado con `colspan="2"`: una celda
   con el chip indicador "N usuarios", centrado, y otra con la lista en dos
   columnas de avatar + nombre, enlazado a su detalle).
3. **Usuarios por rol** = `UserManagementService.allUsers` filtrado por
   `roleIds` — la misma colección de "Administración de usuarios"; la
   pantalla dispara `syncFromBackend()` al entrar (igual que `UserList`).
4. **Gotcha de rutas: nunca una ruta del portal que empiece igual que una del
   API.** En desarrollo `proxy.conf.js` manda al Gateway todo lo que EMPIECE
   con `/auth`, `/users`, `/roles`, `/permissions`, `/audit-log` o `/sales`
   (comparación por prefijo). La primera versión de esta pantalla usaba
   `/roles`: navegando dentro de la app funcionaba, pero una carga directa
   (F5 o URL escrita) devolvía el 401 "Whitelabel Error Page" del Gateway.
   Incluso `/roles-y-permisos` chocaría. Por eso `/gestion-de-roles` — mismo
   criterio que `/usuarios` frente a `/users`.

## Regla general: tablas (referencia: "Roles y permisos")

Toda tabla nueva sigue estas características — se derivan de la tabla de
`features/user-management/roles-permissions/` y complementan "Patrón: card de tabla". Las clases
de celda viven en `shared/styles/_data-table.scss` y el chip en
`shared/styles/_chip.scss` (`@use` de ambos en el `.scss` de la pantalla).

1. **Contenedor**: `<nz-card class="table-card" [nzBodyStyle]="{ padding: '24px' }">`
   SIEMPRE — **la tabla nunca va pegada a la card** (24px a los lados, arriba y
   abajo). Con filtros: `.toolbar` + `.table-bleed` (la línea divisoria cruza la
   card, las celdas conservan los 24px). Sin filtros: la tabla directo, sin
   `.table-bleed` ni un `.toolbar` vacío para fingir espacio.
2. **`nz-table`**: `nzSize="middle"`; header sin fondo y sin línea vertical
   (heredado de `.table-card`). `[nzLoading]` atado al estado de carga y
   `[nzNoResult]` con texto propio que distingue "falló la carga" de "no hay
   datos" (nunca una fila `@empty` propia: saldría duplicada). Conjunto chico y
   acotado (catálogos como roles) → `[nzShowPagination]="false"` +
   `[nzFrontPagination]="false"`; lista que crece → `[nzPageSize]="10"`.
3. **Anchos**: columnas de contenido acotado con `style="width: …"` en el `th`
   (o en el `td` de una sub-celda); la columna con más texto queda libre y
   absorbe el resto. Texto libre de una sola línea → `.col-truncate` +
   `[attr.title]`.
4. **Celda principal** (identifica la fila): `.cell-title` (600, foreground) +
   `.cell-subtitle` debajo (12px, muted; código en `.font-mono`).
5. **Varios valores en una celda**: `ul.cell-list` (lista vertical, 6px entre
   ítems); si la lista puede crecer, `.cell-list--two-columns` (CSS `columns:
   2`, se lee de arriba abajo y luego la segunda columna, un ítem nunca se
   parte). Esas celdas y las de su fila llevan `.cell-top` (`vertical-align:
   top`) para que todo arranque a la misma altura.
6. **Indicadores** (conteo, estado de solo lectura): en su PROPIA celda con
   `.cell-indicator` (centrado horizontal y vertical, 140px), aunque el resto de
   la fila esté arriba. Si el encabezado agrupa indicador + detalle, el `th`
   lleva `colspan` y `.text-center`. El indicador es un `.chip` — mismas
   métricas que `StatusChip` (pastilla, 12px/600, padding 2px 10px) pero SIN
   menú, chevron ni cursor de acción: solo muestra. `.chip--primary` cuando el
   valor es > 0 (borde/texto `--color-primary`); en 0, el `.chip` neutro
   (`--color-muted`). Si el chip debe cambiar algo, no es `.chip`: es un
   `StatusChip`.
7. **Referencias a personas**: `nz-avatar nzSize="small"` (foto o iniciales con
   `avatarTokensFor`) + nombre como enlace a su detalle, con ellipsis y
   `[attr.title]`.
8. **Números** siempre `.font-mono`; colores solo con tokens (`var(--color-*)`).

## Patrón: conciliaciones (tabla de corridas + modal "Nueva conciliación" + comparativa)

`/conciliacion` (`features/reconciliation-dashboard/`) lista **conciliaciones** (corridas), no
totales por día. Una conciliación (`ReconciliationRun`, `data/reconciliation-run.model.ts`) es
**empresa + restaurante (tienda) + periodo** con su fecha de creación y un estatus.

1. **Tabla** (sigue "Regla general: tablas": `.table-card` con padding 24px, `.toolbar` +
   `.table-bleed`, `nzSize="middle"`, `.col-truncate` + `title`, indicador en su propia celda
   `.cell-indicator`). Columnas: **Fecha** (de CREACIÓN, no del periodo), **Empresa**,
   **Restaurante**, **Periodo** (`dd/MM/yyyy – dd/MM/yyyy`), **Estatus**, **Comentarios** (`ReconciliationRun.comments`, `.col-truncate` + `title`, "—" si está vacío) y **Acciones**. Sin KPIs arriba de la tabla (se retiraron: `ReconciliationService` ya no tiene `tenderMediaStatuses`/tendencias y el `.scss` ya no hace `@use` de `kpi-card`/`status-dot`). Filtros:
   estatus y rango de la fecha de creación (el placeholder lo dice: "Creada desde/hasta"). La fila
   entera lleva a la comparativa, igual que "Ver" (la celda de acciones corta la propagación).
2. **Estatus: `ReconciliationRunStatus` = `conciliado | pendiente | desconciliado`** y su propio
   tag (`run-status-tag`, success/warning/error). Es DISTINTO de `ReconciliationStatus`
   (`conciliado | desconciliado | por_conciliar`, el estado por día + medio de pago que pinta
   `sales-dashboard`): aquí el tercer valor es "Pendiente" y el estado es de la corrida completa.
3. **Acciones** (iconos + tooltip, `.row-actions`; reglas en `reconciliation-run.util.ts`):
   **Ver** siempre (→ `/conciliacion/:runId`); **Desconciliar** solo `conciliado`
   (`canDesconciliar`, confirmación con `NzModalService.confirm()` → `desconciliado`);
   **Descargar** solo con la conciliación **completada** (`canDownload`: conciliado o
   desconciliado, NUNCA pendiente) y además con el permiso `export_reports` (como "Exportar" en
   Resumen de venta). Hoy baja un CSV con los datos generales de la conciliación
   (`buildRunCsv`) — el detalle de movimientos entra con la comparativa. "Completado" no es un
   estatus del producto; se interpretó como "ya terminó" = no pendiente.
4. **Botón "Nueva conciliación"** (`nzType="primary"`, icono de banco + label, regla de botones "icono + label"), en
   el `.toolbar` a la derecha tras `.toolbar__spacer`. Reemplaza a "Importar" y conserva su
   permiso (`import_settlements`: no hay uno propio para iniciar conciliaciones).
5. **Modal "Nueva conciliación"** en dos secciones (`.new-reco`, grid de 2 columnas; 1 en
   ≤ 640px): **izquierda**, en columna, "Empresa" y "Tienda" (selects) y "Periodo"
   (`nz-range-picker`) + el botón primario "Iniciar conciliación" (deshabilitado hasta tener los
   tres); **derecha**, una `nz-card` (`.new-reco__hero`) con borde SÓLIDO `2px
   var(--color-primary)` — lleva su propio `!important` porque el puente de `.ant-card` también
   lo usa (mismo gotcha de "Patrón: card base") — y, centrado y en columna, el icono de banco
   sobre un recuadro `--color-secondary` (trazo `--color-on-secondary`), el título en negritas
   "Conciliación Bancaria y de ingresos" y el subtítulo "Compara ventas de sistemas POS con
   archivos bancarios". La separación con el borde del modal es el padding de 24px del propio
   `.ant-modal-body`. Empresa/Tienda salen de `CatalogService.subsidiarias()/ubicaciones()` (los
   catálogos reales del login, regla de "Catálogos reales"), con la tienda filtrada por la empresa elegida (la
   subsidiaria de cada ubicación sale de `OrganizationCatalogService`) y deshabilitada sin empresa. Iniciar crea la conciliación en `pendiente` con
   `createdAt` = hoy real (local, `toIsoDate`), cierra el modal y navega a `/conciliacion/:runId/proceso` (punto 9). El icono de banco es `.bank-badge` (`shared/styles/_bank-badge.scss`, 64px, radius 16px, `--color-secondary`), compartido con la pantalla de proceso.
6. **`ReconciliationRunsStore`** (`root`, en memoria, semilla `MOCK_RECONCILIATION_RUNS`): lo leen
   la tabla y la comparativa, que son rutas con servicios distintos. Sin endpoint todavía.
7. **Comparativa** (`reconciliation-compare/`, `/conciliacion/:runId`, permiso
   `view_reconciliation`): pantalla hija (flecha + breadcrumb "Conciliación bancaria › Comparativa
   POS vs. banco") con el resumen de la conciliación (`.summary-strip`) y un espacio reservado:
   **la comparativa de movimientos POS vs. banco está pendiente por definir**. Id inexistente →
   mensaje + enlace de vuelta. La ruta no choca con `/conciliacion/:tenderMedia/diferencias/:orderId`
   (distinta cantidad de segmentos).
8. **Fuera de la pantalla desde este cambio**: ya no hay entrada UI a "Gestión de diferencias"
   (su ruta sigue viva) ni a "Ver detalles" por día.
9. **Proceso paso a paso** (`reconciliation-process/`, `/conciliacion/:runId/proceso`, permiso
   `import_settlements`): pantalla hija (flecha + breadcrumb "Conciliación bancaria › Nueva
   conciliación"; la flecha sale del proceso a la tabla, no es un "Anterior") con `nz-steps` de **3 pasos**, cada uno con título, icono (SVG en `ng-template`) y descripción. Reglas: **solo se
   cambia de paso con "Siguiente"** (los steps NO son clicables: sin `(nzIndexChange)` ng-zorro no
   los vuelve botones) y **no hay "Anterior"**; en el paso 3 el botón es "Finalizar" y vuelve a la
   tabla. La conciliación ya existe (`pendiente`) desde el modal.
   - **Paso 1 · "Carga de archivos"**: grid de 2 columnas (1 en ≤ 768px), una `nz-card` por archivo
     (padding 24px, borde/radio/sombra del puente global).
     - **Card 1 "Archivo Bancario"**: `.bank-badge` + a su derecha "Archivo Bancario" / "Extracto
       bancario"; debajo, el botón `.import-dropzone` de "Gestión de diferencias" con el label en dos
       filas (`.import-dropzone__label`: "Arrastra tu archivo aquí" / "o selecciona un archivo" en
       `--color-primary`, `.import-dropzone__hint`) que acepta arrastrar y soltar (`dragover`/`drop`
       en `.import-dropzone-row`, realce `.import-dropzone--over`) o elegir con el selector; **solo
       `.xlsx`** (lo que se suelta se valida igual); debajo, el nombre del archivo con un check verde y
       "Archivo cargado correctamente".
     - **Card 2 "Banco (extracto bancario)"**: `.bank-badge` + esa leyenda, fijos desde que aparece
       el paso. Al cargar el archivo: `nz-spin` ("Revisando el archivo…") mientras se lee; luego, en
       columna, "Total de registros" (líneas de movimientos, sin el encabezado), "Total de
       movimientos" (suma de la columna N "VALOR TOTAL", `money`) y "Rango de fechas" (menor–mayor
       "FECHA DE CANJE"), y debajo la **leyenda del resultado** (icono + texto): "Archivo válido"
       (`.status-legend-success`); "Archivo inválido" (`-error`: faltan columnas, que se listan
       TODAS en una lista con scroll, o no hay movimientos); "Campos faltantes" (`-warning`: lista con
       scroll de TODAS las filas con un campo ilegible, "Fila N: CAMPO") o "Error en el archivo"
       (`-error`: no se pudo leer). Las filas de resumen solo salen con un archivo válido. Botón de
       carga y resultado son los componentes `BankFileDropzone` y `StatementResult`
       (`reconciliation-dashboard/components/`), reutilizados por "Reconciliar".
     - **Formato por ahora**: el "Reporte Conciliar" de Bancolombia
       (`bancolombia_Reporte_Conciliar_<AAAAMMDD>_<AAAAMMDD>.xlsx`, 27 columnas A–AA con encabezado,
       un movimiento por fila). `data/bank-statement.util.ts` (`analyzeBancolombiaReport`, puro) lo
       revisa; `BankStatementReader` lo lee con `read-excel-file` (import dinámico: fuera del bundle
       inicial) y es el punto a sustituir cuando haya otro banco/formato. El periodo del archivo es el
       de la FECHA DE CANJE (coincide con el del nombre), no el de la transacción.
     - **"Siguiente"** queda deshabilitado hasta que el extracto sea `valid`.
   - **Paso 2 · "Validación"**: al pulsar "Siguiente" en el paso 1 se "envía" el extracto al back
     (`ReconciliationProcessApi.submitBankStatement`, SIMULADO con `timer(10 s)`; sin endpoint
     todavía — reemplazar el cuerpo por el HTTP real). Mientras espera: engranes SVG girando en
     sentidos opuestos (`.gears`, se detienen con `prefers-reduced-motion` y al terminar), título
     en negritas "Procesando información...", dos subtítulos en gris ("Estamos unificando los datos
     del Punto de venta y el banco." / "Esto puede tomar unos segundos.") y un `nz-progress` que
     sube 10% por segundo hasta el 80%; el resto llega con la respuesta (100%). "Siguiente" queda
     deshabilitado hasta esa respuesta. `nz-progress` no usa `nzStatus="success"` (pintaría un
     `nz-icon`, y el proyecto no registra iconos de ng-zorro).
   - **Resultado (mismo paso, al responder el back)**: la animación de espera se REEMPLAZA por el
     resultado POS vs. banco, que la respuesta trae YA ARMADO (`SubmitBankStatementResponse.result`,
     `ReconciliationResult`: conteos, porcentajes y estado de cada línea — el front solo pinta; la
     simulación vive en `data/reconciliation-result.mock-data.ts` y usa las ventas/liquidaciones
     compartidas del POS, así cada referencia existe también en "Gestión de diferencias"):
     - **3 KPI** en fila (1 columna ≤ 768px): `nz-card.status-card` + `.status-card-success|warning|error`
       (`shared/styles/_status-card.scss`: fondo/borde con los tokens `--color-tag-*`, con `!important`
       por el puente de `.ant-card`). Interior "icono + columna de dos filas": etiqueta
       (Coincidencias / Diferencias / Sin coincidencias, en ese orden de semáforo) y `1,120 (90.1%)`.
     - **Tabla** (regla general de tablas: `.table-card` 24px, `nzSize="middle"`, 10 por página):
       checkbox (todos / indeterminado / por fila), Fecha, Referencias (referencia + medio de pago como
       subtítulo), POS y Banco (`money`; el banco es la suma de sus movimientos, con "N movimientos" y
       " · ajustado" debajo, y "—" si no hay), Estado (`ResultStatusTag`: Coincide / Diferencia /
       Sin coincidencia = success / warning / error) y Notas (comentario registrado o "—"). Mapeo de estados:
       `matched`→coincide, `amount_mismatch`→diferencia, `sale_only`/`settlement_only`→sin coincidencia.
     - **Marcado de líneas**: las `coincide` se marcan con su checkbox; las `diferencia` y
       `sin_coincidencia` tienen el checkbox deshabilitado hasta que se registre una acción en su
       detalle (que además las marca). El checkbox de cabecera marca solo las marcables. **"Siguiente"
       exige la respuesta del back y TODAS las líneas marcadas**; el pie muestra "N de M líneas
       marcadas".
     - **Indicadores como botones**: cada card de KPI (los 3 de semáforo y "Por gestionar") es un botón
       (`role="button"`, `aria-pressed`, `.status-card--clickable`). Al pulsarlo, sus líneas pasan a ser
       las primeras de la tabla —las demás siguen después, cada grupo en su orden— y el KPI queda con un
       anillo (`.status-card--active`); volver a pulsarlo quita el orden. Siempre vuelve a la página 1.
       "Por gestionar" sigue a las líneas con el checkbox bloqueado, así que se reordena al ir
       registrando acciones.
     - **Indicador "Por gestionar"**: cuarta card neutra (`.status-card-neutral`) en la fila de KPI
       con las líneas cuyo checkbox sigue bloqueado.
     - **Click en una línea** abre un `nz-drawer` (80%) con `LineDetail`: dos `nz-card` con `.bank-badge`,
       **POS (1/3)** (en columna: Referencia, Monto, Concepto y Método de pago) y **Banco (Movimientos)
       (2/3)**: una venta POS puede tener VARIOS movimientos bancarios (1 a muchos), así que el banco es
       una `nz-table` (Fecha, Referencia + concepto como subtítulo, Monto; 3 filas visibles y scroll con encabezado fijo) con un chip
       con el conteo ("3 movimientos"), "Total banco" debajo y una barra "Cubre el X% del monto del POS"
       (color del semáforo, topada en 100%). Una columna ≤ 1000px. Debajo, en la misma fila, la **diferencia** (un tercio: card de
       semáforo con el valor grande y la etiqueta "Diferencia" debajo) y **"Notas"** (dos tercios; patrón
       `.info-field`: icono + "Notas" arriba y el texto abajo, que pasa a ser un input al elegir "Ajustar
       monto" o "Reconciliar"), y bajo ellas los botones (al fondo de la columna, alineados con la card de diferencia;
       "Confirmar ajuste" a la derecha de la fila). `coincide`: sin acciones y notas de solo lectura. `diferencia`/
       `sin_coincidencia`: "Marcar pendiente" (registra y cierra), "Ajustar monto" (muestra
       "Transacciones bancarias candidatas"; con los movimientos actuales del banco ya seleccionados y 5 sugeridos
       sin seleccionar; la tabla del banco lista lo seleccionado y la Diferencia pasa a ser POS − su suma, y "Confirmar ajuste" los guarda junto con la
       nota: la tabla del paso y el detalle reabierto muestran lo ajustado, y las notas aparecen en la
       columna "Notas") y "Reconciliar" (botón de carga igual al del
       paso 1, mismo `.xlsx` y misma revisión; con archivo válido aparece "Confirmar reconciliación" bajo
       el resumen y, al pulsarlo, resumen y botón se reemplazan por la pantalla de carga
       `ProcessingIndicator` —engranes + barra, la misma del paso 2—). En los dos últimos las
       notas se activan y deben ser un motivo real (`validateNote`: mínimo 10 caracteres y dos
       palabras; un "." o una letra no habilitan el botón). Exigen `manage_differences`. Con la acción
       ya registrada el detalle es de solo lectura, pero conserva la selección y la nota.
     - **"Descargar"** (pie, antes de "Siguiente", solo con resultado): CSV con BOM de TODAS las
       líneas de la tabla (`buildResultCsv`: Fecha, Referencia, Medio de pago, POS, Banco, Movimientos banco, Estado, Notas;
       refleja los ajustes),
       `conciliacion_<runId>_resultados.csv`.
   - **Salir con cambios**: `confirmLeaveGuard` (`canDeactivate` de la ruta) pide confirmación
     (`NzModalService.confirm`, "¿Salir de la conciliación?" — "Los cambios realizados se perderán
     si regresas a la página de conciliación") cuando hay un archivo cargado, salga por donde
     salga (flecha, breadcrumb, menú lateral, "atrás" del navegador; el texto dice "sales de esta
     pantalla" si el destino no es `/conciliacion`). "Finalizar" sale sin preguntar. La conciliación
     ya creada (`pendiente`) NO se elimina al salir. El componente necesita `NzModalModule` en sus
     imports para inyectar `NzModalService`.
   - **Botones "Siguiente"** (todos los pasos) y "Nueva conciliación": `nzType="primary"`, icono
     antes del label, igual que "Iniciar conciliación".
   - **Paso 3 · "Resultado"** (al pulsar "Siguiente" con todas las líneas marcadas): un banner
     de éxito de ancho completo (icono + "¡Conciliación completada!" / "Todos los movimientos han sido
     conciliados correctamente"), un divisor tenue y 4 métricas en columna (nombre en gris arriba, valor
     grande en negritas debajo): Total POS, Total banco (vienen del back), Diferencias resueltas y
     Conciliados con su porcentaje entre paréntesis. "Finalizar" vuelve a la tabla.
   - El archivo solo se lee en el navegador (vive en un signal del componente); aún no se envía a ningún lado.

## Pendientes / deuda conocida al cerrar este módulo

1. Borde de `nz-range-picker` no refleja `--color-border` (ver arriba).
2. Página de override: [`pages/login.md`](pages/login.md) — la pantalla de
   login vive fuera de `Shell` (dos paneles, sin header), documentada ahí.
   Sigue el mismo patrón si un módulo futuro necesita desviarse de este
   MASTER.
3. El header de `Shell` (`shell.html`/`.scss`) no tiene breakpoint móvil — en
   `max-width: ~480px` el título "Conciliación Bancaria" se envuelve y queda
   detrás de los botones de acción del header. Preexistente (se reproduce
   también en `reconciliation-dashboard`, no es algo que haya introducido
   `difference-management`) — pendiente de una pasada de responsive en
   `shell.scss`, fuera del alcance de los módulos hechos hasta ahora.
4. El `Menu` lateral (`core/layout/menu/`) tampoco tiene breakpoint móvil —
   en pantallas angostas el ancho fijo (64px contraído / 220px expandido)
   sigue empujando el contenido igual que en desktop, sin volverse un
   drawer/overlay como sería lo esperado en móvil. Mismo criterio que el
   punto anterior: pendiente de la misma pasada de responsive general,
   fuera del alcance de agregar el Menu en sí.
5. "Gestionar" sobre un grupo "Desconciliado" sin una orden `sale_only`/
   `amount_mismatch` real detrás (desconciliado a mano, o una anomalía
   `settlement_only` pura) aterriza en el estado vacío de
   `difference-management`, no en una pantalla de resolución funcional — ver
   "Simplificación a 3 estados" arriba.
6. **`sales-dashboard` mezcla normativa mexicana y colombiana**: el "Resumen
   de la venta" ahora identifica al cliente y factura ante la DIAN
   (Colombia), pero `SALE_TAX_RATE` (`sale.util.ts`) sigue en 16% ("IVA
   estándar México" en su comentario — el IVA general colombiano es 19%) y
   TODOS los montos de la pantalla siguen formateados con `currency: 'MXN'`
   (4 archivos de la app, no solo `sales-dashboard`). No se tocó al agregar
   la identificación fiscal/factura electrónica porque cambiar la tasa y la
   moneda es un cambio transversal bastante más grande (recalcular los
   montos ya afinados de `sales-mock.data.ts` para seguir cumpliendo las
   invariantes de arriba, revisar los 4 archivos con `'MXN'`) que no se pidió
   explícitamente — pendiente si el negocio real es 100% colombiano.
7. **Ningún estado de `UserManagementService` sobrevive una recarga dura de
   página (F5/URL escrita a mano) — preexistente, no algo que haya
   introducido `mustChangePassword`**: `usersSignal`/`auditLogSignal` se
   inicializan desde el `MOCK_USERS`/`MOCK_AUDIT_LOG` importados en CADA
   bootstrap de la app; los cambios en memoria (roles, estado,
   `clearMustChangePassword`, lo que sea) no tocan esos arrays originales,
   así que una recarga los pierde TODOS, no solo los de esta sesión — muy
   fácil de confundir con un bug real al probar a mano (pasó verificando
   este mismo módulo: navegar por URL en vez de por link/botón in-app hace
   recarga dura y "revierte" el cambio recién hecho). `AuthService` es la
   única excepción real: la sesión (tokens incluidos) sobrevive vía
   `sessionStorage` — las credenciales YA NO viven en el frontend (login
   real contra coctel-del-mar, ver "Actualización: login apuntado al
   backend real" arriba). Si algún día importa que
   `user-management` persista entre recargas sin backend real, la solución
   es la misma que ya usa `AuthService`: `sessionStorage`/`localStorage`,
   no cambiar cómo se inicializan los signals.

### Actualización: `main` sin datos mock y Colombia por defecto

1. **`main` = DEV + limpieza.** `main` dejó de ser la rama con backend simulado: recibe DEV tal cual
   y encima quita los datos falsos y fija Colombia. DEV conserva su configuración.
2. **Sin datos mock en la app.** `UserManagementService` arranca vacío y se llena con `GET /users`;
   el login ya no lista cuentas de desarrollo (están en `dev-env/seed-demo-users.sql`); la ruta
   `conciliacion/:tenderMedia/diferencias/:orderId` y su pantalla se quitaron (solo funcionaban con
   ventas y liquidaciones mock). La resolución de diferencias sigue dentro del detalle de línea, con
   los movimientos que trae el back más el CSV.
3. **Fixtures solo de pruebas** en `src/testing/fixtures/` (excluidos del build por
   `tsconfig.app.json`). Las secciones anteriores que citan `*-mock.data.ts` o `shared/mock-data/`
   describen la historia; esos archivos ya no existen en `src/app`.
4. **País por defecto: Colombia** (`environment.ts`). México: `environment.mx.ts`, configuración
   `mx` (`pnpm start:mx`, `pnpm build:mx`). El punto 4 de "Vercel + país" queda invertido: un proyecto
   de Vercel sin cambios compila Colombia y el de México usa `pnpm run build:mx`.

### Actualización: módulo "Bitácoras" (maqueta en DEV) y submenú desplegable

1. **Submenú en el menú lateral.** "Bitácoras" es el primer grupo desplegable del menú: botón con
   icono + etiqueta + chevron (`aria-expanded`/`aria-controls`) y debajo sus enlaces con sangría a la
   altura de la etiqueta (`.app-menu__sublink`, 34px de alto, peso 500). Sigue siendo navegación
   propia (`.app-menu__link`), no `nz-menu`: el "Inline menu" de ng-zorro es la referencia visual, no
   el componente. Detalle en `docs/codigo/layout-y-tema.md#submenu-bitacoras`.
2. **Pantallas.** `features/logs/log-viewer` sigue la regla de tablas: `.table-card` con `.toolbar`
   (texto, ubicación, rango de días, estado) + `.table-bleed`, celda principal título + subtítulo,
   estados con `nz-tag`, conteos con `.chip`. Las filas con errores se expanden (`nzExpand`) en una
   lista, no en una tabla anidada (un `<thead>` dentro de `nz-table` lo toma la tabla externa).
3. **Maqueta.** Un `nz-alert` informativo arriba avisa que los datos son de ejemplo; se quita al
   conectar cada bitácora a su endpoint. Administración ya es real (`GET /audit-log`).
4. **En `main` no aplica.** `main` no lleva datos de maqueta; al llevar DEV a `main` hay que dejar fuera
   `features/logs/data/logs-mock.data.ts` o conectar las bitácoras antes.

### Actualización: guías por módulo con driver.js (DEV, primera etapa en "Roles y permisos")

1. **Globo de la guía.** driver.js con `popoverClass: 'app-tour'`: card con `--color-card`, borde
   `--color-border`, radio 12px, título en `--font-heading` 16px/600, texto en
   `--color-muted-foreground`, contador "N de M" a la izquierda y botones "Anterior" (secundario) y
   "Siguiente/Terminar" (primario). Fondo oscurecido al 55% y el elemento resaltado con 6px de
   margen y radio 8px. Ancho máximo `min(360px, 100vw - 32px)`.
2. **"Ver guía" en el menú.** Al pie, sobre "Cerrar sesión", mismo `.app-menu__link` (icono de
   signo de interrogación + etiqueta, tooltip contraído). Sin guía en la pantalla, se atenúa
   (`.app-menu__link--disabled`, opacidad 0.5) y el tooltip dice "Esta pantalla aún no tiene guía".
3. **Guías disponibles.** "Roles y permisos", "Nuevo rol" (solo el alta, no la edición), el modal
   "Nuevo usuario" y "Administración de usuarios". Un modal con guía lleva su propio botón "Ver guía" (icono + label, a la derecha
   de la card de presentación), porque el fondo del modal tapa el del menú.
4. **Una guía por pantalla.** Se abre sola la primera vez que cada usuario entra a la pantalla y se
   repite desde el menú. Cómo agregar la de otro módulo: `docs/codigo/guias.md#definir-una-guia`.
5. **Estructura de pasos.** Paso 1: introducción centrada; último: "Ver guía" (el del menú o, en un
   modal, el suyo); entre ambos, de 6 a 8 pasos de funcionamiento; máximo 10 en total.
   Un paso que presenta un selector lo despliega para que se vean sus opciones, salvo que esté
   bloqueado (p. ej. Ubicaciones sin Subsidiarias).
   Detalle: `docs/codigo/guias.md#estructura-de-pasos`.

