import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NzMessageService } from 'ng-zorro-antd/message';
import { Observable, of, throwError } from 'rxjs';
import { AuthService } from '../../../core/auth/auth.service';
import { CAPTURE_JOB_POLL_MS, CaptureJobService } from './capture-job.service';
import { CaptureJob, CaptureRequest, SalesApiService } from './sales-api.service';

const STORAGE_KEY = 'sales.captureJob';
const REQUEST: CaptureRequest = { ubicacionIds: [7, 8], dateFrom: '2026-10-19', dateTo: '2026-10-20' };
const SCOPE = '19/10/2026 – 20/10/2026 · Coctel del Mar SA · 2 ubicaciones';

function job(overrides: Partial<CaptureJob> = {}): CaptureJob {
  return {
    jobId: 'job-1',
    status: 'RUNNING',
    dateFrom: '2026-10-19',
    dateTo: '2026-10-20',
    locationsRequested: 2,
    daysRequested: 2,
    capturesTotal: 4,
    capturesDone: 0,
    declaredCount: 0,
    capturedCount: 0,
    insertedCount: 0,
    skippedCount: 0,
    failedCount: 0,
    capturedAmount: 0,
    requestedBy: 'ana',
    startedAt: '2026-10-21T10:00:00',
    finishedAt: null,
    problems: [],
    ...overrides,
  };
}

const DONE = job({ status: 'OK', capturesDone: 4, capturedCount: 5, insertedCount: 3, skippedCount: 2, finishedAt: '2026-10-21T10:01:00' });

// `sessionStorage` en memoria: aísla las pruebas del almacenamiento de jsdom/Node.
function memoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (key: string) => data.get(key) ?? null,
    key: (index: number) => Array.from(data.keys())[index] ?? null,
    removeItem: (key: string) => void data.delete(key),
    setItem: (key: string, value: string) => void data.set(key, String(value)),
  };
}

describe('CaptureJobService', () => {
  let storage: Storage;
  let authenticated: ReturnType<typeof signal<boolean>>;
  let api: {
    startCaptureJob: ReturnType<typeof vi.fn<(request: CaptureRequest) => Observable<CaptureJob>>>;
    captureJob: ReturnType<typeof vi.fn<(jobId: string) => Observable<CaptureJob>>>;
  };
  let message: { create: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    vi.useFakeTimers();
    storage = memoryStorage();
    vi.stubGlobal('sessionStorage', storage);
    authenticated = signal(true);
    api = {
      startCaptureJob: vi.fn(() => of(job())),
      captureJob: vi.fn(() => of(job())),
    };
    message = { create: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        { provide: SalesApiService, useValue: api },
        { provide: NzMessageService, useValue: message },
        { provide: AuthService, useValue: { isAuthenticated: authenticated } },
      ],
    });
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  function create(): CaptureJobService {
    const service = TestBed.inject(CaptureJobService);
    TestBed.tick();
    return service;
  }

  const stored = () => storage.getItem(STORAGE_KEY);

  describe('estado inicial', () => {
    it('sin carga guardada no hay tarjeta ni sondeo', () => {
      const service = create();
      vi.advanceTimersByTime(CAPTURE_JOB_POLL_MS * 3);

      expect(service.job()).toBeNull();
      expect(service.running()).toBe(false);
      expect(service.scope()).toBe('');
      expect(service.newSalesTick()).toBe(0);
      expect(api.captureJob).not.toHaveBeenCalled();
    });

    it('retoma la carga guardada en sessionStorage y consulta su avance sin esperar', () => {
      storage.setItem(STORAGE_KEY, JSON.stringify({ jobId: 'job-9', scope: SCOPE }));
      api.captureJob.mockReturnValue(of(job({ jobId: 'job-9', capturesDone: 1 })));

      const service = create();
      vi.advanceTimersByTime(0);

      expect(api.captureJob).toHaveBeenCalledExactlyOnceWith('job-9');
      expect(service.scope()).toBe(SCOPE);
      expect(service.job()?.capturesDone).toBe(1);
      expect(service.running()).toBe(true);
    });

    it('una carga guardada sin scope se retoma con scope vacío', () => {
      storage.setItem(STORAGE_KEY, JSON.stringify({ jobId: 'job-9' }));
      const service = create();
      vi.advanceTimersByTime(0);

      expect(api.captureJob).toHaveBeenCalledWith('job-9');
      expect(service.scope()).toBe('');
    });

    it.each([['no es json'], [JSON.stringify({ scope: 'x' })], [JSON.stringify(null)]])(
      'ignora un valor guardado inválido (%s)',
      (raw) => {
        storage.setItem(STORAGE_KEY, raw);
        const service = create();
        vi.advanceTimersByTime(CAPTURE_JOB_POLL_MS);

        expect(service.job()).toBeNull();
        expect(api.captureJob).not.toHaveBeenCalled();
      },
    );

    it('sin sessionStorage disponible arranca sin carga', () => {
      vi.stubGlobal('sessionStorage', {
        getItem: () => {
          throw new Error('SecurityError');
        },
      });
      const service = create();
      expect(service.job()).toBeNull();
    });
  });

  describe('start', () => {
    it('inicia la carga, guarda el jobId y el scope y espera 2 s para consultar el avance', () => {
      const service = create();
      let started: CaptureJob | undefined;

      service.start(REQUEST, SCOPE).subscribe((j) => (started = j));

      expect(api.startCaptureJob).toHaveBeenCalledExactlyOnceWith(REQUEST);
      expect(started).toEqual(job());
      expect(service.job()).toEqual(job());
      expect(service.scope()).toBe(SCOPE);
      expect(service.running()).toBe(true);
      expect(JSON.parse(stored()!)).toEqual({ jobId: 'job-1', scope: SCOPE });

      vi.advanceTimersByTime(CAPTURE_JOB_POLL_MS - 1);
      expect(api.captureJob).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1);
      expect(api.captureJob).toHaveBeenCalledExactlyOnceWith('job-1');
    });

    it('sondea cada 2 s mientras corre y se detiene al terminar', () => {
      api.captureJob
        .mockReturnValueOnce(of(job({ capturesDone: 1 })))
        .mockReturnValueOnce(of(job({ capturesDone: 3 })))
        .mockReturnValueOnce(of(DONE));
      const service = create();
      service.start(REQUEST, SCOPE).subscribe();

      vi.advanceTimersByTime(CAPTURE_JOB_POLL_MS);
      expect(service.job()?.capturesDone).toBe(1);
      vi.advanceTimersByTime(CAPTURE_JOB_POLL_MS);
      expect(service.job()?.capturesDone).toBe(3);
      vi.advanceTimersByTime(CAPTURE_JOB_POLL_MS);
      expect(service.job()).toEqual(DONE);
      expect(service.running()).toBe(false);

      vi.advanceTimersByTime(CAPTURE_JOB_POLL_MS * 5);
      expect(api.captureJob).toHaveBeenCalledTimes(3);
    });

    it('al terminar con documentos nuevos sube newSalesTick, avisa el éxito y borra lo guardado', () => {
      api.captureJob.mockReturnValue(of(DONE));
      const service = create();
      service.start(REQUEST, SCOPE).subscribe();
      vi.advanceTimersByTime(CAPTURE_JOB_POLL_MS);

      expect(service.newSalesTick()).toBe(1);
      expect(message.create).toHaveBeenCalledExactlyOnceWith(
        'success',
        'El reproceso terminó correctamente. 5 documentos recibidos: 3 nuevos, 2 ya existían.',
        { nzDuration: 4500 },
      );
      expect(stored()).toBeNull();
    });

    it('sin documentos nuevos no sube newSalesTick', () => {
      api.captureJob.mockReturnValue(of({ ...DONE, insertedCount: 0, skippedCount: 5 }));
      const service = create();
      service.start(REQUEST, SCOPE).subscribe();
      vi.advanceTimersByTime(CAPTURE_JOB_POLL_MS);

      expect(service.newSalesTick()).toBe(0);
      expect(message.create).toHaveBeenCalledWith('success', expect.any(String), { nzDuration: 4500 });
    });

    it('un resultado incompleto avisa con advertencia y más duración', () => {
      const problems = [{ ubicacionId: 7, businessDate: '2026-10-19', status: 'INCOMPLETE' as const, errorMessage: 'Faltan 2' }];
      api.captureJob.mockReturnValue(of({ ...DONE, status: 'INCOMPLETE', problems }));
      const service = create();
      service.start(REQUEST, SCOPE).subscribe();
      vi.advanceTimersByTime(CAPTURE_JOB_POLL_MS);

      expect(message.create).toHaveBeenCalledWith('warning', expect.stringContaining('1 captura con problemas'), { nzDuration: 8000 });
      expect(service.newSalesTick()).toBe(1);
    });

    it('si la carga ya viene terminada no sondea y avisa al instante', () => {
      api.startCaptureJob.mockReturnValue(of(DONE));
      const service = create();
      service.start(REQUEST, SCOPE).subscribe();
      vi.advanceTimersByTime(CAPTURE_JOB_POLL_MS * 3);

      expect(api.captureJob).not.toHaveBeenCalled();
      expect(service.job()).toEqual(DONE);
      expect(service.newSalesTick()).toBe(1);
      expect(message.create).toHaveBeenCalledTimes(1);
      expect(stored()).toBeNull();
    });

    it('si el arranque falla propaga el error sin tarjeta, sin guardar y sin avisar', () => {
      api.startCaptureJob.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 409 })));
      const service = create();
      let error: HttpErrorResponse | undefined;

      service.start(REQUEST, SCOPE).subscribe({ error: (e) => (error = e) });

      expect(error?.status).toBe(409);
      expect(service.job()).toBeNull();
      expect(stored()).toBeNull();
      expect(message.create).not.toHaveBeenCalled();
    });

    it('una carga nueva reemplaza el sondeo de la anterior', () => {
      const service = create();
      service.start(REQUEST, SCOPE).subscribe();
      api.startCaptureJob.mockReturnValue(of(job({ jobId: 'job-2' })));
      service.start(REQUEST, 'otro').subscribe();

      vi.advanceTimersByTime(CAPTURE_JOB_POLL_MS);
      expect(api.captureJob).toHaveBeenCalledExactlyOnceWith('job-2');
    });

    it('funciona aunque sessionStorage lance al escribir', () => {
      vi.stubGlobal('sessionStorage', {
        getItem: () => null,
        setItem: () => {
          throw new Error('QuotaExceeded');
        },
        removeItem: () => {
          throw new Error('SecurityError');
        },
      });
      api.captureJob.mockReturnValue(of(DONE));
      const service = create();

      service.start(REQUEST, SCOPE).subscribe();
      vi.advanceTimersByTime(CAPTURE_JOB_POLL_MS);

      expect(service.job()).toEqual(DONE);
      expect(service.newSalesTick()).toBe(1);
    });
  });

  describe('fallas al seguir el avance', () => {
    it('un 404 deja de sondear, marca el seguimiento perdido, avisa y borra lo guardado', () => {
      api.captureJob.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 404 })));
      const service = create();
      service.start(REQUEST, SCOPE).subscribe();
      vi.advanceTimersByTime(CAPTURE_JOB_POLL_MS);

      expect(service.followError()).toContain('Se perdió el seguimiento del reproceso');
      expect(service.running()).toBe(false);
      expect(service.job()?.status).toBe('RUNNING');
      expect(stored()).toBeNull();
      expect(message.create).toHaveBeenCalledExactlyOnceWith('warning', service.followError(), { nzDuration: 8000 });

      vi.advanceTimersByTime(CAPTURE_JOB_POLL_MS * 3);
      expect(api.captureJob).toHaveBeenCalledTimes(1);
    });

    it('un error de conexión se avisa como error', () => {
      api.captureJob.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 0 })));
      const service = create();
      service.start(REQUEST, SCOPE).subscribe();
      vi.advanceTimersByTime(CAPTURE_JOB_POLL_MS);

      expect(message.create).toHaveBeenCalledWith('error', 'No se pudo conectar con el servidor. Intenta de nuevo.', {
        nzDuration: 8000,
      });
    });

    it('una carga nueva limpia el seguimiento perdido', () => {
      api.captureJob.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 404 })));
      const service = create();
      service.start(REQUEST, SCOPE).subscribe();
      vi.advanceTimersByTime(CAPTURE_JOB_POLL_MS);
      expect(service.followError()).not.toBeNull();

      service.start(REQUEST, SCOPE).subscribe();
      expect(service.followError()).toBeNull();
      expect(service.running()).toBe(true);
    });
  });

  describe('dismiss', () => {
    it('mientras corre no hace nada', () => {
      const service = create();
      service.start(REQUEST, SCOPE).subscribe();

      service.dismiss();

      expect(service.job()).not.toBeNull();
      expect(stored()).not.toBeNull();
      vi.advanceTimersByTime(CAPTURE_JOB_POLL_MS);
      expect(api.captureJob).toHaveBeenCalledTimes(1);
    });

    it('tras terminar oculta la tarjeta', () => {
      api.captureJob.mockReturnValue(of(DONE));
      const service = create();
      service.start(REQUEST, SCOPE).subscribe();
      vi.advanceTimersByTime(CAPTURE_JOB_POLL_MS);

      service.dismiss();

      expect(service.job()).toBeNull();
      expect(service.scope()).toBe('');
      expect(service.followError()).toBeNull();
    });

    it('con el seguimiento perdido también oculta la tarjeta', () => {
      api.captureJob.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 404 })));
      const service = create();
      service.start(REQUEST, SCOPE).subscribe();
      vi.advanceTimersByTime(CAPTURE_JOB_POLL_MS);

      service.dismiss();

      expect(service.job()).toBeNull();
      expect(service.followError()).toBeNull();
    });
  });

  describe('cierre de sesión', () => {
    it('deja de sondear y limpia la carga y lo guardado', () => {
      const service = create();
      service.start(REQUEST, SCOPE).subscribe();

      authenticated.set(false);
      TestBed.tick();

      expect(service.job()).toBeNull();
      expect(service.scope()).toBe('');
      expect(stored()).toBeNull();
      vi.advanceTimersByTime(CAPTURE_JOB_POLL_MS * 3);
      expect(api.captureJob).not.toHaveBeenCalled();
    });
  });
});
