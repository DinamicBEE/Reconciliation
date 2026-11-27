import { Injectable, inject } from '@angular/core';
import { Observable, timer } from 'rxjs';
import { map } from 'rxjs/operators';
import { AuthService } from '../../../core/auth/auth.service';
import { ReconciliationRunsStore } from './reconciliation-runs.store';

/** Espera simulada de la reversión (asiento contrario en NetSuite) mientras no exista el endpoint. */
export const REVERSAL_DELAY_MS = 4000;

/**
 * "Desconciliar con motivo" (CU10): pide la reversión y lleva la corrida por sus estados.
 *
 * @remarks Sin endpoint en el back: `reverse` simula la reversión y el estado se guarda en {@link ReconciliationRunsStore}.
 * @see docs/codigo/conciliacion.md#desconciliar
 */
@Injectable({ providedIn: 'root' })
export class UnreconcileService {
  private readonly store = inject(ReconciliationRunsStore);
  private readonly auth = inject(AuthService);
  private readonly inFlight = new Set<string>();

  constructor() {
    // Una reversión que quedó en curso al recargar se retoma.
    for (const id of this.store.pendingReversals()) this.runReversal(id);
  }

  /** "Desconciliación pendiente" con el motivo; al terminar la reversión, "Desconciliada" o "Error de reversión". */
  request(runId: string, reason: string): void {
    this.store.requestUnreconcile(runId, reason.trim(), this.userName());
    this.runReversal(runId);
  }

  /** Vuelve a intentar una reversión fallida. */
  retry(runId: string): void {
    this.store.retryUnreconcile(runId, this.userName());
    this.runReversal(runId);
  }

  /** Reversión en el back; hoy una espera simulada que siempre termina bien. */
  protected reverse(_runId: string): Observable<void> {
    return timer(REVERSAL_DELAY_MS).pipe(map(() => undefined));
  }

  private runReversal(runId: string): void {
    if (this.inFlight.has(runId)) return;
    this.inFlight.add(runId);
    this.reverse(runId).subscribe({
      next: () => {
        this.inFlight.delete(runId);
        this.store.completeUnreconcile(runId);
      },
      error: (err: unknown) => {
        this.inFlight.delete(runId);
        this.store.failUnreconcile(runId, err instanceof Error ? err.message : 'No se pudo revertir el asiento.');
      },
    });
  }

  private userName(): string {
    const user = this.auth.currentUser();
    return user?.displayName || user?.username || 'Usuario';
  }
}
