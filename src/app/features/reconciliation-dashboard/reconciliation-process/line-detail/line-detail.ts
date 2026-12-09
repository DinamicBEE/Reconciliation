import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzCardModule } from 'ng-zorro-antd/card';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzTableModule } from 'ng-zorro-antd/table';
import { interval, take } from 'rxjs';
import { AccessControlService } from '../../../../core/auth/access-control.service';
import { MoneyPipe } from '../../../../core/country/money.pipe';
import { SettlementTransaction } from '../../../../shared/models/reconciliation-item.model';
import { CandidateList } from '../../../difference-management/components/candidate-list/candidate-list';
import { DifferenceManagementService } from '../../../difference-management/data/difference-management.service';
import { BankFileDropzone } from '../../components/bank-file-dropzone/bank-file-dropzone';
import { ProcessingIndicator } from '../../components/processing-indicator/processing-indicator';
import { StatementResult } from '../../components/statement-result/statement-result';
import { BankMatchItem, BankReportApiService, ManualRelation, describeBankReportError } from '../../data/bank-report-api.service';
import { BankStatementReader } from '../../data/bank-statement-reader.service';
import { BankStatementResult } from '../../data/bank-statement.util';
import { ReconciliationBankMovement, ReconciliationResultRow, ReconciliationResultStatus } from '../../data/reconciliation-result.model';
import { bankTotal, movementFromSettlement, settlementFromMovement } from '../../data/reconciliation-result.util';
import { LINE_ACTION_LABEL, LineResolution } from '../../data/line-resolution.model';
import { validateNote } from './note.util';
import { RelationCandidates } from './relation-candidates/relation-candidates';

export { LINE_ACTION_LABEL } from '../../data/line-resolution.model';
export type { LineActionType, LineResolution } from '../../data/line-resolution.model';

const VARIANT: Record<ReconciliationResultStatus, string> = {
  coincide: 'success',
  diferencia: 'warning',
  sin_coincidencia: 'error',
};

// "Reconciliar": la espera simulada del back dura 10 ticks de 500 ms.
const RECONCILE_TICK_MS = 500;
const RECONCILE_TICKS = 10;

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Detalle de una línea del resultado: POS contra banco, diferencia y acciones para resolverla.
 *
 * @remarks Aloja su propio `DifferenceManagementService` para reutilizar los candidatos.
 * @see docs/codigo/conciliacion.md#detalle-de-linea
 */
@Component({
  selector: 'app-line-detail',
  imports: [
    DatePipe,
    NzButtonModule,
    NzCardModule,
    NzInputModule,
    NzTableModule,
    MoneyPipe,
    CandidateList,
    BankFileDropzone,
    StatementResult,
    ProcessingIndicator,
    RelationCandidates,
  ],
  providers: [DifferenceManagementService],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './line-detail.html',
  styleUrl: './line-detail.scss',
})
export class LineDetail {
  readonly row = input.required<ReconciliationResultRow>();
  /** Acción ya registrada: el detalle queda de solo lectura. */
  readonly resolution = input<LineResolution | null>(null);
  /** Sin acciones: la conciliación ya no admite cambios (p. ej. confirmada). */
  readonly readonly = input(false);
  /** Conciliación del back: "Ajustar monto" relaciona a mano con candidatas reales y la relación se guarda allá. */
  readonly reconciliationId = input<string | null>(null);
  /** Ofrece "Marcar pendiente" (solo tiene sentido en el paso 2, donde marca la línea para avanzar). */
  readonly showPending = input(true);
  readonly resolved = output<LineResolution>();
  /** La relación manual se hizo o se deshizo en el back: quien aloja el detalle vuelve a pedir el resultado. */
  readonly related = output<ManualRelation>();
  /** La línea quedó pendiente en el back (`POST .../pending`): quien aloja el detalle vuelve a pedir el resultado. */
  readonly markedPending = output<ManualRelation>();

  protected readonly service = inject(DifferenceManagementService);
  protected readonly access = inject(AccessControlService);
  private readonly reader = inject(BankStatementReader);
  private readonly api = inject(BankReportApiService);

  protected readonly mode = signal<'none' | 'ajuste' | 'reconciliacion'>('none');
  protected readonly note = signal('');
  protected readonly noteTouched = signal(false);

  // "Reconciliar": archivo del banco y su revisión.
  protected readonly file = signal<File | null>(null);
  protected readonly statement = signal<BankStatementResult | null>(null);
  protected readonly reading = signal(false);
  private readSeq = 0;
  private readonly destroyRef = inject(DestroyRef);
  protected readonly reconciling = signal(false);
  protected readonly reconcileProgress = signal(0);

  protected readonly actionLabel = LINE_ACTION_LABEL;
  protected readonly isMatched = computed(() => this.row().status === 'coincide');
  protected readonly canManage = computed(() => !this.readonly() && this.access.hasPermission('manage_differences'));

  // Relaciones manuales del back (`POST/DELETE .../relations`); piden `match_reconciliation`.
  protected readonly backMode = computed(() => !!this.reconciliationId());
  private readonly canWriteBack = computed(
    () => this.backMode() && !this.readonly() && this.access.hasPermission('match_reconciliation'),
  );
  /** Solo una fila sin pareja y suelta (sin bloque) se puede relacionar. */
  protected readonly canRelate = computed(
    () => this.canWriteBack() && this.row().status === 'sin_coincidencia' && !this.row().group,
  );
  /** En el back solo se deja pendiente una fila sin coincidencia y suelta; sin back, basta `manage_differences`. */
  protected readonly canPend = computed(() => (this.backMode() ? this.canRelate() : this.canManage()));
  protected readonly canUndo = computed(() => this.canWriteBack() && !!this.row().manual && !!this.row().group);
  protected readonly relationCandidates = signal<BankMatchItem[]>([]);
  protected readonly relating = signal(false);
  protected readonly relationError = signal<string | null>(null);
  private readonly relatingBack = computed(() => this.backMode() && this.mode() === 'ajuste');

  // Al ajustar, el monto del banco y la diferencia salen de la suma de lo seleccionado (aunque sea nada).
  private readonly selecting = computed(() => this.mode() === 'ajuste');

  private readonly selectedMovements = computed<ReconciliationBankMovement[]>(() =>
    this.service
      .candidates()
      .filter((candidate) => this.service.isSelected(candidate.settlement.id))
      .map((candidate) => movementFromSettlement(candidate.settlement)),
  );

  // Movimientos del banco a la vista: los ajustados y guardados, los elegidos en vivo o los del back.
  protected readonly movements = computed<readonly ReconciliationBankMovement[]>(() => {
    const saved = this.resolution();
    if (saved?.type === 'ajuste' && saved.movements) return saved.movements;
    if (this.relatingBack()) return [...this.row().bank, ...this.relationCandidates().filter((c) => c.bank !== null).map(candidateMovement)];
    return this.selecting() ? this.selectedMovements() : this.row().bank;
  });
  protected readonly bankAmount = computed(() => bankTotal(this.movements()));
  // Al relacionar, las ventas elegidas del POS se suman al lado POS de la línea.
  private readonly posAmount = computed(() => {
    const extra = this.relatingBack() ? this.relationCandidates().reduce((sum, c) => sum + (c.pos ?? 0), 0) : 0;
    return round2((this.row().pos?.amount ?? 0) + extra);
  });
  // En un bloque (Rappi o relación manual) la diferencia es la del bloque entero, como la manda el back.
  protected readonly difference = computed(() =>
    this.row().group && !this.relatingBack() && !this.resolution()
      ? this.row().difference
      : round2(this.posAmount() - this.bankAmount()),
  );

  // Qué parte del POS cubre el banco (0 sin POS); la barra se topa en 100.
  protected readonly coverage = computed(() => {
    const pos = this.posAmount();
    return pos > 0 ? Math.round((this.bankAmount() / pos) * 1000) / 10 : 0;
  });

  // Una coincidencia con diferencia (bloque con residuo) va en amarillo, no en verde.
  protected readonly variant = computed(() => {
    if (this.difference() === 0) return 'success';
    return this.row().status === 'coincide' ? 'warning' : VARIANT[this.row().status];
  });

  // Solo se edita con una acción elegida y sin resolución previa.
  protected readonly noteEnabled = computed(
    () => this.mode() !== 'none' && this.resolution() === null && !this.reconciling() && !this.relating(),
  );
  protected readonly noteValue = computed(() => {
    if (this.row().manual) return this.row().manualNote || this.row().comment;
    if (this.row().pending) return this.row().manualNote ?? '';
    if (this.isMatched()) return this.row().comment;
    return this.resolution()?.comment ?? this.note();
  });
  protected readonly noteError = computed(() => validateNote(this.note()));
  protected readonly showNoteError = computed(
    () => this.noteEnabled() && this.noteError() !== null && (this.noteTouched() || this.note().length > 0),
  );

  protected readonly canConfirm = computed(() => {
    if (this.relatingBack()) {
      return this.canRelate() && this.noteError() === null && this.relationCandidates().length > 0 && !this.relating();
    }
    if (this.noteError() !== null || !this.canManage()) return false;
    return this.mode() === 'ajuste' ? this.service.selectedCount() > 0 : this.statement()?.state === 'valid';
  });

  constructor() {
    this.service.bindOrder(
      computed(() => this.row().tenderMedia),
      computed(() => this.row().reference),
    );
    // Sin medio de pago (cruce del banco) no hay liquidaciones que sembrar.
    this.service.bindSeed(
      computed(() => this.seedOf(this.row().bank)),
      computed(() => this.seedOf(this.row().candidates)),
    );
  }

  private seedOf(movements: readonly ReconciliationBankMovement[]): SettlementTransaction[] {
    const tenderMedia = this.row().tenderMedia;
    return tenderMedia ? movements.map((movement) => settlementFromMovement(movement, tenderMedia)) : [];
  }

  protected markPending(): void {
    if (!this.canPend() || this.relating()) return;
    const id = this.reconciliationId();
    if (!id) {
      this.resolved.emit({ rowId: this.row().id, type: 'pendiente', comment: '' });
      return;
    }
    this.relating.set(true);
    this.relationError.set(null);
    this.api.markPending(id, this.row().id, this.note().trim() || undefined).subscribe({
      next: (relation) => {
        this.relating.set(false);
        this.markedPending.emit(relation);
      },
      error: (err: unknown) => {
        this.relating.set(false);
        this.relationError.set(describeBankReportError(err));
      },
    });
  }

  protected choose(mode: 'ajuste' | 'reconciliacion'): void {
    if (this.reconciling() || this.relating()) return;
    this.mode.set(mode);
    this.relationError.set(null);
  }

  protected onCandidatesChange(items: BankMatchItem[]): void {
    this.relationCandidates.set(items);
  }

  /**
   * Relaciona la línea con las candidatas elegidas (`POST .../relations`) con la nota como motivo.
   *
   * @see docs/codigo/conciliacion.md#relaciones-manuales
   */
  private relate(): void {
    const id = this.reconciliationId();
    if (!id || !this.canConfirm()) return;
    this.relating.set(true);
    this.relationError.set(null);
    const itemIds = [this.row().id, ...this.relationCandidates().map((c) => String(c.id))];
    this.api.relate(id, itemIds, this.note().trim()).subscribe({
      next: (relation) => {
        this.relating.set(false);
        this.related.emit(relation);
      },
      error: (err: unknown) => {
        this.relating.set(false);
        this.relationError.set(describeBankReportError(err));
      },
    });
  }

  /** Deshace la relación manual de la línea (`DELETE .../relations/{group}`). */
  protected undoRelation(): void {
    const id = this.reconciliationId();
    const group = this.row().group;
    if (!id || !group || !this.canUndo() || this.relating()) return;
    this.relating.set(true);
    this.relationError.set(null);
    this.api.undoRelation(id, group).subscribe({
      next: (relation) => {
        this.relating.set(false);
        this.related.emit(relation);
      },
      error: (err: unknown) => {
        this.relating.set(false);
        this.relationError.set(describeBankReportError(err));
      },
    });
  }

  protected async onFileSelected(file: File): Promise<void> {
    const seq = ++this.readSeq;
    this.file.set(file);
    this.statement.set(null);
    this.reading.set(true);
    const result = await this.reader.read(file);
    if (seq !== this.readSeq) return;
    this.statement.set(result);
    this.reading.set(false);
  }

  protected confirm(): void {
    const mode = this.mode();
    if (mode === 'none' || !this.canConfirm()) return;
    const comment = this.note().trim();
    if (mode === 'ajuste' && this.backMode()) {
      this.relate();
      return;
    }
    if (mode === 'ajuste') {
      const movements = this.selectedMovements();
      this.service.setNote(comment);
      if (!this.service.save()) return;
      this.resolved.emit({ rowId: this.row().id, type: mode, comment, movements });
      return;
    }
    this.startReconciliation(comment);
  }

  // Simula la espera del back y, al terminar, registra la reconciliación.
  private startReconciliation(comment: string): void {
    if (this.reconciling()) return;
    this.reconcileProgress.set(0);
    this.reconciling.set(true);
    interval(RECONCILE_TICK_MS)
      .pipe(take(RECONCILE_TICKS), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (tick) => this.reconcileProgress.set(((tick + 1) * 100) / RECONCILE_TICKS),
        complete: () => {
          this.reconciling.set(false);
          this.resolved.emit({ rowId: this.row().id, type: 'reconciliacion', comment });
        },
      });
  }
}

// Movimiento del banco elegido como candidata, para la tabla del banco mientras se relaciona.
function candidateMovement(item: BankMatchItem): ReconciliationBankMovement {
  const concept = item.description ?? '';
  return { id: `banco-${item.id}`, date: item.date, reference: item.reference, amount: item.bank ?? 0, concept, paymentMethod: concept };
}
