import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { NzTagModule } from 'ng-zorro-antd/tag';
import { ReconciliationStatus } from '../../models/reconciliation-item.model';

/**
 * Estado de conciliación de una venta: los 3 del portal más los 2 que deja el cruce con el banco.
 *
 * @see docs/codigo/ventas.md#estado-de-conciliacion-de-venta
 */
export type SaleReconciliationStatusCode = ReconciliationStatus | 'diferencia' | 'sin_coincidencia';

// No reutiliza `MatchStatusTag`: `ReconciliationStatus` es otro concepto (por grupo, no por orden).
const STATUS_META: Record<SaleReconciliationStatusCode, { label: string; color: string }> = {
  conciliado: { label: 'Conciliado', color: 'success' },
  desconciliado: { label: 'Desconciliado', color: 'error' },
  por_conciliar: { label: 'Por conciliar', color: 'warning' },
  diferencia: { label: 'Con diferencia', color: 'orange' },
  sin_coincidencia: { label: 'Sin coincidencia', color: 'volcano' },
};

/** Código que conoce la etiqueta; los demás se pintan con la descripción del catálogo. */
export function isSaleReconciliationStatusCode(code: string): code is SaleReconciliationStatusCode {
  return Object.hasOwn(STATUS_META, code);
}

@Component({
  selector: 'app-reconciliation-status-tag',
  imports: [NzTagModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: ` <nz-tag [nzColor]="meta().color">{{ meta().label }}</nz-tag> `,
})
export class ReconciliationStatusTag {
  // Un código desconocido usa `fallbackLabel` (la descripción del backend) en gris.
  readonly status = input.required<string>();
  readonly fallbackLabel = input<string | null>(null);

  protected readonly meta = computed(() => {
    const code = this.status();
    return isSaleReconciliationStatusCode(code)
      ? STATUS_META[code]
      : { label: this.fallbackLabel() ?? code, color: 'default' };
  });
}
