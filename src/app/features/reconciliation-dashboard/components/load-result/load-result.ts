import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { NzCardModule } from 'ng-zorro-antd/card';
import { BankReportImport } from '../../data/bank-report-api.service';

/**
 * Resultado de cargar un reporte del banco (CU8 paso 6): incorporados, omitidos por duplicado, con error y leídos.
 *
 * @remarks Cuatro tarjetas con icono de semáforo; las líneas rechazadas se despliegan debajo.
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

  protected readonly errorCount = computed(() => this.result().problems.length);
}
