import { HttpErrorResponse } from '@angular/common/http';
import { CaptureJob } from './sales-api.service';

/** Nivel del aviso de "Reprocesar" (tipo de `NzMessageService`). */
export type CaptureMessageLevel = 'success' | 'warning' | 'error' | 'info';

/** Aviso para la persona sobre el reproceso. */
export interface CaptureMessage {
  level: CaptureMessageLevel;
  text: string;
}

/** "N documentos recibidos: X nuevos, Y ya existían, Z con error." */
export function captureJobCounts(job: CaptureJob): string {
  const docs = job.capturedCount === 1 ? 'documento recibido' : 'documentos recibidos';
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  return `${job.capturedCount} ${docs}: ${plural(job.insertedCount, 'nuevo', 'nuevos')}, ${plural(
    job.skippedCount,
    'ya existía',
    'ya existían',
  )}${job.failedCount ? `, ${job.failedCount} con error` : ''}.`;
}

/**
 * Aviso al terminar la carga en segundo plano; `null` mientras sigue en curso.
 *
 * @see docs/codigo/ventas.md#reprocesar
 */
export function describeCaptureJob(job: CaptureJob): CaptureMessage | null {
  switch (job.status) {
    case 'RUNNING':
      return null;
    case 'OK':
      return { level: 'success', text: `El reproceso terminó correctamente. ${captureJobCounts(job)}` };
    case 'INCOMPLETE':
      return {
        level: 'warning',
        text: `El reproceso terminó incompleto: ${job.problems.length} ${
          job.problems.length === 1 ? 'captura' : 'capturas'
        } con problemas. ${captureJobCounts(job)}`,
      };
    case 'ERROR':
    default:
      return { level: 'error', text: 'El reproceso no pudo capturar nada. Revisa el detalle de las capturas con problemas.' };
  }
}

/**
 * Traduce un error al iniciar o seguir la carga (400, 403, 404, 409, 0 o `ProblemDetail`).
 *
 * @param following - `true` si falló la consulta de avance, no el arranque.
 * @see docs/codigo/ventas.md#reprocesar
 */
export function describeCaptureJobError(err: unknown, following = false): CaptureMessage {
  if (err instanceof HttpErrorResponse) {
    const detail = typeof err.error?.detail === 'string' ? err.error.detail : null;
    if (following && err.status === 404) {
      return {
        level: 'warning',
        text: 'Se perdió el seguimiento del reproceso (el servicio se reinició). Revisa las ventas o vuelve a reprocesar.',
      };
    }
    if (err.status === 409) {
      return { level: 'warning', text: detail ?? 'Ya hay otro reproceso en curso; espera a que termine.' };
    }
    if (err.status === 403) {
      return { level: 'error', text: 'Tu cuenta no tiene el permiso para reprocesar ventas (capture_sales).' };
    }
    if (err.status === 0) {
      return { level: 'error', text: 'No se pudo conectar con el servidor. Intenta de nuevo.' };
    }
    if (detail) {
      return { level: 'error', text: detail };
    }
  }
  return {
    level: 'error',
    text: following ? 'No se pudo consultar el avance del reproceso.' : 'No se pudo iniciar el reproceso. Intenta de nuevo.',
  };
}
