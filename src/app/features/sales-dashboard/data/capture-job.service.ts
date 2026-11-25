import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { NzMessageService } from 'ng-zorro-antd/message';
import { Observable, Subscription, switchMap, takeWhile, tap, timer } from 'rxjs';
import { AuthService } from '../../../core/auth/auth.service';
import { CaptureJob, CaptureRequest, SalesApiService } from './sales-api.service';
import { describeCaptureJob, describeCaptureJobError } from './capture-result.util';

/** Cada cuánto se consulta el avance de la carga. */
export const CAPTURE_JOB_POLL_MS = 2000;
const STORAGE_KEY = 'sales.captureJob';

interface StoredJob {
  jobId: string;
  scope: string;
}

/**
 * Reproceso en segundo plano (CU14): inicia `POST /sales/capture/jobs` y sigue su avance.
 *
 * @remarks En `root` para que la tarea siga al cambiar de pantalla; el `jobId` se guarda en
 * `sessionStorage` para retomarla tras recargar. Una sola carga a la vez (el back responde 409).
 * @see docs/codigo/ventas.md#reprocesar
 */
@Injectable({ providedIn: 'root' })
export class CaptureJobService {
  private readonly api = inject(SalesApiService);
  private readonly message = inject(NzMessageService);
  private readonly auth = inject(AuthService);

  readonly job = signal<CaptureJob | null>(null);
  /** Rango, empresa y ubicaciones redactados al iniciar (el back solo devuelve conteos). */
  readonly scope = signal('');
  /** Falla al consultar el avance (p. ej. 404 tras reiniciar el servicio). */
  readonly followError = signal<string | null>(null);
  readonly running = computed(() => this.job()?.status === 'RUNNING' && !this.followError());
  /** Sube cada vez que una carga termina con documentos nuevos (la tabla se recarga). */
  readonly newSalesTick = signal(0);

  private pollSub: Subscription | null = null;

  constructor() {
    const stored = readStored();
    if (stored) {
      this.scope.set(stored.scope);
      this.follow(stored.jobId, 0);
    }
    // Al cerrar sesión se deja de seguir la carga.
    effect(() => {
      if (!this.auth.isAuthenticated()) this.clear();
    });
  }

  /** Inicia la carga; el error (409 otra en curso, 400 rango inválido…) lo traduce quien llama. */
  start(request: CaptureRequest, scope: string): Observable<CaptureJob> {
    return this.api.startCaptureJob(request).pipe(
      tap((job) => {
        this.scope.set(scope);
        this.followError.set(null);
        this.job.set(job);
        writeStored({ jobId: job.jobId, scope });
        if (job.status === 'RUNNING') this.follow(job.jobId, CAPTURE_JOB_POLL_MS);
        else this.finish(job);
      }),
    );
  }

  /** Oculta la tarjeta de una carga terminada (o cuyo seguimiento se perdió). */
  dismiss(): void {
    if (this.running()) return;
    this.clear();
  }

  private follow(jobId: string, firstDelayMs: number): void {
    this.pollSub?.unsubscribe();
    this.pollSub = timer(firstDelayMs, CAPTURE_JOB_POLL_MS)
      .pipe(
        switchMap(() => this.api.captureJob(jobId)),
        // `true`: también emite el primer estado ya terminado.
        takeWhile((job) => job.status === 'RUNNING', true),
      )
      .subscribe({
        next: (job) => {
          this.job.set(job);
          if (job.status !== 'RUNNING') this.finish(job);
        },
        error: (err: unknown) => {
          const msg = describeCaptureJobError(err, true);
          this.followError.set(msg.text);
          removeStored();
          this.message.create(msg.level, msg.text, { nzDuration: 8000 });
        },
      });
  }

  private finish(job: CaptureJob): void {
    removeStored();
    if (job.insertedCount > 0) this.newSalesTick.update((n) => n + 1);
    const msg = describeCaptureJob(job);
    if (msg) this.message.create(msg.level, msg.text, { nzDuration: msg.level === 'success' ? 4500 : 8000 });
  }

  private clear(): void {
    this.pollSub?.unsubscribe();
    this.pollSub = null;
    this.job.set(null);
    this.scope.set('');
    this.followError.set(null);
    removeStored();
  }
}

// `sessionStorage` puede no existir o lanzar (modo privado, SSR): sin él solo se pierde el retomar.
function readStored(): StoredJob | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as Partial<StoredJob>) : null;
    return parsed && typeof parsed.jobId === 'string' ? { jobId: parsed.jobId, scope: parsed.scope ?? '' } : null;
  } catch {
    return null;
  }
}

function writeStored(value: StoredJob): void {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(value));
  } catch {
    /* sin almacenamiento */
  }
}

function removeStored(): void {
  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    /* sin almacenamiento */
  }
}
