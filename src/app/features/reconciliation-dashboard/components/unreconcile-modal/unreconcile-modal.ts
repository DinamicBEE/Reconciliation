import { ChangeDetectionStrategy, Component, ElementRef, computed, effect, input, output, signal, viewChild } from '@angular/core';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzModalModule } from 'ng-zorro-antd/modal';
import { ReconciliationRun } from '../../data/reconciliation-run.model';
import { validateNote } from '../../reconciliation-process/line-detail/note.util';

/**
 * Modal "Desconciliar" (CU10): pide el motivo, obligatorio, antes de solicitar la reversión.
 *
 * @remarks Abierto mientras `run` no sea `null`; el motivo pasa las mismas reglas que las notas de línea.
 * @see docs/codigo/conciliacion.md#desconciliar
 */
@Component({
  selector: 'app-unreconcile-modal',
  imports: [NzModalModule, NzInputModule, NzButtonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './unreconcile-modal.html',
  styleUrl: './unreconcile-modal.scss',
})
export class UnreconcileModal {
  readonly run = input<ReconciliationRun | null>(null);
  readonly confirmed = output<string>();
  readonly cancelled = output<void>();

  private readonly field = viewChild<ElementRef<HTMLTextAreaElement>>('reasonField');
  protected readonly reason = signal('');
  protected readonly touched = signal(false);
  protected readonly error = computed(() => validateNote(this.reason()));
  // El error se muestra (y se anuncia) solo tras interactuar o intentar confirmar.
  protected readonly showError = computed(() => this.touched() && this.error() !== null);

  constructor() {
    effect(() => {
      this.run();
      this.reason.set('');
      this.touched.set(false);
    });
  }

  protected period(run: ReconciliationRun): string {
    return `${this.formatDate(run.periodStart)} – ${this.formatDate(run.periodEnd)}`;
  }

  // Con error lleva el foco al campo para que el lector de pantalla lea el mensaje.
  protected submit(): void {
    this.touched.set(true);
    if (this.error() !== null) {
      this.field()?.nativeElement.focus();
      return;
    }
    this.confirmed.emit(this.reason().trim());
  }

  private formatDate(isoDate: string): string {
    const [year, month, day] = isoDate.split('-');
    return `${day}/${month}/${year}`;
  }
}
