import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { CommonModule } from '@angular/common';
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
import { MoneyPipe } from '../../../core/country/money.pipe';
import { AccessControlService } from '../../../core/auth/access-control.service';
import { toIsoDate } from '../../../shared/utils/iso-date.util';
import {
  ATTEMPT_STAGE_LABEL,
  COVERAGE_STATUS_META,
  CountAmount,
  LogKind,
  REPLICATION_STATUS_META,
  ReplicationLogEntry,
} from '../data/logs.model';
import { LOG_STORES, MOCK_ATTEMPT_LOG, MOCK_CAPTURE_LOG, MOCK_POSTING_LOG, MOCK_REPLICATION_LOG } from '../data/logs-mock.data';

interface Option {
  value: string;
  label: string;
}

const STATUS_OPTIONS: Record<LogKind, Option[]> = {
  captura: Object.entries(COVERAGE_STATUS_META).map(([value, m]) => ({ value, label: m.label })),
  contabilizacion: Object.entries(COVERAGE_STATUS_META).map(([value, m]) => ({ value, label: m.label })),
  replica: Object.entries(REPLICATION_STATUS_META).map(([value, m]) => ({ value, label: m.label })),
  intentos: [
    { value: 'exito', label: 'Éxito' },
    { value: 'error', label: 'Error' },
  ],
};

const SEARCH_PLACEHOLDER: Record<LogKind, string> = {
  captura: 'Buscar por ubicación o documento',
  contabilizacion: 'Buscar por ubicación o documento',
  replica: 'Buscar por artículo o código',
  intentos: 'Buscar por documento, conciliación o mensaje',
};

/**
 * Maqueta de una bitácora del DED (captura, contabilización, réplica de artículos o historial de intentos).
 *
 * @remarks `kind` llega de `data` de la ruta; los datos son de maqueta hasta que el back exponga las bitácoras.
 * @see docs/codigo/bitacoras.md#pantalla
 */
@Component({
  selector: 'app-log-viewer',
  imports: [
    CommonModule,
    FormsModule,
    MoneyPipe,
    NzCardModule,
    NzTableModule,
    NzSelectModule,
    NzInputModule,
    NzDatePickerModule,
    NzTagModule,
    NzButtonModule,
    NzAlertModule,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './log-viewer.html',
  styleUrl: './log-viewer.scss',
})
export class LogViewer {
  private readonly message = inject(NzMessageService);
  private readonly access = inject(AccessControlService);

  readonly kind = input.required<LogKind>();

  protected readonly coverageMeta = COVERAGE_STATUS_META;
  protected readonly replicationMeta = REPLICATION_STATUS_META;
  protected readonly stageLabel = ATTEMPT_STAGE_LABEL;
  protected readonly storeOptions = LOG_STORES;
  protected readonly statusOptions = computed(() => STATUS_OPTIONS[this.kind()]);
  protected readonly searchPlaceholder = computed(() => SEARCH_PLACEHOLDER[this.kind()]);
  protected readonly canRetry = computed(() => this.access.hasPermission('retry_item_replication'));

  protected readonly search = signal('');
  protected readonly store = signal('all');
  protected readonly status = signal('all');
  protected readonly range = signal<Date[] | null>(null);
  protected readonly expanded = signal<ReadonlySet<string>>(new Set());
  // Reintentos lanzados en la sesión: la fila pasa a "Pendiente" (maqueta, sin back).
  private readonly retried = signal<ReadonlySet<string>>(new Set());

  constructor() {
    // Al cambiar de bitácora se limpian filtros y filas abiertas.
    effect(() => {
      this.kind();
      untracked(() => {
        this.search.set('');
        this.store.set('all');
        this.status.set('all');
        this.range.set(null);
        this.expanded.set(new Set());
      });
    });
  }

  protected readonly captureRows = computed(() =>
    MOCK_CAPTURE_LOG.filter((r) => this.matches(r.storeName, r.businessDay, r.status, [r.storeName, ...r.errors.map((e) => e.document)])),
  );

  protected readonly postingRows = computed(() =>
    MOCK_POSTING_LOG.filter((r) => this.matches(r.storeName, r.businessDay, r.status, [r.storeName, ...r.errors.map((e) => e.document)])),
  );

  protected readonly replicationRows = computed(() => {
    const retried = this.retried();
    return MOCK_REPLICATION_LOG.map((r): ReplicationLogEntry => (retried.has(r.id) ? { ...r, status: 'pendiente', lastError: null } : r)).filter((r) =>
      this.matches(r.storeName, r.updatedAt.slice(0, 10), r.status, [r.itemCode, r.itemName]),
    );
  });

  protected readonly attemptRows = computed(() =>
    MOCK_ATTEMPT_LOG.filter((r) =>
      this.matches(r.storeName, r.at.slice(0, 10), r.result, [r.reference, r.functionalMessage, r.technicalMessage ?? '', r.target ?? '']),
    ),
  );

  protected readonly rowCount = computed(() => {
    switch (this.kind()) {
      case 'captura':
        return this.captureRows().length;
      case 'contabilizacion':
        return this.postingRows().length;
      case 'replica':
        return this.replicationRows().length;
      default:
        return this.attemptRows().length;
    }
  });

  // Filtros en cascada: ubicación, día de negocio (rango inclusive), estado y texto libre.
  private matches(storeName: string, day: string, status: string, haystack: string[]): boolean {
    if (this.store() !== 'all' && storeName !== this.store()) return false;
    if (this.status() !== 'all' && status !== this.status()) return false;
    const range = this.range();
    if (range?.length === 2 && (day < toIsoDate(range[0]) || day > toIsoDate(range[1]))) return false;
    const term = this.search().trim().toLowerCase();
    return !term || haystack.some((value) => value.toLowerCase().includes(term));
  }

  protected difference(a: CountAmount, b: CountAmount): CountAmount {
    return { count: a.count - b.count, amount: a.amount - b.amount };
  }

  protected toggle(id: string, open: boolean): void {
    const next = new Set(this.expanded());
    if (open) next.add(id);
    else next.delete(id);
    this.expanded.set(next);
  }

  protected retry(row: ReplicationLogEntry): void {
    if (!this.canRetry() || row.status !== 'error') return;
    this.retried.update((current) => new Set(current).add(row.id));
    this.message.info(`Reintento en cola: ${row.itemName} en ${row.storeName}.`);
  }
}
