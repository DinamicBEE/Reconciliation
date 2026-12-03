import { Injectable, computed, effect, signal } from '@angular/core';
import { NetsuiteRequest } from './bank-report-api.service';
import { LineResolution } from './line-resolution.model';
import { ReconciliationRun, ReconciliationRunStatus, RunHistoryEvent, RunHistoryEventType } from './reconciliation-run.model';

/** Estados del flujo "Desconciliar" que el front superpone a la corrida del backend. */
export type LocalRunStatus = Extract<ReconciliationRunStatus, 'desconciliacion_pendiente' | 'error_reversion' | 'desconciliado'>;

interface LocalUnreconcile {
  status: LocalRunStatus;
  reason: string;
}

interface PersistedState {
  unreconciles: Record<string, LocalUnreconcile>;
  history: Record<string, RunHistoryEvent[]>;
  resolutions: Record<string, LineResolution[]>;
  netsuite: Record<string, NetsuiteRequest>;
}

const STORAGE_KEY = 'conciliation.runs.local.v1';
const EMPTY_STATE: PersistedState = { unreconciles: {}, history: {}, resolutions: {}, netsuite: {} };

/**
 * Conciliaciones (corridas) que la sesión ya recibió del backend, por id, y lo que el back aún no guarda.
 *
 * @remarks Desconciliación (CU10), historial y acciones por línea se guardan en `localStorage` hasta que haya endpoint.
 * @see docs/codigo/conciliacion.md#corridas
 */
@Injectable({ providedIn: 'root' })
export class ReconciliationRunsStore {
  private readonly byId = signal<ReadonlyMap<string, ReconciliationRun>>(new Map());
  private readonly local = signal<PersistedState>(readState());

  /** Corridas conocidas, de la más reciente a la más antigua (fecha de creación y, a igual fecha, id). */
  readonly runs = computed(() =>
    [...this.byId().values()]
      .map((run) => this.withLocalStatus(run))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id, undefined, { numeric: true })),
  );

  /** Corridas con una reversión en curso (se retoman al recargar). */
  readonly pendingReversals = computed(() =>
    Object.entries(this.local().unreconciles)
      .filter(([, u]) => u.status === 'desconciliacion_pendiente')
      .map(([id]) => id),
  );

  constructor() {
    effect(() => writeState(this.local()));
  }

  /** @returns La corrida con ese id, o `null` si la sesión aún no la recibió o el id está vacío. */
  find(id: string | null | undefined): ReconciliationRun | null {
    const run = id ? this.byId().get(id) : undefined;
    return run ? this.withLocalStatus(run) : null;
  }

  /** Guarda o reemplaza las corridas recibidas del backend. */
  upsert(runs: readonly ReconciliationRun[]): void {
    if (runs.length === 0) return;
    this.byId.update((current) => {
      const next = new Map(current);
      for (const run of runs) next.set(run.id, run);
      return next;
    });
  }

  /** Aplica a la corrida el estado de su desconciliación local; si el back ya la desconcilió, manda el back. */
  withLocalStatus(run: ReconciliationRun): ReconciliationRun {
    const local = this.local().unreconciles[run.id];
    if (!local || run.status === 'desconciliado' || run.status === 'pendiente') return run;
    return { ...run, status: local.status };
  }

  /** Motivo con que se pidió desconciliar la corrida ('' si no se ha pedido). */
  reasonOf(id: string): string {
    return this.local().unreconciles[id]?.reason ?? '';
  }

  /** Historial de la corrida, del más reciente al más antiguo. */
  historyOf(id: string): readonly RunHistoryEvent[] {
    return [...(this.local().history[id] ?? [])].reverse();
  }

  /** Pide desconciliar: la corrida pasa a "Desconciliación pendiente" y queda el motivo en el historial. */
  requestUnreconcile(id: string, reason: string, user: string): void {
    this.setUnreconcile(id, { status: 'desconciliacion_pendiente', reason }, 'desconciliacion_solicitada', user, reason);
  }

  /** Reintenta una reversión fallida. */
  retryUnreconcile(id: string, user: string): void {
    const reason = this.reasonOf(id);
    this.setUnreconcile(id, { status: 'desconciliacion_pendiente', reason }, 'reintento_reversion', user, '');
  }

  /** La reversión terminó: la corrida queda "Desconciliada" y sus líneas se pueden volver a ajustar. */
  completeUnreconcile(id: string): void {
    this.setUnreconcile(id, { status: 'desconciliado', reason: this.reasonOf(id) }, 'desconciliada', 'Sistema', '');
  }

  /** La reversión falló: "Error de reversión", con el detalle en el historial. */
  failUnreconcile(id: string, detail: string): void {
    this.setUnreconcile(id, { status: 'error_reversion', reason: this.reasonOf(id) }, 'error_reversion', 'Sistema', '', detail);
  }

  /** Acciones registradas por línea en la corrida, por id de línea. */
  resolutionsOf(runId: string | null | undefined): ReadonlyMap<string, LineResolution> {
    const list = runId ? (this.local().resolutions[runId] ?? []) : [];
    return new Map(list.map((r) => [r.rowId, r]));
  }

  /** Registra (o reemplaza) la acción de una línea; con `log` la anota en el historial. */
  saveResolution(runId: string, resolution: LineResolution, log?: { user: string; reference: string }): void {
    this.local.update((state) => {
      const list = (state.resolutions[runId] ?? []).filter((r) => r.rowId !== resolution.rowId);
      const next = { ...state, resolutions: { ...state.resolutions, [runId]: [...list, resolution] } };
      return log ? withEvent(next, runId, 'linea_resuelta', log.user, resolution.comment, log.reference) : next;
    });
  }

  /** Solicitud de asiento a NetSuite que devolvió la confirmación (el back no la expone en el resultado). */
  netsuiteOf(runId: string | null | undefined): NetsuiteRequest | null {
    return runId ? (this.local().netsuite[runId] ?? null) : null;
  }

  saveNetsuite(runId: string, request: NetsuiteRequest): void {
    this.local.update((state) => ({ ...state, netsuite: { ...state.netsuite, [runId]: request } }));
  }

  /** Quita la acción de una línea para volver a gestionarla (tras desconciliar). */
  clearResolution(runId: string, rowId: string): void {
    this.local.update((state) => ({
      ...state,
      resolutions: { ...state.resolutions, [runId]: (state.resolutions[runId] ?? []).filter((r) => r.rowId !== rowId) },
    }));
  }

  private setUnreconcile(
    id: string,
    value: LocalUnreconcile,
    type: RunHistoryEventType,
    user: string,
    reason: string,
    detail = '',
  ): void {
    this.local.update((state) =>
      withEvent({ ...state, unreconciles: { ...state.unreconciles, [id]: value } }, id, type, user, reason, detail),
    );
  }
}

function withEvent(
  state: PersistedState,
  runId: string,
  type: RunHistoryEventType,
  user: string,
  reason: string,
  detail: string,
): PersistedState {
  const event: RunHistoryEvent = { id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, type, at: new Date().toISOString(), user, reason, detail };
  return { ...state, history: { ...state.history, [runId]: [...(state.history[runId] ?? []), event] } };
}

// Sin `localStorage` (navegación privada, pruebas) el estado vive solo en memoria.
function readState(): PersistedState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as Partial<PersistedState>) : null;
    return parsed ? { ...EMPTY_STATE, ...parsed } : EMPTY_STATE;
  } catch {
    return EMPTY_STATE;
  }
}

function writeState(state: PersistedState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Sin almacenamiento: se conserva en memoria.
  }
}
