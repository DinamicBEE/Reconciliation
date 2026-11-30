import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { NzCardModule } from 'ng-zorro-antd/card';
import { NzTableModule } from 'ng-zorro-antd/table';
import { NzTagModule } from 'ng-zorro-antd/tag';
import { MoneyPipe } from '../../../../core/country/money.pipe';
import { NetsuiteRequest, NetsuiteRequestLine } from '../../data/bank-report-api.service';

// Estado de la solicitud de asiento; un código nuevo sale tal cual, en gris.
const STATUS: Record<string, { label: string; color: string }> = {
  PENDING: { label: 'Confirmada con asiento pendiente', color: 'processing' },
  PROCESSING: { label: 'Asiento en proceso', color: 'processing' },
  SENT: { label: 'Asiento registrado', color: 'success' },
  ERROR: { label: 'Error de asiento', color: 'error' },
};

/**
 * Solicitud de asiento a NetSuite de una conciliación confirmada: estado, umbral e importes por medio de pago.
 *
 * @see docs/codigo/conciliacion.md#asiento-netsuite
 */
@Component({
  selector: 'app-netsuite-request',
  imports: [DatePipe, NzCardModule, NzTableModule, NzTagModule, MoneyPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './netsuite-request.html',
  styleUrl: './netsuite-request.scss',
})
export class NetsuiteRequestCard {
  readonly request = input.required<NetsuiteRequest>();

  protected readonly status = computed(
    () => STATUS[this.request().status] ?? { label: this.request().status, color: 'default' },
  );

  protected deductions(line: NetsuiteRequestLine): number {
    return line.commission + line.withholdingTax + line.withholdingVat + line.withholdingIca + line.other;
  }
}
