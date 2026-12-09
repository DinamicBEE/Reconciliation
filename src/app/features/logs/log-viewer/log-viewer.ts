import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { NzCardModule } from 'ng-zorro-antd/card';
import { NzTableModule } from 'ng-zorro-antd/table';
import { NzSelectModule } from 'ng-zorro-antd/select';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzDatePickerModule } from 'ng-zorro-antd/date-picker';
import { NzTagModule } from 'ng-zorro-antd/tag';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzAlertModule } from 'ng-zorro-antd/alert';
import { NzMessageService } from 'ng-zorro-antd/message';
import { AccessControlService } from '../../../core/auth/access-control.service';
import { toIsoDate } from '../../../shared/utils/iso-date.util';
import { LogKind, REPLICATION_STATUS_META, ReplicationLogEntry, metaOptions } from '../data/logs.model';
import { LOG_STORES, MOCK_REPLICATION_LOG } from '../data/logs-mock.data';
import { CaptureLog } from '../capture-log/capture-log';
import { PostingLog } from '../posting-log/posting-log';
import { AttemptLog } from '../attempt-log/attempt-log';

/**
 * Pantalla de una bitácora del DED: captura, contabilización e intentos leen el back; réplica de artículos es maqueta.
 *
 * @remarks `kind` llega de `data` de la ruta.
 * @see docs/codigo/bitacoras.md#pantalla
 */
@Component({
  selector: 'app-log-viewer',
  imports: [
    DatePipe,
    FormsModule,
    NzCardModule,
    NzTableModule,
    NzSelectModule,
    NzInputModule,
    NzDatePickerModule,
    NzTagModule,
    NzButtonModule,
    NzAlertModule,
    CaptureLog,
    PostingLog,
    AttemptLog,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './log-viewer.html',
  styleUrl: './log-viewer.scss',
})
export class LogViewer {
  private readonly message = inject(NzMessageService);
  private readonly access = inject(AccessControlService);

  readonly kind = input.required<LogKind>();

  // Réplica de artículos (maqueta).
  protected readonly replicationMeta = REPLICATION_STATUS_META;
  protected readonly statusOptions = metaOptions(REPLICATION_STATUS_META);
  protected readonly storeOptions = LOG_STORES;
  protected readonly canRetry = computed(() => this.access.hasPermission('retry_item_replication'));

  protected readonly search = signal('');
  protected readonly store = signal('all');
  protected readonly status = signal('all');
  protected readonly range = signal<Date[] | null>(null);
  // Reintentos lanzados en la sesión: la fila pasa a "Pendiente" (maqueta, sin back).
  private readonly retried = signal<ReadonlySet<string>>(new Set());

  constructor() {
    // Al cambiar de bitácora se limpian los filtros de la maqueta.
    effect(() => {
      this.kind();
      untracked(() => {
        this.search.set('');
        this.store.set('all');
        this.status.set('all');
        this.range.set(null);
      });
    });
  }

  protected readonly replicationRows = computed(() => {
    const retried = this.retried();
    const term = this.search().trim().toLowerCase();
    const range = this.range();
    return MOCK_REPLICATION_LOG.map((r): ReplicationLogEntry =>
      retried.has(r.id) ? { ...r, status: 'pendiente', lastError: null } : r,
    ).filter((r) => {
      const day = r.updatedAt.slice(0, 10);
      if (this.store() !== 'all' && r.storeName !== this.store()) return false;
      if (this.status() !== 'all' && r.status !== this.status()) return false;
      if (range?.length === 2 && (day < toIsoDate(range[0]) || day > toIsoDate(range[1]))) return false;
      return !term || [r.itemCode, r.itemName].some((value) => value.toLowerCase().includes(term));
    });
  });

  protected retry(row: ReplicationLogEntry): void {
    if (!this.canRetry() || row.status !== 'error') return;
    this.retried.update((current) => new Set(current).add(row.id));
    this.message.info(`Reintento en cola: ${row.itemName} en ${row.storeName}.`);
  }
}
