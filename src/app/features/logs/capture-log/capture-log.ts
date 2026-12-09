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
import { MoneyPipe } from '../../../core/country/money.pipe';
import { parseIsoDate, toIsoDate } from '../../../shared/utils/iso-date.util';
import { CaptureHistory } from '../../sales-dashboard/capture-history/capture-history';
import { CAPTURE_STATUS_META } from '../../sales-dashboard/data/capture-run.util';
import { CaptureDaySummary, LogsApiService, describeLogError } from '../data/logs-api.service';
import { LogStoresService } from '../data/log-stores.service';
import { defaultLogRange, rangeError } from '../data/log-filters.util';

interface CaptureLogRow extends CaptureDaySummary {
  key: string;
  storeName: string;
}

/**
 * Bitácora de captura (DED 3.2 y 7.29): declarado por el facturador contra capturado, por tienda y día.
 *
 * @remarks Lee `GET /sales/captures/summary`; cada fila abre "Capturas del día" (`GET /sales/captures`).
 * @see docs/codigo/bitacoras.md#bitacora-de-captura
 */
@Component({
  selector: 'app-capture-log',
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
    CaptureHistory,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './capture-log.html',
  styleUrl: '../log-viewer/log-viewer.scss',
})
export class CaptureLog {
  private readonly api = inject(LogsApiService);
  protected readonly stores = inject(LogStoresService);

  protected readonly statusMeta = CAPTURE_STATUS_META;
  protected readonly statusOptions = Object.entries(CAPTURE_STATUS_META).map(([value, m]) => ({ value, label: m.label }));

  protected readonly search = signal('');
  protected readonly storeId = signal<number | null>(null);
  protected readonly status = signal('all');
  protected readonly range = signal<Date[] | null>(defaultLogRange());
  protected readonly rangeError = computed(() => rangeError(this.range()));

  private readonly resource = rxResource({
    params: () => {
      const range = this.range();
      if (this.rangeError() || !range) return undefined;
      return { dateFrom: toIsoDate(range[0]), dateTo: toIsoDate(range[1]), locationId: this.storeId() };
    },
    stream: ({ params }) => this.api.captureSummary(params),
    defaultValue: [],
  });
  protected readonly loading = this.resource.isLoading;
  protected readonly error = computed(() => (this.resource.error() ? describeLogError(this.resource.error()) : null));

  private readonly allRows = computed<CaptureLogRow[]>(() =>
    (this.resource.hasValue() ? this.resource.value() : []).map((row) => ({
      ...row,
      key: `${row.ubicacionId}-${row.businessDate}`,
      storeName: this.stores.nameOf(row.ubicacionId),
    })),
  );

  protected readonly rows = computed(() => {
    const term = this.search().trim().toLowerCase();
    const status = this.status();
    return this.allRows().filter(
      (row) =>
        (status === 'all' || row.lastStatus === status) &&
        (!term || row.storeName.toLowerCase().includes(term) || (row.lastError ?? '').toLowerCase().includes(term)),
    );
  });

  // "Capturas del día" de la fila elegida.
  protected readonly historyOpen = signal(false);
  protected readonly historyStoreId = signal<number | null>(null);
  protected readonly historyDate = signal<Date | null>(null);

  protected openHistory(row: CaptureLogRow): void {
    this.historyStoreId.set(row.ubicacionId);
    this.historyDate.set(parseIsoDate(row.businessDate));
    this.historyOpen.set(true);
  }

  protected reload(): void {
    this.resource.reload();
  }
}
