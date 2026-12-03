import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { NzTagModule } from 'ng-zorro-antd/tag';

// Color por código; el texto siempre es la descripción del backend.
const STATUS_COLOR: Record<string, string> = {
  PENDING: 'default',
  SENT: 'blue',
  POSTED: 'success',
  POSTED_WITH_WARNING: 'warning',
  FAILED: 'error',
  EXCLUDED: 'purple',
};

/**
 * Estado de integración de una venta con NetSuite (DED 7.7 y 7.29).
 *
 * @remarks Un código desconocido se pinta en gris con su descripción.
 * @see docs/codigo/ventas.md#integracion-netsuite
 */
@Component({
  selector: 'app-integration-status-tag',
  imports: [NzTagModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: ` <nz-tag [nzColor]="color()">{{ description() }}</nz-tag> `,
})
export class IntegrationStatusTag {
  readonly code = input.required<string>();
  readonly description = input.required<string>();

  protected readonly color = computed(() => STATUS_COLOR[this.code()] ?? 'default');
}
