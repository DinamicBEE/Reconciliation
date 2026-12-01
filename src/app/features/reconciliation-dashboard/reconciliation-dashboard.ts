import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { NzCardModule } from 'ng-zorro-antd/card';
import { NzTableModule } from 'ng-zorro-antd/table';
import { NzSelectModule } from 'ng-zorro-antd/select';
import { NzDatePickerModule } from 'ng-zorro-antd/date-picker';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzTooltipModule } from 'ng-zorro-antd/tooltip';
import { NzModalModule } from 'ng-zorro-antd/modal';
import { NzMessageService } from 'ng-zorro-antd/message';
import { toIsoDate } from '../../shared/utils/iso-date.util';
import { AccessControlService } from '../../core/auth/access-control.service';
import { CatalogService } from '../../core/services/catalog.service';
import { OrganizationCatalogService } from '../../core/services/organization-catalog.service';
import { describeCreateReconciliationError } from './data/reconciliation-api.service';
import { BankCatalogService } from './data/bank-catalog.service';
import {
  DateRangeFilter,
  RECONCILIATION_PAGE_SIZES,
  ReconciliationService,
  StatusFilter,
} from './data/reconciliation.service';
import { ReconciliationRun } from './data/reconciliation-run.model';
import { buildRunCsv, canDesconciliar, canDownload, canRetryReversal } from './data/reconciliation-run.util';
import { RunStatusTag } from './run-status-tag/run-status-tag';
import { UnreconcileModal } from './components/unreconcile-modal/unreconcile-modal';
import { UnreconcileService } from './data/unreconcile.service';

/**
 * Tabla de conciliaciones (`GET /reconciliations`) y modal "Nueva conciliación" (`POST /reconciliations`).
 *
 * @see docs/codigo/conciliacion.md#tabla-de-conciliacion
 */
@Component({
  selector: 'app-reconciliation-dashboard',
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    NzCardModule,
    NzTableModule,
    NzSelectModule,
    NzDatePickerModule,
    NzButtonModule,
    NzTooltipModule,
    NzModalModule,
    RunStatusTag,
    UnreconcileModal,
  ],
  providers: [ReconciliationService],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './reconciliation-dashboard.html',
  styleUrl: './reconciliation-dashboard.scss',
})
export class ReconciliationDashboard {
  protected readonly service = inject(ReconciliationService);
  private readonly router = inject(Router);
  private readonly unreconcile = inject(UnreconcileService);
  private readonly message = inject(NzMessageService);
  private readonly catalog = inject(CatalogService);
  private readonly organization = inject(OrganizationCatalogService);
  private readonly bankCatalog = inject(BankCatalogService);
  // Bancos y canales de `GET /reconciliations/banks`; el elegido viaja al paso 1 como `?bank=`.
  protected readonly bankOptions = this.bankCatalog.banks;
  protected readonly banksLoading = this.bankCatalog.loading;
  protected readonly access = inject(AccessControlService);

  protected readonly canDesconciliar = canDesconciliar;
  protected readonly canDownload = canDownload;
  protected readonly canRetryReversal = canRetryReversal;
  protected readonly pageSizes = RECONCILIATION_PAGE_SIZES;

  protected readonly statusOptions: { value: StatusFilter; label: string }[] = [
    { value: 'all', label: 'Todos los estatus' },
    { value: 'conciliado', label: 'Conciliado' },
    { value: 'pendiente', label: 'Pendiente' },
    { value: 'desconciliado', label: 'Desconciliado' },
  ];

  protected onStatusFilterChange(value: StatusFilter): void {
    this.service.setStatusFilter(value);
  }

  protected onDateRangeChange(value: [Date, Date] | null): void {
    this.service.setDateRange(value as DateRangeFilter);
  }

  // "Desconciliar" con motivo (CU10): el modal lo pide y la reversión sigue en segundo plano.
  protected readonly unreconciling = signal<ReconciliationRun | null>(null);

  protected onDesconciliarClick(run: ReconciliationRun): void {
    if (canDesconciliar(run)) this.unreconciling.set(run);
  }

  protected onUnreconcileConfirmed(reason: string): void {
    const run = this.unreconciling();
    if (!run) return;
    this.unreconcile.request(run.id, reason);
    this.unreconciling.set(null);
    this.message.info(`Se solicitó desconciliar ${run.code}. Queda en "Desconciliación pendiente" mientras se revierte.`);
  }

  protected onRetryReversal(run: ReconciliationRun): void {
    if (!canRetryReversal(run)) return;
    this.unreconcile.retry(run.id);
    this.message.info(`Se reintenta la reversión de ${run.code}.`);
  }

  // CSV con BOM UTF-8 para que Excel respete los acentos.
  protected onDownloadClick(run: ReconciliationRun): void {
    if (!canDownload(run)) return;
    const blob = new Blob(['﻿' + buildRunCsv(run)], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `conciliacion_${run.id}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  protected formatPeriod(run: ReconciliationRun): string {
    return `${this.formatDate(run.periodStart)} – ${this.formatDate(run.periodEnd)}`;
  }

  private formatDate(isoDate: string): string {
    const [year, month, day] = isoDate.split('-');
    return `${day}/${month}/${year}`;
  }

  // --- "Nueva conciliación" -------------------------------------------------
  // Catálogos de la sesión; la subsidiaria de cada ubicación sale de `GET /catalogs/ubicaciones`.
  protected readonly companyOptions = computed(() =>
    this.catalog.subsidiarias().map((s) => ({ value: s.id, label: s.nombre })),
  );
  // Solo las tiendas de la empresa elegida; sin la relación cargada, las de la sesión.
  protected readonly storeOptions = computed(() => {
    const companyId = this.newCompanyId();
    if (companyId === null) return [];
    const companyOf = new Map(this.organization.ubicaciones().map((u) => [u.id, u.subsidiariaId]));
    return this.catalog
      .ubicaciones()
      .filter((u) => companyOf.size === 0 || companyOf.get(u.id) === companyId)
      .map((u) => ({ value: u.id, label: u.nombre }));
  });

  protected readonly newModalOpen = signal(false);
  protected readonly newCompanyId = signal<number | null>(null);
  protected readonly newStoreId = signal<number | null>(null);
  protected readonly newPeriod = signal<[Date, Date] | null>(null);
  protected readonly newBankCode = signal<string | null>(null);
  protected readonly creating = signal(false);

  protected readonly canStart = computed(
    () =>
      this.newCompanyId() !== null &&
      this.newStoreId() !== null &&
      this.newPeriod() !== null &&
      this.newBankCode() !== null &&
      !this.creating(),
  );

  protected openNewModal(): void {
    this.organization.ensureLoaded();
    this.bankCatalog.ensureLoaded();
    this.newModalOpen.set(true);
  }

  // Cambiar de empresa descarta la tienda elegida.
  protected onCompanyChange(companyId: number | null): void {
    this.newCompanyId.set(companyId);
    this.newStoreId.set(null);
  }

  protected closeNewModal(): void {
    if (this.creating()) return;
    this.newModalOpen.set(false);
    this.newCompanyId.set(null);
    this.newStoreId.set(null);
    this.newPeriod.set(null);
    this.newBankCode.set(null);
  }

  // La "x" del range-picker emite un array con huecos, no `null`.
  protected onNewPeriodChange(value: [Date, Date] | null): void {
    this.newPeriod.set(value && value[0] && value[1] ? value : null);
  }

  // `POST /reconciliations`: con error el modal sigue abierto para corregir el periodo o la tienda.
  protected startReconciliation(): void {
    const storeId = this.newStoreId();
    const period = this.newPeriod();
    const bank = this.newBankCode();
    if (!this.canStart() || storeId === null || !period || !bank) return;

    this.creating.set(true);
    this.service
      .create({ storeId, periodStart: toIsoDate(period[0]), periodEnd: toIsoDate(period[1]) })
      .subscribe({
        next: (run) => {
          this.creating.set(false);
          this.closeNewModal();
          this.service.reload();
          const sales = run.salesCount === 1 ? '1 venta' : `${run.salesCount} ventas`;
          this.message.success(`Conciliación ${run.code} creada con ${sales}.`);
          // El proceso pide `import_settlements`; sin él se queda en la tabla.
          if (this.access.hasPermission('import_settlements')) {
            this.router.navigate(['/conciliacion', run.id, 'proceso'], { queryParams: { bank } });
          }
        },
        error: (err: unknown) => {
          this.creating.set(false);
          const { level, text } = describeCreateReconciliationError(err);
          this.message.create(level, text, { nzDuration: 8000 });
        },
      });
  }
}
