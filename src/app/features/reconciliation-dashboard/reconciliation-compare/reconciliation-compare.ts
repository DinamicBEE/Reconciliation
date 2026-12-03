import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { rxResource } from '@angular/core/rxjs-interop';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzCardModule } from 'ng-zorro-antd/card';
import { NzTableModule } from 'ng-zorro-antd/table';
import { NzAlertModule } from 'ng-zorro-antd/alert';
import { NzDrawerModule } from 'ng-zorro-antd/drawer';
import { NzMessageService } from 'ng-zorro-antd/message';
import { AuthService } from '../../../core/auth/auth.service';
import { AccessControlService } from '../../../core/auth/access-control.service';
import { MoneyPipe } from '../../../core/country/money.pipe';
import { PageHeaderService } from '../../../core/layout/header/page-header.service';
import { BankCatalogService } from '../data/bank-catalog.service';
import {
  BankReportApiService,
  ManualRelation,
  isNotFound,
  mergeRunWithHeader,
  toReconciliationResult,
} from '../data/bank-report-api.service';
import { LINE_ACTION_LABEL, LineResolution } from '../data/line-resolution.model';
import { ReconciliationBankMovement, ReconciliationResultRow, ReconciliationResultStatus } from '../data/reconciliation-result.model';
import { bankTotal } from '../data/reconciliation-result.util';
import { ReconciliationRunsStore } from '../data/reconciliation-runs.store';
import {
  RUN_HISTORY_EVENT_LABEL,
  canDesconciliar,
  canEditLines,
  canRetryReversal,
  createdDay,
} from '../data/reconciliation-run.util';
import { UnreconcileService } from '../data/unreconcile.service';
import { UnreconcileModal } from '../components/unreconcile-modal/unreconcile-modal';
import { LineDetail } from '../reconciliation-process/line-detail/line-detail';
import { ResultStatusTag } from '../reconciliation-process/result-status-tag/result-status-tag';
import { NetsuiteRequestCard } from '../components/netsuite-request/netsuite-request';
import { createResultSearch } from '../data/result-search';
import { NzInputModule } from 'ng-zorro-antd/input';

// Los 3 KPI del cruce, en orden de semáforo; `status` es el que ponen primero en la tabla.
const RESULT_KPIS = [
  { key: 'coincidencias', label: 'Coincidencias', variant: 'success', status: 'coincide' },
  { key: 'diferencias', label: 'Diferencias', variant: 'warning', status: 'diferencia' },
  { key: 'sinCoincidencias', label: 'Sin coincidencias', variant: 'error', status: 'sin_coincidencia' },
] as const;

/**
 * Detalle de una conciliación (`/conciliacion/:runId`): datos generales, KPI, tabla del cruce e historial.
 *
 * @remarks Cada línea abre su detalle (el del paso 2); se edita si está pendiente o desconciliada (CU10).
 * @see docs/codigo/conciliacion.md#comparativa
 */
@Component({
  selector: 'app-reconciliation-compare',
  imports: [
    CommonModule,
    RouterLink,
    NzCardModule,
    NzTableModule,
    NzButtonModule,
    NzAlertModule,
    NzDrawerModule,
    MoneyPipe,
    ResultStatusTag,
    LineDetail,
    UnreconcileModal,
    NetsuiteRequestCard,
    NzInputModule,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './reconciliation-compare.html',
  styleUrl: './reconciliation-compare.scss',
})
export class ReconciliationCompare {
  // Ligado a :runId de la ruta (withComponentInputBinding, ver app.config.ts).
  readonly runId = input<string>();

  private readonly runs = inject(ReconciliationRunsStore);
  private readonly bankReports = inject(BankReportApiService);
  private readonly bankCatalog = inject(BankCatalogService);
  private readonly router = inject(Router);
  private readonly access = inject(AccessControlService);
  private readonly pageHeader = inject(PageHeaderService);
  private readonly unreconcile = inject(UnreconcileService);
  private readonly auth = inject(AuthService);
  private readonly message = inject(NzMessageService);

  private readonly resource = rxResource({
    params: () => this.runId() || undefined,
    stream: ({ params: id }) => this.bankReports.allResults(id),
  });
  private readonly data = computed(() => (this.resource.hasValue() ? (this.resource.value() ?? null) : null));

  protected readonly loading = this.resource.isLoading;
  protected readonly loadFailed = computed(() => !!this.resource.error());
  // Falla de red o del servidor (no un 404): se ofrece reintentar en vez de "no existe".
  protected readonly loadFailedNotFound = computed(() => isNotFound(this.resource.error()));

  // Tras recargar la sesión no tiene la corrida: el estado de su desconciliación se aplica igual.
  protected readonly selectedRun = computed(() => {
    const run = mergeRunWithHeader(this.runs.find(this.runId()), this.data()?.reconciliation ?? null);
    return run ? this.runs.withLocalStatus(run) : null;
  });

  // Sin fecha de creación cuando la corrida salió del encabezado (la sesión no la tenía).
  protected readonly createdLabel = computed(() => {
    const run = this.selectedRun();
    return run?.createdAt ? this.formatDate(createdDay(run)) : '—';
  });

  protected readonly files = computed(() =>
    (this.data()?.reconciliation.files ?? []).map((f) => ({ ...f, bankName: this.bankCatalog.find(f.bank)?.name ?? f.bank })),
  );

  protected readonly result = computed(() => {
    const data = this.data();
    if (!data || data.items.length === 0) return null;
    const banks = [...new Set(this.files().map((f) => f.bankName))].join(' / ') || 'Banco';
    return toReconciliationResult(data.summary, data.items, banks);
  });

  protected readonly resultKpis = RESULT_KPIS;
  protected readonly focus = signal<ReconciliationResultStatus | null>(null);
  protected readonly pageIndex = signal(1);

  /** Búsqueda por referencia en el servidor; solo filtra lo que se ve. */
  protected readonly search = createResultSearch(this.runId);
  /** Solicitud de asiento a NetSuite guardada al confirmar desde esta sesión. */
  protected readonly netsuite = computed(() => this.runs.netsuiteOf(this.runId()));

  // Indicador activo: sus líneas van primero (conserva el orden dentro de cada grupo).
  protected readonly tableRows = computed(() => {
    const ids = this.search.ids();
    const all = this.result()?.rows ?? [];
    const rows = ids ? all.filter((row) => ids.has(row.id)) : all;
    const focus = this.focus();
    if (!focus) return rows;
    return [...rows.filter((r) => r.status === focus), ...rows.filter((r) => r.status !== focus)];
  });

  // Detalle de línea (el del paso 2) y acciones registradas, compartidas con el proceso.
  protected readonly managing = signal<ReconciliationResultRow | null>(null);
  protected readonly resolutions = computed(() => this.runs.resolutionsOf(this.runId()));
  protected readonly actionLabel = LINE_ACTION_LABEL;
  protected readonly linesEditable = computed(() => {
    const run = this.selectedRun();
    return !!run && canEditLines(run);
  });
  // Solo una conciliación pendiente admite relaciones manuales en el back (confirmada responde 409).
  protected readonly backRelationsId = computed(() => {
    const run = this.selectedRun();
    return run?.status === 'pendiente' ? run.id : null;
  });

  // Desconciliación (CU10): motivo, estado de la reversión e historial.
  protected readonly unreconciling = signal(false);
  protected readonly canDesconciliar = computed(() => {
    const run = this.selectedRun();
    return !!run && canDesconciliar(run) && this.access.hasPermission('undo_reconciliation');
  });
  protected readonly canRetryReversal = computed(() => {
    const run = this.selectedRun();
    return !!run && canRetryReversal(run) && this.access.hasPermission('undo_reconciliation');
  });
  protected readonly unreconcileReason = computed(() => this.runs.reasonOf(this.runId() ?? ''));
  protected readonly history = computed(() => this.runs.historyOf(this.runId() ?? ''));
  protected readonly historyLabel = RUN_HISTORY_EVENT_LABEL;
  protected readonly lastError = computed(() => this.history().find((e) => e.type === 'error_reversion')?.detail ?? '');

  /** Pendiente y con permisos de carga y cruce: puede seguir en el proceso. */
  protected readonly canContinue = computed(
    () =>
      this.access.hasPermission('import_settlements') &&
      this.access.hasPermission('match_reconciliation') &&
      this.selectedRun()?.status === 'pendiente',
  );

  constructor() {
    this.bankCatalog.ensureLoaded();
    this.pageHeader.bind(() => {
      const run = this.selectedRun();
      return {
        subtitle: run ? `${run.code} · ${run.storeName} · ${this.formatDate(run.periodStart)} – ${this.formatDate(run.periodEnd)}` : null,
      };
    });
  }

  protected reload(): void {
    this.resource.reload();
  }

  protected continueProcess(): void {
    const run = this.selectedRun();
    if (run && this.canContinue()) this.router.navigate(['/conciliacion', run.id, 'proceso']);
  }

  protected toggleFocus(status: ReconciliationResultStatus): void {
    this.focus.update((current) => (current === status ? null : status));
    this.pageIndex.set(1);
  }

  // Movimientos del banco de la línea: los elegidos al ajustar, o los que trajo el back.
  protected movementsOf(row: ReconciliationResultRow): readonly ReconciliationBankMovement[] {
    const saved = this.resolutions().get(row.id);
    return saved?.type === 'ajuste' && saved.movements ? saved.movements : row.bank;
  }

  protected bankAmountOf(row: ReconciliationResultRow): number {
    return bankTotal(this.movementsOf(row));
  }

  protected isAdjusted(row: ReconciliationResultRow): boolean {
    return this.resolutions().get(row.id)?.type === 'ajuste';
  }

  protected noteOf(row: ReconciliationResultRow): string {
    return this.resolutions().get(row.id)?.comment || row.comment;
  }

  protected openDetail(row: ReconciliationResultRow): void {
    this.managing.set(row);
  }

  protected closeDetail(): void {
    this.managing.set(null);
  }

  // Tras desconciliar, cada acción queda en el historial de la conciliación.
  protected onLineResolved(resolution: LineResolution): void {
    const run = this.selectedRun();
    const row = this.managing();
    if (!run || !row || !canEditLines(run)) return;
    const log = run.status === 'desconciliado' ? { user: this.userName(), reference: `${row.reference} · ${LINE_ACTION_LABEL[resolution.type]}` } : undefined;
    this.runs.saveResolution(run.id, resolution, log);
    this.closeDetail();
    this.message.success(`${LINE_ACTION_LABEL[resolution.type]}.`);
  }

  /** Relación manual hecha o deshecha en el back: vuelve a pedir el resultado. */
  protected onRelated(relation: ManualRelation): void {
    this.closeDetail();
    this.message.success(relation.group ? 'Relación guardada.' : 'Relación deshecha.');
    this.resource.reload();
  }

  // Desconciliada: una línea ya resuelta se puede reabrir para volver a ajustarla.
  protected reopenLine(row: ReconciliationResultRow): void {
    const run = this.selectedRun();
    if (!run || run.status !== 'desconciliado') return;
    this.runs.clearResolution(run.id, row.id);
  }

  protected onUnreconcileConfirmed(reason: string): void {
    const run = this.selectedRun();
    if (!run || !canDesconciliar(run)) return;
    this.unreconcile.request(run.id, reason);
    this.unreconciling.set(false);
    this.message.info(`Se solicitó desconciliar ${run.code}.`);
  }

  protected retryReversal(): void {
    const run = this.selectedRun();
    if (run && canRetryReversal(run)) this.unreconcile.retry(run.id);
  }

  private userName(): string {
    const user = this.auth.currentUser();
    return user?.displayName || user?.username || 'Usuario';
  }

  protected formatDate(isoDate: string): string {
    const [year, month, day] = isoDate.split('-');
    return `${day}/${month}/${year}`;
  }
}
