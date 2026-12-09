// Proxy de `ng serve` hacia el Gateway del backend (coctel_midd).
//
// El Gateway es el único punto de entrada: /auth, /users, /roles, /permissions, /audit-log
// (auth-service), /sales (capture-service y core-service), /catalogs y /reconciliations
// (core-service), /reconciliation/ (reconciliation-service) y /netsuite/ (netsuite-service:
// carga de ventas a NetSuite, bitácoras). Ninguna choca con las rutas del portal (/usuarios,
// /catalogos, /conciliacion…): el proxy compara por prefijo.
//
// Destino: la misma variable que usa el build, API_URL (o GATEWAY_URL), p. ej.
//   PowerShell:  $env:API_URL = 'https://<gateway>'; pnpm start
//   bash:        API_URL=https://<gateway> pnpm start
// En desarrollo apiUrl queda vacío y el navegador ve un solo origen (sin CORS). En el build,
// scripts/set-api-url.mjs escribe API_URL en src/environments/api-url.ts y el proxy no participa.
const target = (process.env.API_URL || process.env.GATEWAY_URL || '').trim().replace(/\/+$/, '');

const ROUTES = [
  '/auth',
  '/users',
  '/roles',
  '/permissions',
  '/audit-log',
  '/sales',
  '/catalogs',
  '/reconciliations',
  '/reconciliation/',
  '/netsuite/',
];

if (!target) {
  console.warn('[proxy] Define API_URL (origen del Gateway) para que `ng serve` llegue al backend.');
}

module.exports = target ? Object.fromEntries(ROUTES.map((route) => [route, { target, secure: false, changeOrigin: true }])) : {};
