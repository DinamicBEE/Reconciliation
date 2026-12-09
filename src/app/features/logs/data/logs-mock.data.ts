import { ReplicationLogEntry } from './logs.model';

// Maqueta de la réplica de artículos mientras el back no la expone; determinista por índice (sin Math.random).
// Ver docs/codigo/bitacoras.md#datos-de-maqueta.
const STORES = ['Coctel del Mar Centro', 'Coctel del Mar Norte', 'Hipermar Restaurante', 'Coctel del Mar Chapinero'];

const ITEMS = [
  ['10452', 'Cazuela de mariscos'],
  ['10518', 'Ceviche clásico'],
  ['10633', 'Arroz con camarón'],
  ['20107', 'Limonada de coco'],
  ['30021', 'Bono de regalo'],
] as const;

export const MOCK_REPLICATION_LOG: readonly ReplicationLogEntry[] = ITEMS.flatMap(([itemCode, itemName], a) =>
  STORES.slice(0, 3).map((storeName, s): ReplicationLogEntry => {
    const i = a * 3 + s;
    const status = i % 7 === 3 ? 'error' : i % 5 === 4 ? 'pendiente' : 'publicado';
    return {
      id: `REP-${itemCode}-${s + 1}`,
      itemCode,
      itemName,
      storeName,
      status,
      attempts: status === 'error' ? 5 : status === 'pendiente' ? 1 : 1 + (i % 2),
      lastError: status === 'error' ? 'Simphony respondió 409: el artículo está bloqueado por otra sesión de configuración' : null,
      updatedAt: `2026-12-0${1 + (i % 2)}T${String(8 + (i % 10)).padStart(2, '0')}:${String((i * 7) % 60).padStart(2, '0')}:00-05:00`,
    };
  }),
);

export const LOG_STORES: readonly string[] = STORES;
