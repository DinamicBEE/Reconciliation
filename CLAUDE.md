# Conciliation

Angular 22 + ng-zorro-antd + pnpm. App de conciliación bancaria (multi-tender:
BBVA, Rappi, DiDi Food, Efectivo).

## Antes de construir cualquier pantalla o componente nuevo

Lee **[`design-system/conciliation/MASTER.md`](design-system/conciliation/MASTER.md)**.
Es el sistema de diseño real (tokens de color, tipografía, densidad,
componentes reutilizables, convenciones de estructura) derivado del dashboard
de conciliación ya construido — no una recomendación genérica. Todo módulo
nuevo debe seguir esas convenciones salvo desviación deliberada y documentada.

## Skill de diseño

`.claude/skills/ui-ux-pro-max` (y las skills hermanas `design-system`,
`ui-styling`, etc.) están instaladas para consultas puntuales de estilos,
paletas o patrones — pero para ESTE proyecto, `design-system/conciliation/MASTER.md`
manda sobre cualquier sugerencia genérica de la skill.

## Regla: modern-web-guidance en todo cambio o creación

Antes de crear o cambiar cualquier HTML, CSS o JS/TS del lado del cliente (pantallas, formularios,
modales, tablas, estilos, accesibilidad, rendimiento), invoca la skill `modern-web-guidance`: busca
(`search`), recupera (`retrieve`) y aplica las guías antes de escribir soluciones propias o añadir
dependencias. Aplica a todas las sesiones y agentes del proyecto. Quedan fuera backend, scripts,
CI/CD y cambios triviales (renombres, textos). Al entregar, cierra con la sección
`### Modern Web Guidance` que la skill describe. Las convenciones de `MASTER.md` mandan si chocan.

## Regla: actualizar documentos (docs/)

Cada vez que se **actualice un documento** de `docs/` (PDF, Excel, etc.; los `.md` de
`docs/architecture/` y `docs/codigo/` se versionan con git y no llevan respaldo `_vN`):

1. **Respaldo primero.** Copiar la versión vigente a una carpeta de respaldo,
   agregando la versión al nombre (`<nombre>_v<versión>.<ext>`, p. ej.
   `analisis-front-vs-back-dev_v2.0.pdf`). La carpeta por defecto es
   **`docs/avances/`**, salvo que quien pide el cambio indique otra (p. ej.
   `docs/implementaciones/`). Nunca sobrescribir un respaldo existente.
2. **Nueva versión después.** Hacer los cambios y publicar la **nueva versión**
   (versión mayor +1 si cambia el contenido de fondo, menor si es una
   corrección) en la raíz de **`docs/`**, con la nueva versión en el nombre
   (`<nombre>_v<nueva>.<ext>`). En la raíz queda solo la última versión: la
   anterior ya vive en la carpeta de respaldo.
3. **Fuente y control de versiones.** Si el documento se genera desde un
   fuente (`docs/fuentes/*.html` → `docs/fuentes/generar-pdf.ps1`), subir
   `<meta name="doc-version">`, la portada y el "Historial de versiones" del
   fuente, y regenerar con `-Output docs/<nombre>_v<nueva>.pdf`.
4. **No tocar** los documentos que vienen del backend (p. ej. la guía de
   endpoints del equipo de back): se respaldan como están, no se editan.

## Regla: títulos de pantalla (header de la aplicación)

El título de toda pantalla lo pinta el **header de la aplicación** (`app-header`), no la pantalla: ninguna
pantalla usa `nz-page-header` ni `<h1>` propios. El título y la pantalla padre (flecha de volver y
breadcrumb) salen de `data: { title, parent }` de la ruta; lo que solo conoce el componente (título
dinámico, subtítulo, botones) se declara con `PageHeaderService.bind()`. Detalle y ejemplos en
`design-system/conciliation/MASTER.md`, "Patrón: encabezado de página".

## Regla: botones "icono + label"

Todo botón nuevo (`nz-button`) lleva **icono (SVG en línea) + label** y se alinea con
`display: inline-flex; align-items: center; gap: 6px;`. La regla ya vive global sobre
`.ant-btn` en `src/styles.scss` — no repetirla en el `.scss` de cada pantalla. Detalle en
`design-system/conciliation/MASTER.md`, "Patrón: botones" (punto 5).

## Regla: tablas

Toda tabla nueva va en `<nz-card class="table-card" [nzBodyStyle]="{ padding: '24px' }">` —
**nunca pegada a la card** — y sigue la tabla de "Roles y permisos" como referencia:
`nzSize="middle"`, celda principal título + subtítulo, listas en columna (dos columnas si
crecen), indicadores en su propia celda centrada como `.chip` de solo lectura. Detalle en
`design-system/conciliation/MASTER.md`, "Regla general: tablas".

## Regla: comentarios cortos

Nada de comentarios largos en `src/`: `//` de 2 líneas como máximo, TSDoc de 4 líneas de
descripción como máximo (más tags) para la API exportada, y en HTML solo marcas de sección de una
línea. Sin historia ("antes era…"): vive en git y en MASTER.md. El porqué extenso, los contratos y
las invariantes van a `docs/codigo/<area>.md` y se enlazan con `@see docs/codigo/<area>.md#<ancla>`.
Convención: [`docs/codigo/README.md`](docs/codigo/README.md); revisión: `pnpm lint:comments`.

## Regla: guías (driver.js)

Toda guía de pantalla o modal: paso 1 = introducción (sin `element`), último = botón "Ver guía" (el
del menú o el propio del modal), y entre ambos de 6 a 8 pasos de funcionamiento (máximo 10 en
total). Si un paso presenta un selector, se despliega para que se vean sus opciones, salvo los
bloqueados (p. ej. Ubicaciones, que depende de Subsidiarias). Detalle en
[`docs/codigo/guias.md#estructura-de-pasos`](docs/codigo/guias.md#estructura-de-pasos).

## Agentes de pruebas

- Usa `angular-unit-tests` para configurar Vitest o trabajar en pruebas unitarias de Angular.
- Usa `angular-e2e` para configurar Playwright o trabajar en flujos E2E.
- Antes de delegar, indica cuál es la aplicación o funcionalidad objetivo.
- Sigue las reglas generales del repositorio y conserva las herramientas de pruebas existentes, salvo que se pida migrarlas.

## Arquitectura Front-end

- El baseline arquitectónico del front-end Angular está documentado en `docs/architecture/frontend-angular.md`. Al iniciar el proyecto, si el documento no existe o está vacío, usa `angular-architect` para inspeccionar el repositorio y crearlo con contexto real.
- Usa `angular-architect` para definir o revisar estructura de features, límites entre capas, routing, estado, DI, formularios, API, estilos, accesibilidad, testing y dependencias.
- El agente debe descubrir primero el dominio y los requisitos en la documentación del proyecto; no debe asumir roles, entidades, backend, librerías o estructura que no estén confirmados.
- La versión y configuración instaladas definen el estado actual. Para un proyecto greenfield, Angular 22 es la versión objetivo. Verifica APIs y compatibilidad con fuentes oficiales antes de establecer reglas.
- Trata las recomendaciones del agente como lineamientos del proyecto una vez aceptados. Mantén `CLAUDE.md` conciso y apunta a la guía de arquitectura; no copies el documento completo en ambos sitios.
- No hagas migraciones o upgrades amplios solo para ajustarte a la arquitectura objetivo. En proyectos existentes, registra la diferencia entre estado actual y objetivo, y recomienda una ruta incremental.
- El agente de arquitectura define estándares y revisa decisiones; los agentes de implementación y pruebas desarrollan features y cobertura de acuerdo con esos estándares.
