import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { NzCardModule } from 'ng-zorro-antd/card';
import { NzTableModule } from 'ng-zorro-antd/table';
import { NzSelectModule } from 'ng-zorro-antd/select';
import { NzDatePickerModule } from 'ng-zorro-antd/date-picker';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzDrawerModule } from 'ng-zorro-antd/drawer';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzTooltipModule } from 'ng-zorro-antd/tooltip';
import { NzTagModule } from 'ng-zorro-antd/tag';
import { NzAlertModule } from 'ng-zorro-antd/alert';
import { NzMessageService } from 'ng-zorro-antd/message';
import { ReconciliationStatusTag } from '../../shared/components/reconciliation-status-tag/reconciliation-status-tag';
import { IntegrationStatusTag } from '../../shared/components/integration-status-tag/integration-status-tag';
import { COUNTRY_PROFILE } from '../../core/country/active-country';
import { CatalogService } from '../../core/services/catalog.service';
import { AccessControlService } from '../../core/auth/access-control.service';
import {
  DateRangeFilter,
  IntegrationFilter,
  SALES_PAGE_SIZE_OPTIONS,
  SalesDashboardService,
  StatusFilter,
  StoreFilter,
  SubsidiariaFilter,
  TenderMediaFilter,
} from './data/sales-dashboard.service';
import { IntegrationStatus, SaleListItem } from './data/sales-api.service';
import { buildSaleListCsv } from './data/sale-list-export.util';
import {
  cardLabel,
  customerDocumentLabel,
  dianCodesLabel,
  effectiveIntegrationStatus,
  integrationIssue,
  resultTypeLabel,
  taxLabel,
} from './data/sale-detail.util';
import { MoneyPipe } from '../../core/country/money.pipe';
import { SalesCatalogService } from './data/sales-catalog.service';
import { CaptureJobService } from './data/capture-job.service';
import { ReprocessModal } from './reprocess-modal/reprocess-modal';
import { CaptureJobCard } from './capture-job-card/capture-job-card';
import { SaleIcon } from './sale-icon/sale-icon';

/**
 * "Resumen de venta": tabla de `GET /sales` con filtros, exportación y "Reprocesar" por rango.
 *
 * @remarks El Drawer muestra la fila al instante y completa con `GET /sales/{id}` al llegar.
 * @see docs/codigo/ventas.md#resumen-de-venta
 */
@Component({
  selector: 'app-sales-dashboard',
  imports: [
    CommonModule,
    MoneyPipe,
    FormsModule,
    NzCardModule,
    NzTableModule,
    NzSelectModule,
    NzDatePickerModule,
    NzInputModule,
    NzDrawerModule,
    SaleIcon,
    NzButtonModule,
    NzTooltipModule,
    NzTagModule,
    NzAlertModule,
    ReconciliationStatusTag,
    IntegrationStatusTag,
    ReprocessModal,
    CaptureJobCard,
  ],
  providers: [SalesDashboardService],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './sales-dashboard.html',
  styleUrl: './sales-dashboard.scss',
})
export class SalesDashboard {
  protected readonly service = inject(SalesDashboardService);
  private readonly catalog = inject(CatalogService);
  private readonly message = inject(NzMessageService);
  protected readonly access = inject(AccessControlService);
  // Vocabulario del país activo (`environment.country`): nombre del punto de venta.
  protected readonly country = inject(COUNTRY_PROFILE);
  protected readonly pageSizeOptions = SALES_PAGE_SIZE_OPTIONS;
  // Las notas crédito no se envían a NetSuite: el área contable las registra a mano.
  protected readonly creditNoteHint = 'Las notas crédito no se envían a NetSuite: el área contable las registra a mano.';
  protected readonly exporting = signal(false);

  // Ubicaciones del login en la empresa elegida; su id es el `store` de `GET /sales`.
  // Sin empresa el select queda bloqueado en "Todas"; con empresa, "Todas" son las de esa empresa.
  protected readonly storeOptions = computed<{ value: StoreFilter; label: string }[]>(() => [
    { value: 'all' as const, label: this.country.vocabulary.allLocations },
    ...(this.service.subsidiariaFilter() === 'all'
      ? []
      : this.service.companyStores().map((u) => ({ value: u.id, label: u.nombre }))),
  ]);

  // Subsidiarias del login; la elegida viaja a `GET /sales` como `subsidiary`.
  protected readonly subsidiariaOptions = computed<{ value: SubsidiariaFilter; label: string }[]>(() => [
    { value: 'all', label: 'Todas las empresas' },
    ...this.catalog.subsidiarias().map((s) => ({ value: s.id, label: s.nombre })),
  ]);

  // `GET /sales/catalogs/tender-media` y `/reconciliation-statuses`.
  protected readonly salesCatalog = inject(SalesCatalogService);

  protected readonly statusOptions = computed<{ value: StatusFilter; label: string }[]>(() => [
    { value: 'all', label: 'Todos los estados' },
    ...this.salesCatalog.reconciliationStatuses().map((s) => ({ value: s.id, label: s.description })),
  ]);

  protected readonly integrationOptions = computed<{ value: IntegrationFilter; label: string }[]>(() => [
    { value: 'all', label: 'NetSuite: todos' },
    ...this.salesCatalog.integrationStatuses().map((s) => ({ value: s.code, label: s.description })),
  ]);

  // `pendingReview`: código del POS que llegó en una venta sin estar sembrado.
  protected readonly tenderMediaOptions = computed<{ value: TenderMediaFilter; label: string }[]>(() => [
    { value: 'all', label: 'Todos los medios' },
    ...this.salesCatalog
      .tenderMedia()
      .map((m) => ({ value: m.id, label: m.pendingReview ? `${m.description} (por revisar)` : m.description })),
  ]);

  protected readonly captureJobs = inject(CaptureJobService);

  constructor() {
    this.salesCatalog.ensureLoaded();
    // Un reproceso que trajo documentos nuevos recarga la tabla; no los de antes de abrir la pantalla.
    const seenTick = this.captureJobs.newSalesTick();
    effect(() => {
      if (this.captureJobs.newSalesTick() > seenTick) untracked(() => this.service.reload());
    });
  }

  protected onDateRangeChange(value: [Date, Date] | null): void {
    this.service.setDateRange(value as DateRangeFilter);
  }

  protected onSubsidiariaFilterChange(value: SubsidiariaFilter): void {
    this.service.setSubsidiariaFilter(value);
  }

  protected onStoreFilterChange(value: StoreFilter): void {
    this.service.setStoreFilter(value);
  }

  protected onStatusFilterChange(value: StatusFilter): void {
    this.service.setStatusFilter(value);
  }

  protected onIntegrationFilterChange(value: IntegrationFilter): void {
    this.service.setIntegrationFilter(value);
  }

  protected onTenderMediaFilterChange(value: TenderMediaFilter): void {
    this.service.setTenderMediaFilter(value);
  }

  protected onSearchChange(value: string): void {
    this.service.setSearch(value);
  }

  protected onPageIndexChange(page: number): void {
    this.service.setPage(page);
  }

  protected onPageSizeChange(size: number): void {
    this.service.setPageSize(size);
  }

  protected onRowClick(sale: SaleListItem): void {
    this.service.openSale(sale);
  }

  // Formato del detalle (`GET /sales/{id}`).
  protected readonly customerDocument = customerDocumentLabel;
  protected readonly dianCodesLabel = dianCodesLabel;
  protected readonly cardLabel = cardLabel;
  protected readonly taxLabel = taxLabel;
  protected readonly resultTypeLabel = resultTypeLabel;

  /** Error de NetSuite de la venta abierta que pide acción (banner del Drawer). */
  protected readonly saleIssue = computed(() => {
    const detail = this.service.saleDetail();
    return integrationIssue(detail?.integration, detail?.date);
  });

  /** CUFE recién copiado: su botón dice "Copiado" un par de segundos. */
  protected readonly copiedCufe = signal<string | null>(null);
  /** Resultado de la copia para el lector de pantalla. */
  protected readonly copyStatus = signal('');
  private copyTimer?: ReturnType<typeof setTimeout>;

  protected async copyCufe(cufe: string): Promise<void> {
    clearTimeout(this.copyTimer);
    this.copyStatus.set('');
    try {
      await navigator.clipboard.writeText(cufe);
      this.copiedCufe.set(cufe);
      this.copyStatus.set('CUFE copiado');
    } catch {
      this.copiedCufe.set(null);
      this.copyStatus.set('No se pudo copiar el CUFE');
      this.message.error('No se pudo copiar el CUFE. Selecciónalo y cópialo manualmente.');
    }
    this.copyTimer = setTimeout(() => {
      this.copiedCufe.set(null);
      this.copyStatus.set('');
    }, 2000);
  }

  // Un backend anterior no trae el estado: la nota crédito sigue siendo excluida.
  protected integrationOf(sale: SaleListItem): IntegrationStatus | null {
    if (sale.integrationStatus) return sale.integrationStatus;
    return sale.documentType === 'CREDIT_NOTE' ? { code: 'EXCLUDED', description: 'Excluida — registro manual' } : null;
  }

  // En el Drawer manda el detalle: un error que pide acción no se pinta "Pendiente".
  protected drawerIntegrationOf(sale: SaleListItem): IntegrationStatus | null {
    const detailStatus = this.service.saleDetail()?.integration?.status ?? null;
    return effectiveIntegrationStatus(detailStatus ?? this.integrationOf(sale), this.saleIssue());
  }

  protected tenderMediaText(sale: SaleListItem): string {
    const media = sale.tenderMedia;
    if (!media) return 'Sin pagos';
    return media.mixed ? `${media.description} +${media.paymentCount - 1}` : media.description;
  }

  // CSV de todo lo filtrado, con BOM UTF-8 para que Excel respete los acentos.
  protected exportCsv(): void {
    // Defensa en profundidad: el botón ya se oculta sin `export_reports` (matriz 7.16 del DED).
    if (!this.access.hasPermission('export_reports') || this.exporting()) return;

    this.exporting.set(true);
    this.service.exportRows().subscribe({
      next: (rows) => {
        this.exporting.set(false);
        if (rows.length === 0) {
          this.message.info('No hay ventas que exportar con los filtros actuales.');
          return;
        }
        const csv = buildSaleListCsv(rows, { location: this.country.vocabulary.location });
        const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const now = new Date();
        const stamp = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
        const link = document.createElement('a');
        link.href = url;
        link.download = `resumen-de-venta_${stamp}.csv`;
        link.click();
        URL.revokeObjectURL(url);
      },
      // El aviso del error lo da `httpErrorAlertInterceptor`.
      error: () => this.exporting.set(false),
    });
  }

  // Reproceso por rango (CU14): el modal inicia la carga y la tarjeta muestra su avance.
  protected readonly reprocessOpen = signal(false);

  protected openReprocess(): void {
    // Defensa en profundidad: el botón ya se oculta sin `capture_sales`.
    if (this.access.canReprocessSales()) this.reprocessOpen.set(true);
  }

  protected reprocessStoreId(): number | null {
    const store = this.service.effectiveStore();
    return store === 'all' ? null : store;
  }
}
