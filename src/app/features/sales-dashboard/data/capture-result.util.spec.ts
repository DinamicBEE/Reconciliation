import { HttpErrorResponse } from '@angular/common/http';
import { captureJobCounts, captureScope, captureUnits, describeCaptureJob, describeCaptureJobError } from './capture-result.util';
import { CaptureJob } from './sales-api.service';

function job(overrides: Partial<CaptureJob> = {}): CaptureJob {
  return {
    jobId: 'job-1',
    status: 'OK',
    dateFrom: '2026-10-19',
    dateTo: '2026-10-20',
    locationsRequested: 2,
    daysRequested: 2,
    capturesTotal: 4,
    capturesDone: 4,
    declaredCount: 5,
    capturedCount: 5,
    insertedCount: 3,
    skippedCount: 2,
    failedCount: 0,
    capturedAmount: 1000,
    requestedBy: 'ana',
    startedAt: '2026-10-21T10:00:00',
    finishedAt: '2026-10-21T10:01:00',
    problems: [],
    ...overrides,
  };
}

function httpError(status: number, error: unknown): HttpErrorResponse {
  return new HttpErrorResponse({ status, error, url: '/sales/capture/jobs' });
}

describe('captureUnits y captureScope', () => {
  it.each([
    [8, 8, 1, '8 ubicaciones', ''],
    [1, 1, 1, '1 ubicación', ''],
    [7, 1, 7, '7 días', ''],
    [1, 1, 7, '1 día', ''],
    [24, 8, 3, '24 consultas', '8 ubicaciones × 3 días'],
    [1, 8, 3, '1 consulta', '8 ubicaciones × 3 días'],
  ])('%i con %i ubicaciones y %i días es "%s"', (count, locations, days, units, scope) => {
    expect(captureUnits(count, locations, days)).toBe(units);
    expect(captureScope(locations, days)).toBe(scope);
  });
});

describe('captureJobCounts', () => {
  it('resume recibidos, nuevos y existentes', () => {
    expect(captureJobCounts(job())).toBe('5 ventas recibidas: 3 nuevas, 2 ya existían.');
  });

  it('agrega los fallidos cuando los hay', () => {
    expect(captureJobCounts(job({ failedCount: 1 }))).toBe('5 ventas recibidas: 3 nuevas, 2 ya existían, 1 con error.');
  });

  it('usa el singular para una venta', () => {
    expect(captureJobCounts(job({ capturedCount: 1, insertedCount: 1, skippedCount: 0 }))).toBe(
      '1 venta recibida: 1 nueva, 0 ya existían.',
    );
  });
});

describe('describeCaptureJob', () => {
  it('RUNNING devuelve null (aún no hay aviso)', () => {
    expect(describeCaptureJob(job({ status: 'RUNNING', finishedAt: null }))).toBeNull();
  });

  it('OK devuelve éxito con los conteos', () => {
    expect(describeCaptureJob(job())).toEqual({
      level: 'success',
      text: 'El reproceso terminó correctamente. 5 ventas recibidas: 3 nuevas, 2 ya existían.',
    });
  });

  it('INCOMPLETE devuelve advertencia con cuántas consultas tuvieron problemas', () => {
    const problems = [
      { ubicacionId: 7, businessDate: '2026-10-19', status: 'INCOMPLETE' as const, errorMessage: 'Faltan 2' },
      { ubicacionId: 8, businessDate: '2026-10-20', status: 'ERROR' as const, errorMessage: null },
    ];
    const msg = describeCaptureJob(job({ status: 'INCOMPLETE', failedCount: 1, problems }))!;
    expect(msg.level).toBe('warning');
    expect(msg.text).toBe(
      'El reproceso terminó incompleto: 2 consultas con problemas. 5 ventas recibidas: 3 nuevas, 2 ya existían, 1 con error.',
    );
  });

  it('ERROR devuelve error', () => {
    expect(describeCaptureJob(job({ status: 'ERROR', insertedCount: 0 }))).toEqual({
      level: 'error',
      text: 'El reproceso no pudo traer ninguna venta. Revisa el detalle de los problemas.',
    });
  });
});

describe('describeCaptureJobError', () => {
  describe('al iniciar', () => {
    it('409 con ProblemDetail devuelve advertencia con el detail', () => {
      expect(describeCaptureJobError(httpError(409, { detail: 'Ya hay una carga de ana' }))).toEqual({
        level: 'warning',
        text: 'Ya hay una carga de ana',
      });
    });

    it('409 sin detail usa el texto por defecto', () => {
      expect(describeCaptureJobError(httpError(409, null))).toEqual({
        level: 'warning',
        text: 'Ya hay otro reproceso en curso; espera a que termine.',
      });
    });

    it('403 devuelve el mensaje de permiso aunque traiga detail', () => {
      const msg = describeCaptureJobError(httpError(403, { detail: 'Forbidden' }));
      expect(msg.level).toBe('error');
      expect(msg.text).toContain('capture_sales');
    });

    it('status 0 devuelve el mensaje de conexión', () => {
      expect(describeCaptureJobError(httpError(0, null))).toEqual({
        level: 'error',
        text: 'No se pudo conectar con el servidor. Intenta de nuevo.',
      });
    });

    it.each([400, 404])('%i con ProblemDetail devuelve error con el detail', (status) => {
      expect(describeCaptureJobError(httpError(status, { detail: `Detalle del ${status}` }))).toEqual({
        level: 'error',
        text: `Detalle del ${status}`,
      });
    });

    it('un error HTTP sin detail usa el mensaje genérico de inicio', () => {
      expect(describeCaptureJobError(httpError(500, 'Internal Server Error'))).toEqual({
        level: 'error',
        text: 'No se pudo iniciar el reproceso. Intenta de nuevo.',
      });
    });

    it('un error que no es HTTP usa el mensaje genérico de inicio', () => {
      expect(describeCaptureJobError(new Error('boom')).text).toBe('No se pudo iniciar el reproceso. Intenta de nuevo.');
    });
  });

  describe('al seguir el avance', () => {
    it('404 avisa que se perdió el seguimiento, aunque traiga detail', () => {
      const msg = describeCaptureJobError(httpError(404, { detail: 'No existe' }), true);
      expect(msg.level).toBe('warning');
      expect(msg.text).toContain('Se perdió el seguimiento del reproceso');
    });

    it('status 0 devuelve el mensaje de conexión', () => {
      expect(describeCaptureJobError(httpError(0, null), true).text).toBe('No se pudo conectar con el servidor. Intenta de nuevo.');
    });

    it('un error sin detail usa el mensaje genérico de consulta', () => {
      expect(describeCaptureJobError(httpError(500, null), true)).toEqual({
        level: 'error',
        text: 'No se pudo consultar el avance del reproceso.',
      });
      expect(describeCaptureJobError(new Error('boom'), true).text).toBe('No se pudo consultar el avance del reproceso.');
    });
  });
});
