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
import { NzTooltipModule } from 'ng-zorro-antd/tooltip';
import { MoneyPipe } from '../../../core/country/money.pipe';
import { toIsoDate } from '../../../shared/utils/iso-date.util';
import { CAPTURE_STATUS_META, folioDocTypeLabel } from '../../sales-dashboard/data/capture-run.util';
import { CaptureDaySummary, LogsApiService, describeLogError } from '../data/logs-api.service';
import { LogStoresService } from '../data/log-stores.service';
import { defaultLogRange, rangeError } from '../data/log-filters.util';

/** Rangos que se ven en la celda de faltantes; el resto va en un tooltip. */
const MAX_GAP_RANGES = 3;

/** Una serie con folios faltantes, lista para pintar. */
interface FolioGap {
  key: string;
  label: string;
  shown: string;
  rest: string[];
  all: string;
}

interface CaptureLogRow extends CaptureDaySummary {
  key: string;
  storeName: string;
}

/**
 * Bitácora de captura (DED 3.2 y 7.29): capturado, diferencia con lo declarado y folios, por tienda y día.
 *
 * @remarks Lee `GET /sales/captures/summary`; los folios no recibidos son un aviso para SoftLogic, no un error.
 * @see docs/codigo/ventas.md#servicio-de-folios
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
    NzTooltipModule,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './capture-log.html',
  styleUrls: ['../log-viewer/log-viewer.scss', './capture-log.scss'],
})
export class CaptureLog {
  private readonly api = inject(LogsApiService);
  protected readonly stores = inject(LogStoresService);

  protected readonly statusMeta = CAPTURE_STATUS_META;
  protected readonly docTypeLabel = folioDocTypeLabel;

  /** Series con faltantes; muestra hasta {@link MAX_GAP_RANGES} rangos y el resto en tooltip. */
  protected missingSeries(row: CaptureDaySummary): FolioGap[] {
    return row.folioRanges
      .filter((range) => (range.missingCount ?? 0) > 0)
      .map((range) => {
        const parts = (range.missingRanges ?? '').split(',').map((p) => p.trim()).filter(Boolean);
        return {
          key: range.prefix + range.docType,
          label: `${range.prefix} · ${folioDocTypeLabel(range.docType)}`,
          shown: parts.slice(0, MAX_GAP_RANGES).join(', '),
          rest: parts.slice(MAX_GAP_RANGES),
          all: parts.join(', '),
        };
      });
  }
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

  protected reload(): void {
    this.resource.reload();
  }
}
