import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { DatePipe } from '@angular/common';
import { rxResource } from '@angular/core/rxjs-interop';
import { NzTableModule } from 'ng-zorro-antd/table';
import { NzTagModule } from 'ng-zorro-antd/tag';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { MoneyPipe } from '../../../core/country/money.pipe';
import { LogsApiService, SaleBatch, describeLogError } from '../data/logs-api.service';
import { BATCH_STATUS_META } from '../data/logs.model';

/**
 * Lotes de envío a NetSuite de una tienda y un día (fila expandida de la bitácora de contabilización).
 *
 * @remarks Lee `GET /netsuite/sales/batches` al expandirse; "Ver documentos" abre el detalle del lote.
 */
@Component({
  selector: 'app-posting-day-batches',
  imports: [DatePipe, MoneyPipe, NzTableModule, NzTagModule, NzButtonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: '../log-viewer/log-viewer.scss',
  template: `
    @if (error(); as message) {
      <p class="text-destructive" role="alert">{{ message }}</p>
    } @else {
      <nz-table
        #tbl
        [nzData]="batches()"
        [nzLoading]="loading()"
        nzSize="small"
        [nzShowPagination]="false"
        [nzFrontPagination]="false"
        nzNoResult="Este día no tiene lotes de envío."
      >
        <thead>
          <tr>
            <th>Lote</th>
            <th class="text-center" style="width: 130px">Estado</th>
            <th class="text-right">Documentos</th>
            <th class="text-right">Contabilizados</th>
            <th class="text-right">Fallidos</th>
            <th class="text-center" style="width: 90px">Intentos</th>
            <th class="col-truncate" style="--col-max-width: 240px">Error</th>
            <th style="width: 160px"><span class="visually-hidden">Acciones</span></th>
          </tr>
        </thead>
        <tbody>
          @for (batch of tbl.data; track batch.batchId) {
            <tr>
              <td>
                <span class="cell-title">Envío {{ batch.sequenceNumber }}</span>
                <span class="cell-subtitle font-mono">{{ batch.createdAt | date: 'dd/MM/yyyy HH:mm' }}</span>
              </td>
              <td class="text-center">
                <nz-tag [nzColor]="statusMeta[batch.status].color">{{ statusMeta[batch.status].label }}</nz-tag>
              </td>
              <td class="text-right font-mono">
                <span class="cell-title">{{ batch.documentCount }}</span>
                <span class="cell-subtitle">{{ batch.totalAmount ?? 0 | money }}</span>
              </td>
              <td class="text-right font-mono">{{ batch.posted?.count ?? 0 }}</td>
              <td class="text-right font-mono" [class.text-destructive]="(batch.failed?.count ?? 0) > 0">{{ batch.failed?.count ?? 0 }}</td>
              <td class="cell-indicator">
                <span class="chip font-mono" [class.chip--warning]="batch.attempts > 1">{{ batch.attempts }}</span>
              </td>
              <td class="col-truncate" style="--col-max-width: 240px" [attr.title]="batch.error?.message ?? null">
                {{ batch.error?.message ?? '—' }}
              </td>
              <td>
                <button nz-button nzSize="small" type="button" (click)="openBatch.emit(batch)">
                  <svg aria-hidden="true" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2">
                    <path
                      stroke-linecap="round"
                      stroke-linejoin="round"
                      d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9l-6-6Z"
                    />
                    <path stroke-linecap="round" stroke-linejoin="round" d="M14 3v6h6M8 13h8M8 17h5" />
                  </svg>
                  Ver documentos
                </button>
              </td>
            </tr>
          }
        </tbody>
      </nz-table>
    }
  `,
})
export class PostingDayBatches {
  private readonly api = inject(LogsApiService);

  readonly locationId = input.required<number | null>();
  readonly businessDate = input.required<string>();
  readonly openBatch = output<SaleBatch>();

  protected readonly statusMeta = BATCH_STATUS_META;

  private readonly resource = rxResource({
    params: () => ({ locationId: this.locationId(), businessDate: this.businessDate() }),
    stream: ({ params }) => this.api.batches(params.locationId, params.businessDate),
    defaultValue: [],
  });
  protected readonly batches = computed(() => (this.resource.hasValue() ? this.resource.value() : []));
  protected readonly loading = this.resource.isLoading;
  protected readonly error = computed(() => (this.resource.error() ? describeLogError(this.resource.error()) : null));
}
