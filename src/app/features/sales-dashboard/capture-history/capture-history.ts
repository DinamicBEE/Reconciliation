import { ChangeDetectionStrategy, Component, LOCALE_ID, computed, effect, inject, input, linkedSignal, model, signal, untracked } from '@angular/core';
import { CommonModule, formatDate } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { rxResource } from '@angular/core/rxjs-interop';
import { NzDrawerModule } from 'ng-zorro-antd/drawer';
import { NzSelectModule } from 'ng-zorro-antd/select';
import { NzDatePickerModule } from 'ng-zorro-antd/date-picker';
import { NzTableModule } from 'ng-zorro-antd/table';
import { NzTagModule } from 'ng-zorro-antd/tag';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzSpinModule } from 'ng-zorro-antd/spin';
import { CatalogService } from '../../../core/services/catalog.service';
import { COUNTRY_PROFILE } from '../../../core/country/active-country';
import { MoneyPipe } from '../../../core/country/money.pipe';
import { toIsoDate } from '../../../shared/utils/iso-date.util';
import { CaptureRun, SalesApiService } from '../data/sales-api.service';
import { CAPTURE_STATUS_META, captureOriginLabel, missingFolios } from '../data/capture-run.util';
import { FolioRanges } from './folio-ranges';

/**
 * "Capturas del día": corridas de captura de una tienda y un día con sus rangos de folios (DED 3.2 y 7.29).
 *
 * @remarks Lee `GET /sales/captures`; la corrida más reciente abre expandida.
 * @see docs/codigo/ventas.md#historial-de-capturas
 */
@Component({
  selector: 'app-capture-history',
  imports: [CommonModule, FormsModule, MoneyPipe, NzDrawerModule, NzSelectModule, NzDatePickerModule, NzTableModule, NzTagModule, NzButtonModule, NzSpinModule, FolioRanges],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './capture-history.html',
  styleUrl: './capture-history.scss',
})
export class CaptureHistory {
  private readonly api = inject(SalesApiService);
  private readonly catalog = inject(CatalogService);
  protected readonly country = inject(COUNTRY_PROFILE);
  private readonly locale = inject(LOCALE_ID);

  readonly open = model(false);
  /** Tienda y día con los que abre; el usuario los puede cambiar dentro del drawer. */
  readonly initialStoreId = input<number | null>(null);
  readonly initialDate = input<Date | null>(null);

  protected readonly storeId = linkedSignal(() => this.initialStoreId() ?? this.catalog.ubicaciones()[0]?.id ?? null);
  protected readonly date = linkedSignal<Date | null>(() => this.initialDate());
  protected readonly storeOptions = computed(() => this.catalog.ubicaciones().map((u) => ({ value: u.id, label: u.nombre })));

  private readonly runsResource = rxResource({
    params: () => {
      const store = this.storeId();
      const date = this.date();
      return this.open() && store !== null && date ? { store, date: toIsoDate(date) } : undefined;
    },
    stream: ({ params }) => this.api.captures(params.store, params.date),
    defaultValue: [],
  });
  protected readonly runs = computed<readonly CaptureRun[]>(() => (this.runsResource.hasValue() ? this.runsResource.value() : []));
  protected readonly loading = this.runsResource.isLoading;
  protected readonly failed = computed(() => !!this.runsResource.error());

  // Leyenda de la tabla sin corridas: con el día elegido en dd/MM/yyyy.
  protected readonly emptyText = computed(() => {
    const date = this.date();
    return date ? `No hay capturas el día ${formatDate(date, 'dd/MM/yyyy', this.locale)}` : 'Elige la tienda y el día.';
  });
  protected readonly statusText = computed(() => {
    if (this.loading()) return 'Consultando capturas…';
    if (this.failed()) return 'No se pudieron cargar las capturas.';
    const count = this.runs().length;
    return count ? `${count} ${count === 1 ? 'corrida' : 'corridas'} de captura.` : this.emptyText();
  });

  protected readonly expanded = signal<ReadonlySet<number>>(new Set());

  protected readonly statusMeta = CAPTURE_STATUS_META;
  protected readonly originLabel = captureOriginLabel;
  protected readonly missingFolios = missingFolios;

  constructor() {
    // Cada consulta abre expandida la corrida más reciente.
    effect(() => {
      const latest = this.runs()[0];
      untracked(() => this.expanded.set(latest ? new Set([latest.id]) : new Set()));
    });
  }

  protected toggle(runId: number, open: boolean): void {
    const next = new Set(this.expanded());
    if (open) next.add(runId);
    else next.delete(runId);
    this.expanded.set(next);
  }

  protected reload(): void {
    this.runsResource.reload();
  }

  protected close(): void {
    this.open.set(false);
  }
}
