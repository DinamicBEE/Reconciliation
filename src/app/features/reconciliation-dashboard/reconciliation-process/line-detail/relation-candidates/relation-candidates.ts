import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzCardModule } from 'ng-zorro-antd/card';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzTableModule } from 'ng-zorro-antd/table';
import { MoneyPipe } from '../../../../../core/country/money.pipe';
import { BankMatchItem, BankReportApiService, describeBankReportError } from '../../../data/bank-report-api.service';

const PAGE_SIZE = 10;

/**
 * Candidatas para relacionar a mano una línea sin pareja (`GET .../results/{itemId}/candidates`).
 *
 * @remarks Emite las filas elegidas (de cualquier página); la relación la confirma el detalle de la línea.
 * @see docs/codigo/conciliacion.md#relaciones-manuales
 */
@Component({
  selector: 'app-relation-candidates',
  imports: [DatePipe, NzTableModule, NzCardModule, NzInputModule, NzButtonModule, MoneyPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './relation-candidates.html',
  styleUrl: './relation-candidates.scss',
})
export class RelationCandidates {
  readonly reconciliationId = input.required<string>();
  readonly itemId = input.required<string>();
  readonly disabled = input(false);
  readonly selectionChange = output<BankMatchItem[]>();

  private readonly api = inject(BankReportApiService);

  protected readonly search = signal('');
  protected readonly page = signal(1);
  protected readonly pageSize = PAGE_SIZE;
  private readonly selected = signal<ReadonlyMap<number, BankMatchItem>>(new Map());

  private readonly resource = rxResource({
    params: () => ({ id: this.reconciliationId(), item: this.itemId(), search: this.search(), page: this.page() }),
    stream: ({ params }) => this.api.candidates(params.id, params.item, params.search, params.page, PAGE_SIZE),
  });
  private readonly value = computed(() => (this.resource.hasValue() ? (this.resource.value() ?? null) : null));

  protected readonly rows = computed(() => this.value()?.candidates ?? []);
  protected readonly total = computed(() => this.value()?.total ?? 0);
  protected readonly loading = this.resource.isLoading;
  protected readonly error = computed(() => (this.resource.error() ? describeBankReportError(this.resource.error()) : null));
  /** Lado contrario a la línea: movimientos del banco si la línea es un pago del POS, y al revés. */
  protected readonly side = computed(() => (this.value()?.item.pos !== null ? 'banco' : 'POS'));
  protected readonly selectedCount = computed(() => this.selected().size);

  constructor() {
    // Otra línea: se descarta la selección y la búsqueda.
    effect(() => {
      this.itemId();
      this.selected.set(new Map());
      this.search.set('');
      this.page.set(1);
      this.selectionChange.emit([]);
    });
  }

  protected isSelected(item: BankMatchItem): boolean {
    return this.selected().has(item.id);
  }

  protected toggle(item: BankMatchItem, checked: boolean): void {
    if (this.disabled()) return;
    const next = new Map(this.selected());
    if (checked) next.set(item.id, item);
    else next.delete(item.id);
    this.selected.set(next);
    this.selectionChange.emit([...next.values()]);
  }

  protected onSearch(value: string): void {
    this.search.set(value);
    this.page.set(1);
  }

  protected amountOf(item: BankMatchItem): number {
    return item.pos ?? item.bank ?? 0;
  }

  protected reload(): void {
    this.resource.reload();
  }
}
