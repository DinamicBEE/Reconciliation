import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  linkedSignal,
  input,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzCardModule } from 'ng-zorro-antd/card';
import { NzDrawerModule } from 'ng-zorro-antd/drawer';
import { NzMessageService } from 'ng-zorro-antd/message';
import { NzModalModule, NzModalService } from 'ng-zorro-antd/modal';
import { NzStepsModule } from 'ng-zorro-antd/steps';
import { NzSelectModule } from 'ng-zorro-antd/select';
import { NzTableModule } from 'ng-zorro-antd/table';
import { Subscription, concatMap, from, interval, map, switchMap, take, tap, toArray } from 'rxjs';
import { rxResource } from '@angular/core/rxjs-interop';
import { MoneyPipe } from '../../../core/country/money.pipe';
import { BankFileDropzone } from '../components/bank-file-dropzone/bank-file-dropzone';
import { ProcessingIndicator } from '../components/processing-indicator/processing-indicator';
import { StatementResult } from '../components/statement-result/statement-result';
import { LoadResult } from '../components/load-result/load-result';
import { BankCatalogService, BankOption } from '../data/bank-catalog.service';
import {
  BankReportApiService,
  BankReportImport,
  ManualRelation,
  ResidualConfirmationRequired,
  blockingGroups,
  residualConfirmation,
  ReconciliationConfirm,
  describeBankReportError,
  isNotFound,
  mergeRunWithHeader,
  statementErrorResult,
  toReconciliationResult,
  toStatementResult,
} from '../data/bank-report-api.service';
import { BankStatementResult } from '../data/bank-statement.util';
import {
  ReconciliationBankMovement,
  ReconciliationResult,
  ReconciliationResultRow,
  ReconciliationResultStatus,
} from '../data/reconciliation-result.model';
import { ResultCsvAdjustment, bankTotal, buildResultCsv } from '../data/reconciliation-result.util';
import { ReconciliationRunsStore } from '../data/reconciliation-runs.store';
import { ConfirmLeave } from './confirm-leave.guard';
import { LINE_ACTION_LABEL, LineDetail, LineResolution } from './line-detail/line-detail';
import { ResultStatusTag } from './result-status-tag/result-status-tag';
import { BankFormatReader } from '../data/bank-format-reader.service';
import { BankFormatCheck } from '../data/bank-format.util';
import { NetsuiteRequestCard } from '../components/netsuite-request/netsuite-request';
import { createResultSearch } from '../data/result-search';
import { NzInputModule } from 'ng-zorro-antd/input';
import { PageHeaderService } from '../../../core/layout/header/page-header.service';

const STEP_COUNT = 3;

// Paso "Validación": la barra sube 10% por segundo hasta el 80%; el 100% llega con la respuesta.
const VALIDATION_TICK_MS = 1000;
const VALIDATION_TICK_PCT = 10;
const VALIDATION_MAX_TICKS = 8;

// Los 3 KPI del resultado, en orden de semáforo; `status` es el filtro que activan.
const RESULT_KPIS = [
  { key: 'coincidencias', label: 'Coincidencias', variant: 'success', status: 'coincide' },
  { key: 'diferencias', label: 'Diferencias', variant: 'warning', status: 'diferencia' },
  {
    key: 'sinCoincidencias',
    label: 'Sin coincidencias',
    variant: 'error',
    status: 'sin_coincidencia',
  },
] as const;

/** Indicador que pone sus líneas primero en la tabla; `por_gestionar` son las de checkbox bloqueado. */
export type KpiFocus = ReconciliationResultStatus | 'por_gestionar';

/**
 * Proceso de 3 pasos de una conciliación (`/conciliacion/:runId/proceso`); solo avanza con "Siguiente".
 *
 * @see docs/codigo/conciliacion.md#proceso-paso-a-paso
 */
@Component({
  selector: 'app-reconciliation-process',
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    NzStepsModule,
    NzSelectModule,
    NzCardModule,
    NzButtonModule,
    NzModalModule,
    NzTableModule,
    NzDrawerModule,
    LineDetail,
    ResultStatusTag,
    BankFileDropzone,
    StatementResult,
    LoadResult,
    ProcessingIndicator,
    NetsuiteRequestCard,
    NzInputModule,
    MoneyPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './reconciliation-process.html',
  styleUrl: './reconciliation-process.scss',
})
export class ReconciliationProcess implements ConfirmLeave {
  private readonly pageHeader = inject(PageHeaderService);
  // Ligado a :runId de la ruta (withComponentInputBinding, ver app.config.ts).
  readonly runId = input<string>();
  /** Banco o canal elegido en "Nueva conciliación" (`?bank=`); con él, el paso 1 no pide el banco. */
  readonly bankParam = input<string | undefined>(undefined, { alias: 'bank' });
  private readonly formatReader = inject(BankFormatReader);

  private readonly router = inject(Router);
  private readonly runs = inject(ReconciliationRunsStore);
  private readonly message = inject(NzMessageService);
  private readonly modal = inject(NzModalService);
  private readonly bankReports = inject(BankReportApiService);
  private readonly bankCatalog = inject(BankCatalogService);
  private readonly destroyRef = inject(DestroyRef);

  // Encabezado de `GET .../results`: la conciliación si la sesión no la tiene y sus reportes ya ligados.
  private readonly header = rxResource({
    params: () => this.runId() || undefined,
    stream: ({ params: id }) => this.bankReports.results(id, 1, 1).pipe(map((page) => page.reconciliation)),
  });
  private readonly headerValue = computed(() => (this.header.hasValue() ? (this.header.value() ?? null) : null));
  protected readonly run = computed(() => mergeRunWithHeader(this.runs.find(this.runId()), this.headerValue()));
  protected readonly runLoading = computed(() => this.header.isLoading() && !this.runs.find(this.runId()));
  // Falla de red o del servidor (no un 404): se ofrece reintentar en vez de "no existe".
  protected readonly runFailed = computed(() => {
    const err = this.header.error();
    return !!err && !isNotFound(err);
  });
  /** Reportes que el back ya tiene ligados; se quitan con `DELETE .../files/{fileId}`. */
  protected readonly linkedFiles = computed(() => this.headerValue()?.files ?? []);
  // Ya no está pendiente: el backend no acepta reportes ni cruces.
  protected readonly confirmed = computed(() => {
    const status = this.run()?.status;
    return !!status && status !== 'pendiente';
  });

  // Paso 1: un reporte por banco o canal (`GET /reconciliations/banks`); el archivo válido se agrega a la lista.
  protected readonly banks = this.bankCatalog.banks;
  protected readonly banksLoading = this.bankCatalog.loading;
  // `?bank=` del alta o, al continuar, el banco de la conciliación en el back.
  protected readonly fixedBankCode = computed(() => this.bankParam() || this.headerValue()?.bank || null);
  protected readonly fixedBank = computed(() => this.bankCatalog.find(this.fixedBankCode()));
  protected readonly bankCode = linkedSignal<string | null>(() => this.fixedBankCode());
  protected readonly bank = computed(() => this.bankCatalog.find(this.bankCode()));

  protected readonly currentStep = signal(0);
  protected readonly isLastStep = computed(() => this.currentStep() === STEP_COUNT - 1);

  // Paso 1: extracto bancario, leído y revisado al cargarlo.
  protected readonly bankFile = signal<File | null>(null);
  protected readonly statement = signal<BankStatementResult | null>(null);
  protected readonly reading = signal(false);
  // Banco con que se leyó la vista previa del card derecho.
  protected readonly previewBank = signal<BankOption | null>(null);
  /** Reportes listos para cargar, uno por banco o canal. */
  protected readonly reports = signal<readonly ProcessReport[]>([]);
  protected readonly reportCodes = computed(() => new Set(this.reports().map((r) => r.bank.code)));

  // Paso 2 · Validación: carga del reporte, cruce contra las ventas y resultado (reconciliation-service).
  protected readonly validationProgress = signal(0);
  protected readonly validationDone = signal(false);
  protected readonly validationError = signal<string | null>(null);
  // Conteos de la carga del reporte (incorporados, omitidos por duplicado y con error).
  protected readonly loadResults = signal<readonly BankReportImport[]>([]);
  private validationSub: Subscription | null = null;
  private readSub: Subscription | null = null;
  private confirmSub: Subscription | null = null;
  private refreshSub: Subscription | null = null;
  // Bancos de la conciliación (subtítulo de las filas sin franquicia), para volver a armar el resultado.
  private resultBanks = '';

  // Paso 2 → 3: confirmación de la conciliación en el backend.
  protected readonly confirming = signal(false);
  protected readonly confirmation = signal<ReconciliationConfirm | null>(null);

  // Resultado POS contra banco; al llegar reemplaza la animación de espera.
  protected readonly result = signal<ReconciliationResult | null>(null);
  protected readonly resultKpis = RESULT_KPIS;

  // Indicador activo: sus líneas van primero en la tabla (conserva el orden dentro de cada grupo).
  protected readonly focus = signal<KpiFocus | null>(null);
  protected readonly pageIndex = signal(1);
  /** Búsqueda por referencia en el servidor; solo filtra lo que se ve. */
  protected readonly search = createResultSearch(this.runId);
  protected readonly tableRows = computed(() => {
    const ids = this.search.ids();
    const rows = ids ? this.rows().filter((row) => ids.has(row.id)) : this.rows();
    const focus = this.focus();
    if (!focus) return rows;
    const matches = (row: ReconciliationResultRow) =>
      focus === 'por_gestionar' ? !this.isCheckable(row) : row.status === focus;
    return [...rows.filter(matches), ...rows.filter((row) => !matches(row))];
  });

  // Línea abierta en el drawer de detalle y acciones ya registradas por línea.
  protected readonly managing = signal<ReconciliationResultRow | null>(null);
  // Viven en el store (por conciliación) para que el detalle de la conciliación las vea y las continúe.
  protected readonly resolutions = computed(() => this.runs.resolutionsOf(this.runId()));
  protected readonly actionLabel = LINE_ACTION_LABEL;

  // Una línea con diferencia o sin coincidencia solo se puede marcar tras una acción en su detalle.
  protected readonly selectedIds = signal<ReadonlySet<string>>(new Set());
  private readonly rows = computed(() => this.result()?.rows ?? []);
  private readonly checkableRows = computed(() =>
    this.rows().filter((row) => this.isCheckable(row)),
  );
  protected readonly allRowsChecked = computed(
    () => this.result() !== null && this.rows().every((row) => this.selectedIds().has(row.id)),
  );
  // Líneas que siguen con el checkbox bloqueado: falta una acción en su detalle.
  protected readonly pendingCount = computed(
    () => this.rows().filter((row) => !this.isCheckable(row)).length,
  );
  protected readonly pendingPercentage = computed(() =>
    this.rows().length === 0
      ? 0
      : Math.round((this.pendingCount() / this.rows().length) * 1000) / 10,
  );

  // Resumen del paso 3: los totales vienen del back; los conteos, de las acciones registradas.
  protected readonly summary = computed(() => {
    const res = this.result();
    if (!res) return null;
    const resolved = [...this.resolutions().values()].filter((r) => r.type !== 'pendiente').length;
    const reconciled = res.rows.filter((row) => row.status === 'coincide').length + resolved;
    const percentage =
      res.rows.length === 0 ? 0 : Math.round((reconciled / res.rows.length) * 1000) / 10;
    return {
      totalPos: res.totals.pos,
      totalBank: res.totals.bank,
      resolved,
      reconciled,
      percentage,
    };
  });
  protected readonly allChecked = computed(
    () =>
      this.checkableRows().length > 0 &&
      this.checkableRows().every((row) => this.selectedIds().has(row.id)),
  );
  protected readonly indeterminate = computed(
    () => this.selectedIds().size > 0 && !this.allChecked(),
  );

  // Paso 1: extracto válido. Paso 2: respuesta del back y todas las líneas marcadas.
  protected readonly canNext = computed(() => {
    switch (this.currentStep()) {
      case 0:
        return !this.confirmed() && !this.reading() && (this.reports().length > 0 || this.linkedFiles().length > 0);
      case 1:
        return this.validationDone() && this.allRowsChecked() && !this.confirming();
      default:
        return true;
    }
  });

  // "Finalizar" sale con la confirmación ya resuelta (o sin cambios que perder).
  private allowLeave = false;
  private leaveDialogOpen = false;

  constructor() {
    this.pageHeader.bind(() => {
      const run = this.run();
      return {
        subtitle: run
          ? `${run.code} · ${run.storeName} · ${this.formatDate(run.periodStart)} – ${this.formatDate(run.periodEnd)}`
          : null,
      };
    });
    this.bankCatalog.ensureLoaded();
    this.destroyRef.onDestroy(() => {
      this.validationSub?.unsubscribe();
      this.readSub?.unsubscribe();
      this.confirmSub?.unsubscribe();
      this.refreshSub?.unsubscribe();
    });
  }

  // Navega al padre, no `Location.back()`: MASTER.md "Patrón: encabezado de página".
  protected onBack(): void {
    this.router.navigateByUrl('/conciliacion');
  }

  /**
   * Pide confirmación para salir si hay un archivo cargado; lo invoca `confirmLeaveGuard`.
   *
   * @returns `false` sin abrir otro diálogo si ya hay uno abierto.
   * @see docs/codigo/conciliacion.md#proceso-paso-a-paso
   */
  confirmLeave(nextUrl: string): boolean | Promise<boolean> {
    if (this.allowLeave || (this.bankFile() === null && this.reports().length === 0)) return true;
    if (this.leaveDialogOpen) return false;

    const toReconciliation = nextUrl.split(/[?#]/)[0] === '/conciliacion';
    this.leaveDialogOpen = true;
    return new Promise<boolean>((resolve) => {
      const settle = (leave: boolean) => {
        this.leaveDialogOpen = false;
        resolve(leave);
      };
      this.modal.confirm({
        nzTitle: '¿Salir de la conciliación?',
        nzContent: `Los cambios realizados se perderán si ${toReconciliation ? 'regresas a la página de conciliación' : 'sales de esta pantalla'}. ¿Deseas continuar?`,
        nzOkText: 'Salir',
        nzOkDanger: true,
        nzCancelText: 'Cancelar',
        nzOnOk: () => settle(true),
        nzOnCancel: () => settle(false),
      });
    });
  }

  protected onNext(): void {
    if (!this.canNext()) return;
    if (this.isLastStep()) {
      this.allowLeave = true;
      this.onBack();
      return;
    }
    // Del paso 2 al 3 se confirma la conciliación; solo avanza si el backend la confirmó.
    if (this.currentStep() === 1) {
      this.confirmReconciliation();
      return;
    }
    this.currentStep.update((step) => step + 1);
    // Al salir del paso 1 se carga el reporte en la conciliación.
    if (this.currentStep() === 1) this.startValidation();
  }

  /** Residuo sobre el umbral (409 de `confirm`): se pide confirmarlo de forma expresa. */
  protected readonly residual = signal<ResidualConfirmationRequired | null>(null);

  /**
   * Confirma en el back; con residuo sobre el umbral abre el aviso y reintenta con `confirmResidual`.
   *
   * @see docs/codigo/conciliacion.md#asiento-netsuite
   */
  private confirmReconciliation(confirmResidual = false): void {
    const run = this.run();
    if (!run) return;
    this.confirming.set(true);
    this.confirmSub?.unsubscribe();
    this.confirmSub = this.bankReports.confirm(run.id, confirmResidual).subscribe({
      next: (confirmation) => {
        this.confirming.set(false);
        this.residual.set(null);
        this.confirmation.set(confirmation);
        if (confirmation.netsuite) this.runs.saveNetsuite(run.id, confirmation.netsuite);
        this.runs.upsert([{ ...run, status: 'conciliado' }]);
        this.currentStep.set(2);
      },
      error: (err: unknown) => {
        this.confirming.set(false);
        const residual = confirmResidual ? null : residualConfirmation(err);
        if (residual) {
          this.residual.set(residual);
          return;
        }
        this.message.error(describeBankReportError(err), { nzDuration: 8000 });
      },
    });
  }

  protected confirmWithResidual(): void {
    if (this.residual() && !this.confirming()) this.confirmReconciliation(true);
  }

  // Carga → cruce → resultado completo; la barra avanza sola hasta el 80% y el 100% llega con el resultado.
  protected startValidation(): void {
    const run = this.run();
    const reports = this.reports();
    if (!run || (reports.length === 0 && this.linkedFiles().length === 0)) return;
    const bankNames = new Set([...reports.map((r) => r.bank.name), ...this.linkedFiles().map((f) => this.bankName(f.bank))]);

    this.validationSub?.unsubscribe();
    this.validationProgress.set(0);
    this.validationDone.set(false);
    this.validationError.set(null);
    this.loadResults.set([]);
    this.result.set(null);
    this.selectedIds.set(new Set());
    this.focus.set(null);
    this.pageIndex.set(1);

    const sub = new Subscription();
    const ticker = interval(VALIDATION_TICK_MS)
      .pipe(take(VALIDATION_MAX_TICKS))
      .subscribe((tick) => this.validationProgress.set((tick + 1) * VALIDATION_TICK_PCT));
    sub.add(ticker);
    sub.add(
      // Un reporte tras otro; luego un solo cruce con todos los de la conciliación.
      from(reports)
        .pipe(
          concatMap((report) => this.bankReports.uploadFile(run.id, report.bank.code, report.file)),
          tap((loaded) => this.loadResults.update((list) => [...list, loaded])),
          toArray(),
          switchMap(() => this.bankReports.match(run.id)),
          switchMap(() => this.bankReports.allResults(run.id)),
        )
        .subscribe({
          next: ({ summary, items }) => {
            // Si responde antes del 80%, se corta el temporizador para que la barra no retroceda.
            ticker.unsubscribe();
            this.validationProgress.set(100);
            this.resultBanks = [...bankNames].join(' / ');
            const result = toReconciliationResult(summary, items, this.resultBanks);
            this.result.set(result);
            // Las líneas ya resueltas (p. ej. desde el detalle de la conciliación) arrancan marcadas.
            this.selectedIds.set(new Set(result.rows.filter((row) => this.resolutions().has(row.id)).map((row) => row.id)));
            this.header.reload();
            this.validationDone.set(true);
          },
          error: (err: unknown) => {
            ticker.unsubscribe();
            this.validationError.set(describeBankReportError(err));
          },
        }),
    );
    this.validationSub = sub;
  }

  // Desde el error del paso 2: vuelve al paso 1 con el mismo archivo.
  protected backToUpload(): void {
    this.validationSub?.unsubscribe();
    this.validationError.set(null);
    this.currentStep.set(0);
  }

  // Volver a pulsar el indicador activo quita el orden; siempre regresa a la página 1.
  protected toggleFocus(focus: KpiFocus): void {
    this.focus.update((current) => (current === focus ? null : focus));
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
    return this.resolutions().get(row.id)?.comment || (row.manual || row.pending ? (row.manualNote ?? '') : '');
  }

  protected isCheckable(row: ReconciliationResultRow): boolean {
    return row.status === 'coincide' || !!row.pending || this.resolutions().has(row.id);
  }

  protected onCheckAll(checked: boolean): void {
    this.selectedIds.set(new Set(checked ? this.checkableRows().map((row) => row.id) : []));
  }

  protected onCheck(row: ReconciliationResultRow, checked: boolean): void {
    if (checked && !this.isCheckable(row)) return;
    this.selectedIds.update((current) => {
      const next = new Set(current);
      if (checked) next.add(row.id);
      else next.delete(row.id);
      return next;
    });
  }

  protected openDetail(row: ReconciliationResultRow): void {
    this.managing.set(row);
  }

  protected closeDetail(): void {
    this.managing.set(null);
  }

  // Registrar la acción habilita la marca de la línea y la marca.
  protected onLineResolved(resolution: LineResolution): void {
    const runId = this.runId();
    if (runId) this.runs.saveResolution(runId, resolution);
    this.selectedIds.update((current) => new Set(current).add(resolution.rowId));
    this.closeDetail();
    this.message.success(`${LINE_ACTION_LABEL[resolution.type]}.`);
  }

  /**
   * Relación manual hecha o deshecha en el back: marca o desmarca sus filas y vuelve a pedir el resultado.
   *
   * @see docs/codigo/conciliacion.md#relaciones-manuales
   */
  protected onRelated(relation: ManualRelation): void {
    this.applyBackChange(relation, relation.group ? 'Relación guardada.' : 'Relación deshecha.', !!relation.group);
  }

  /** Línea marcada como pendiente en el back: queda marcada en la tabla y se vuelve a pedir el resultado. */
  protected onMarkedPending(relation: ManualRelation): void {
    this.applyBackChange(relation, `${LINE_ACTION_LABEL.pendiente}.`, true);
  }

  // Marca o desmarca las filas que cambió el back y vuelve a pedir el resultado.
  private applyBackChange(relation: ManualRelation, text: string, select: boolean): void {
    const run = this.run();
    if (!run) return;
    this.closeDetail();
    this.message.success(text);
    const ids = relation.items.map((item) => String(item.id));
    this.selectedIds.update((current) => {
      const next = new Set(current);
      for (const id of ids) {
        if (select) next.add(id);
        else next.delete(id);
      }
      return next;
    });
    this.refreshSub?.unsubscribe();
    this.refreshSub = this.bankReports.allResults(run.id).subscribe({
      next: ({ summary, items }) => {
        this.result.set(toReconciliationResult(summary, items, this.resultBanks));
        // Una relación que quedó con diferencia no se puede marcar: se quita de la selección.
        this.selectedIds.update((current) => new Set(this.rows().filter((r) => current.has(r.id) && this.isCheckable(r)).map((r) => r.id)));
      },
      error: (err: unknown) => this.message.error(describeBankReportError(err), { nzDuration: 8000 }),
    });
  }

  private csvAdjustments(): Map<string, ResultCsvAdjustment> {
    return new Map(
      [...this.resolutions().values()].map((r) => [
        r.rowId,
        { movements: r.type === 'ajuste' ? (r.movements ?? null) : null, note: r.comment },
      ]),
    );
  }

  // CSV con BOM UTF-8 para que Excel respete los acentos.
  protected onDownload(): void {
    const result = this.result();
    const run = this.run();
    if (!result || !run) return;
    const blob = new Blob(['﻿' + buildResultCsv(result.rows, this.csvAdjustments())], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `conciliacion_${run.id}_resultados.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  protected formatDate(isoDate: string): string {
    const [year, month, day] = isoDate.split('-');
    return `${day}/${month}/${year}`;
  }

  protected onBankFileSelected(file: File): void {
    this.bankFile.set(file);
    this.readBankFile(file);
  }

  // Cambiar de banco vuelve a leer el archivo que aún no se agregó con el lector de ese banco.
  protected onBankChange(code: string | null): void {
    this.bankCode.set(code);
    const file = this.bankFile();
    if (file) {
      this.readBankFile(file);
      return;
    }
    // Sin archivo, la vista previa anterior ya no corresponde al banco elegido.
    this.readSub?.unsubscribe();
    this.statement.set(null);
    this.previewBank.set(null);
  }

  protected reloadRun(): void {
    this.header.reload();
  }

  /** Id del reporte ligado que se está quitando. */
  protected readonly removingFileId = signal<number | null>(null);

  /**
   * Quita un reporte ya ligado; si había relaciones manuales con sus movimientos, el back lo impide.
   *
   * @see docs/codigo/conciliacion.md#reportes-del-banco
   */
  protected removeLinkedFile(file: { fileId: number; bank: string; fileName: string }): void {
    const run = this.run();
    if (!run || this.confirmed() || this.removingFileId() !== null) return;
    this.modal.confirm({
      nzTitle: 'Quitar reporte',
      nzContent: `¿Quitar <b>${escapeHtml(file.fileName)}</b> (${escapeHtml(this.bankName(file.bank))}) de la conciliación? Si es el único de su banco, el cruce se rehace sin él.`,
      nzOkText: 'Quitar',
      nzOkDanger: true,
      nzCancelText: 'Cancelar',
      nzOnOk: () => {
        this.removingFileId.set(file.fileId);
        this.bankReports.removeFile(run.id, file.fileId).subscribe({
          next: (removal) => {
            this.removingFileId.set(null);
            this.header.reload();
            this.message.success(
              removal.rematched ? `Se quitó ${file.fileName} y se volvió a cruzar sin él.` : `Se quitó ${file.fileName}.`,
            );
          },
          error: (err: unknown) => {
            this.removingFileId.set(null);
            const groups = blockingGroups(err);
            const text = groups.length
              ? `Hay relaciones manuales con movimientos de ese banco (${groups.join(', ')}). Deshazlas primero desde el detalle de cada línea.`
              : describeBankReportError(err);
            this.message.error(text, { nzDuration: 8000 });
          },
        });
      },
    });
  }

  protected removeReport(code: string): void {
    this.reports.update((list) => list.filter((r) => r.bank.code !== code));
  }

  protected bankName(code: string): string {
    return this.bankCatalog.find(code)?.name ?? code;
  }

  // Cada lectura invalida la anterior: el resultado de un archivo viejo no se pinta.
  private readSeq = 0;

  /**
   * Revisa el formato en el front según el banco y, si sirve, pide la vista previa al back.
   *
   * @see docs/codigo/conciliacion.md#formato-de-reportes
   */
  private readBankFile(file: File): void {
    const bank = this.bank();
    const seq = ++this.readSeq;
    this.readSub?.unsubscribe();
    this.statement.set(null);
    this.previewBank.set(bank);
    if (!bank) {
      this.reading.set(false);
      return;
    }
    this.reading.set(true);
    void this.formatReader.check(bank.code, file).then((check) => {
      if (seq !== this.readSeq) return;
      if (!check.ok) {
        this.statement.set(formatErrorResult(check));
        this.reading.set(false);
        return;
      }
      this.previewOnBack(bank, file);
    });
  }

  // Vista previa (`POST .../bank-reports/read`); si es válido se agrega (o reemplaza el de ese banco)
  // y la zona de carga queda libre para otro.
  private previewOnBack(bank: BankOption, file: File): void {
    this.readSub = this.bankReports.read(bank.code, file).subscribe({
      next: (read) => {
        const statement = toStatementResult(read);
        this.statement.set(statement);
        this.reading.set(false);
        if (statement.state === 'valid') {
          this.reports.update((list) => [...list.filter((r) => r.bank.code !== bank.code), { bank, file, statement }]);
          this.bankFile.set(null);
          this.bankCode.set(this.fixedBankCode());
        }
      },
      error: (err: unknown) => {
        this.statement.set(statementErrorResult(err));
        this.reading.set(false);
      },
    });
  }
}

// El formato no corresponde al banco: el card derecho lo muestra como "Archivo inválido" con las columnas faltantes.
function formatErrorResult(check: BankFormatCheck): BankStatementResult {
  return { state: 'invalid', summary: null, reason: check.reason, missingColumns: check.missingColumns, invalidRows: [] };
}

/** Reporte del paso 1 ya leído y válido, listo para cargarse en la conciliación. */
interface ProcessReport {
  bank: BankOption;
  file: File;
  statement: BankStatementResult;
}

// El nombre del archivo viene del usuario: se escapa antes de ir al HTML del modal.
function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c);
}
