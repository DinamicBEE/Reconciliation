import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzCardModule } from 'ng-zorro-antd/card';
import { CatalogService } from '../../../core/services/catalog.service';
import { CaptureJobService } from '../data/capture-job.service';
import { describeCaptureJob } from '../data/capture-result.util';

const TITLE = { RUNNING: 'Reproceso en curso', OK: 'Reproceso terminado', INCOMPLETE: 'Reproceso incompleto', ERROR: 'Reproceso con error' };

/**
 * Tarjeta del reproceso en segundo plano: avance con `<progress>` nativo y, al terminar, el resumen.
 *
 * @see docs/codigo/ventas.md#reprocesar
 */
@Component({
  selector: 'app-capture-job-card',
  imports: [DecimalPipe, NzCardModule, NzButtonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './capture-job-card.html',
  styleUrl: './capture-job-card.scss',
})
export class CaptureJobCard {
  protected readonly jobs = inject(CaptureJobService);
  private readonly catalog = inject(CatalogService);

  protected readonly title = computed(() => {
    if (this.jobs.followError()) return 'Seguimiento del reproceso perdido';
    const job = this.jobs.job();
    return job ? TITLE[job.status] : '';
  });

  protected readonly variant = computed(() => {
    if (this.jobs.followError()) return 'warning';
    const job = this.jobs.job();
    if (!job || job.status === 'RUNNING') return 'running';
    if (job.status === 'INCOMPLETE') return 'warning';
    return job.status === 'OK' ? 'success' : 'error';
  });

  /** Texto final para el `role="status"`; vacío mientras avanza para no anunciar cada consulta. */
  protected readonly finalText = computed(() => {
    const job = this.jobs.job();
    if (this.jobs.followError()) return this.jobs.followError()!;
    return job ? (describeCaptureJob(job)?.text ?? '') : '';
  });

  protected storeName(id: number): string {
    return this.catalog.findUbicacion(id)?.nombre ?? `#${id}`;
  }

  protected formatDate(iso: string): string {
    return iso.split('-').reverse().join('/');
  }
}
