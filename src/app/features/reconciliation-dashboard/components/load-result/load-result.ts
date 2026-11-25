import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { NzCardModule } from 'ng-zorro-antd/card';
import { BankReportImport } from '../../data/bank-report-api.service';

/**
 * Resultado de cargar el reporte del banco (CU8 paso 6): incorporados, omitidos por duplicado y con error.
 *
 * @see docs/codigo/conciliacion.md#reportes-del-banco
 */
@Component({
  selector: 'app-load-result',
  imports: [DecimalPipe, NzCardModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './load-result.html',
  styleUrl: './load-result.scss',
})
export class LoadResult {
  readonly result = input.required<BankReportImport>();
  readonly bankName = input<string | null>(null);

  protected readonly errorCount = computed(() => this.result().problems.length);

  // dd/MM/yyyy – dd/MM/yyyy; vacío si el back no trae el rango.
  protected readonly period = computed(() => {
    const { transactionDateFrom: from, transactionDateTo: to } = this.result();
    if (!from || !to) return '';
    const fmt = (iso: string) => iso.split('-').reverse().join('/');
    return from === to ? fmt(from) : `${fmt(from)} – ${fmt(to)}`;
  });
}
