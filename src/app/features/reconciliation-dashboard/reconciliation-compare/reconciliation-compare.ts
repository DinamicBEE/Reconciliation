import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { rxResource } from '@angular/core/rxjs-interop';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzCardModule } from 'ng-zorro-antd/card';
import { NzTableModule } from 'ng-zorro-antd/table';
import { AccessControlService } from '../../../core/auth/access-control.service';
import { MoneyPipe } from '../../../core/country/money.pipe';
import { PageHeaderService } from '../../../core/layout/header/page-header.service';
import { BankCatalogService } from '../data/bank-catalog.service';
import { BankReportApiService, isNotFound, mergeRunWithHeader, toReconciliationResult } from '../data/bank-report-api.service';
import { ReconciliationResultRow, ReconciliationResultStatus } from '../data/reconciliation-result.model';
import { bankTotal } from '../data/reconciliation-result.util';
import { ReconciliationRunsStore } from '../data/reconciliation-runs.store';
import { createdDay } from '../data/reconciliation-run.util';
import { ResultStatusTag } from '../reconciliation-process/result-status-tag/result-status-tag';
import { RunStatusTag } from '../run-status-tag/run-status-tag';

// Los 3 KPI del cruce, en orden de semáforo; `status` es el que ponen primero en la tabla.
const RESULT_KPIS = [
  { key: 'coincidencias', label: 'Coincidencias', variant: 'success', status: 'coincide' },
  { key: 'diferencias', label: 'Diferencias', variant: 'warning', status: 'diferencia' },
  { key: 'sinCoincidencias', label: 'Sin coincidencias', variant: 'error', status: 'sin_coincidencia' },
] as const;

/**
 * Detalle de una conciliación (`/conciliacion/:runId`): datos generales, KPI y la tabla del cruce, de solo lectura.
 *
 * @remarks Todo sale de `GET .../results` (todas las páginas); sin reportes o sin cruce invita a continuar.
 * @see docs/codigo/conciliacion.md#comparativa
 */
@Component({
  selector: 'app-reconciliation-compare',
  imports: [CommonModule, RouterLink, NzCardModule, NzTableModule, NzButtonModule, MoneyPipe, RunStatusTag, ResultStatusTag],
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

  private readonly resource = rxResource({
    params: () => this.runId() || undefined,
    stream: ({ params: id }) => this.bankReports.allResults(id),
  });
  private readonly data = computed(() => (this.resource.hasValue() ? (this.resource.value() ?? null) : null));

  protected readonly loading = this.resource.isLoading;
  protected readonly loadFailed = computed(() => !!this.resource.error());
  // Falla de red o del servidor (no un 404): se ofrece reintentar en vez de "no existe".
  protected readonly loadFailedNotFound = computed(() => isNotFound(this.resource.error()));

  protected readonly selectedRun = computed(() =>
    mergeRunWithHeader(this.runs.find(this.runId()), this.data()?.reconciliation ?? null),
  );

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

  // Indicador activo: sus líneas van primero (conserva el orden dentro de cada grupo).
  protected readonly tableRows = computed(() => {
    const rows = this.result()?.rows ?? [];
    const focus = this.focus();
    if (!focus) return rows;
    return [...rows.filter((r) => r.status === focus), ...rows.filter((r) => r.status !== focus)];
  });

  /** Pendiente y con permiso de carga: puede seguir en el proceso. */
  protected readonly canContinue = computed(
    () => this.access.hasPermission('import_settlements') && this.selectedRun()?.status === 'pendiente',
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

  protected bankAmountOf(row: ReconciliationResultRow): number {
    return bankTotal(row.bank);
  }

  protected formatDate(isoDate: string): string {
    const [year, month, day] = isoDate.split('-');
    return `${day}/${month}/${year}`;
  }
}
