import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { rxResource } from '@angular/core/rxjs-interop';
import { NzCardModule } from 'ng-zorro-antd/card';
import { NzTableModule } from 'ng-zorro-antd/table';
import { NzSelectModule } from 'ng-zorro-antd/select';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzDatePickerModule } from 'ng-zorro-antd/date-picker';
import { NzTagModule } from 'ng-zorro-antd/tag';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzAlertModule } from 'ng-zorro-antd/alert';
import { NzDrawerModule } from 'ng-zorro-antd/drawer';
import { MoneyPipe } from '../../../core/country/money.pipe';
import { toIsoDate } from '../../../shared/utils/iso-date.util';
import { LogsApiService, PostingDaySummary, SaleBatch, describeLogError } from '../data/logs-api.service';
import {
  BATCH_STATUS_META,
  DOCUMENT_RESULT_META,
  INTEGRATION_STATUS_META,
  POSTING_DAY_STATUS_META,
  PostingDayStatus,
  metaOptions,
  postingDayStatus,
} from '../data/logs.model';
import { LogStoresService } from '../data/log-stores.service';
import { defaultLogRange, rangeError } from '../data/log-filters.util';
import { PostingDayBatches } from './posting-day-batches';

interface PostingLogRow extends PostingDaySummary {
  key: string;
  storeName: string;
  status: PostingDayStatus;
}

/** Tabla visible en la bitácora de contabilización. */
export type PostingView = 'dia' | 'excluidas';

/**
 * Bitácora de contabilización (DED 7.29): documentos de cada tienda y día por estado de integración con NetSuite.
 *
 * @remarks Resumen con `GET /netsuite/sales/summary`; cada día expande sus lotes, y "Excluidas" lista lo que no se envía.
 * @see docs/codigo/bitacoras.md#bitacora-de-contabilizacion
 */
@Component({
  selector: 'app-posting-log',
  imports: [
    DatePipe,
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
    NzDrawerModule,
    PostingDayBatches,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './posting-log.html',
  styleUrl: '../log-viewer/log-viewer.scss',
})
export class PostingLog {
  private readonly api = inject(LogsApiService);
  protected readonly stores = inject(LogStoresService);

  protected readonly dayStatusMeta = POSTING_DAY_STATUS_META;
  protected readonly dayStatusOptions = metaOptions(POSTING_DAY_STATUS_META);
  protected readonly integrationMeta = INTEGRATION_STATUS_META;
  protected readonly batchStatusMeta = BATCH_STATUS_META;
  protected readonly resultMeta = DOCUMENT_RESULT_META;

  protected readonly view = signal<PostingView>('dia');
  protected readonly search = signal('');
  protected readonly storeId = signal<number | null>(null);
  protected readonly status = signal('all');
  protected readonly range = signal<Date[] | null>(defaultLogRange());
  protected readonly rangeError = computed(() => rangeError(this.range()));
  protected readonly expanded = signal<ReadonlySet<string>>(new Set());

  private readonly filter = computed(() => {
    const range = this.range();
    if (this.rangeError() || !range) return undefined;
    return { dateFrom: toIsoDate(range[0]), dateTo: toIsoDate(range[1]), locationId: this.storeId() };
  });

  private readonly summaryResource = rxResource({
    params: () => this.filter(),
    stream: ({ params }) => this.api.postingSummary(params),
    defaultValue: [],
  });
  // "Excluidas" se pide la primera vez que se elige en el selector de vista.
  private readonly excludedResource = rxResource({
    params: () => (this.view() === 'excluidas' ? this.filter() : undefined),
    stream: ({ params }) => this.api.excluded(params),
    defaultValue: [],
  });

  protected readonly loading = computed(() =>
    this.view() === 'dia' ? this.summaryResource.isLoading() : this.excludedResource.isLoading(),
  );
  protected readonly error = computed(() => {
    const err = this.view() === 'dia' ? this.summaryResource.error() : this.excludedResource.error();
    return err ? describeLogError(err) : null;
  });

  private readonly term = computed(() => this.search().trim().toLowerCase());

  protected readonly rows = computed<PostingLogRow[]>(() => {
    const status = this.status();
    const term = this.term();
    return (this.summaryResource.hasValue() ? this.summaryResource.value() : [])
      .map((row) => ({
        ...row,
        key: `${row.locationId}-${row.businessDate}`,
        storeName: this.stores.nameOf(row.locationId, row.locationName),
        status: postingDayStatus(row),
      }))
      .filter((row) => (status === 'all' || row.status === status) && (!term || row.storeName.toLowerCase().includes(term)));
  });

  protected readonly excludedRows = computed(() => {
    const term = this.term();
    return (this.excludedResource.hasValue() ? this.excludedResource.value() : [])
      .map((row) => ({ ...row, storeName: this.stores.nameOf(row.locationId, row.locationName) }))
      .filter(
        (row) =>
          !term ||
          [row.storeName, `${row.prefix}${row.folio}`, row.code ?? '', row.message ?? ''].some((value) =>
            value.toLowerCase().includes(term),
          ),
      );
  });

  protected readonly rowCount = computed(() => (this.view() === 'dia' ? this.rows().length : this.excludedRows().length));

  // Detalle del lote elegido (drawer).
  protected readonly batch = signal<SaleBatch | null>(null);
  private readonly batchResource = rxResource({
    params: () => this.batch()?.batchId,
    stream: ({ params }) => this.api.batch(params),
  });
  protected readonly batchDocuments = computed(() => (this.batchResource.hasValue() ? (this.batchResource.value()?.documents ?? []) : []));
  protected readonly batchLoading = this.batchResource.isLoading;
  protected readonly batchError = computed(() => (this.batchResource.error() ? describeLogError(this.batchResource.error()) : null));

  protected toggle(key: string, open: boolean): void {
    const next = new Set(this.expanded());
    if (open) next.add(key);
    else next.delete(key);
    this.expanded.set(next);
  }

  protected reload(): void {
    if (this.view() === 'dia') this.summaryResource.reload();
    else this.excludedResource.reload();
  }
}
