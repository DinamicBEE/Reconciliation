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
import { toIsoDateOrNull } from '../../../shared/utils/iso-date.util';
import { LogsApiService, describeLogError } from '../data/logs-api.service';
import { SEND_REQUEST_STATUS_META, metaOptions } from '../data/logs.model';
import { LogStoresService } from '../data/log-stores.service';

/**
 * Historial de intentos: solicitudes de envío a NetSuite que dejó un reproceso, con sus rondas e intentos.
 *
 * @remarks Lee `GET /netsuite/sales/requests` (las 200 más recientes); el back filtra por un solo día, no por rango.
 * @see docs/codigo/bitacoras.md#historial-de-intentos
 */
@Component({
  selector: 'app-attempt-log',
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
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './attempt-log.html',
  styleUrl: '../log-viewer/log-viewer.scss',
})
export class AttemptLog {
  private readonly api = inject(LogsApiService);
  protected readonly stores = inject(LogStoresService);

  protected readonly statusMeta = SEND_REQUEST_STATUS_META;
  protected readonly statusOptions = metaOptions(SEND_REQUEST_STATUS_META);

  protected readonly search = signal('');
  protected readonly storeId = signal<number | null>(null);
  protected readonly date = signal<Date | null>(null);
  protected readonly status = signal('all');

  private readonly resource = rxResource({
    params: () => ({ locationId: this.storeId(), businessDate: toIsoDateOrNull(this.date()) }),
    stream: ({ params }) => this.api.requests(params.locationId, params.businessDate),
    defaultValue: [],
  });
  protected readonly loading = this.resource.isLoading;
  protected readonly error = computed(() => (this.resource.error() ? describeLogError(this.resource.error()) : null));

  protected readonly rows = computed(() => {
    const term = this.search().trim().toLowerCase();
    const status = this.status();
    return (this.resource.hasValue() ? this.resource.value() : [])
      .map((row) => ({ ...row, storeName: this.stores.nameOf(row.locationId, row.locationName) }))
      .filter(
        (row) =>
          (status === 'all' || row.status === status) &&
          (!term ||
            [row.storeName, row.requestedBy ?? '', row.batchId ?? '', row.message ?? '', row.lastResult ?? ''].some((value) =>
              value.toLowerCase().includes(term),
            )),
      );
  });

  protected reload(): void {
    this.resource.reload();
  }
}
