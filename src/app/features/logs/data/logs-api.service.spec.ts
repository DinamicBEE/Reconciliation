import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '../../../../environments/environment';
import { SKIP_HTTP_ERROR_ALERT } from '../../../core/interceptors/http-error-alert.interceptor';
import { LOG_MAX_DAYS, LogsApiService, describeLogError } from './logs-api.service';

const API = environment.apiUrl;
const RANGE = { dateFrom: '2026-10-01', dateTo: '2026-10-07' };

describe('LogsApiService', () => {
  let service: LogsApiService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(LogsApiService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  const paramsOf = (url: string) => {
    const req = httpMock.expectOne((r) => r.url === url);
    const params = Object.fromEntries(req.request.params.keys().map((key) => [key, req.request.params.get(key)]));
    return { req, params };
  };

  it('acepta como máximo 31 días', () => {
    expect(LOG_MAX_DAYS).toBe(31);
  });

  describe('captureSummary', () => {
    it('hace GET /sales/captures/summary con el rango y la tienda como ubicacionId, sin alerta global', () => {
      let received: unknown;
      service.captureSummary({ ...RANGE, locationId: 7 }).subscribe((r) => (received = r));

      const { req, params } = paramsOf(`${API}/sales/captures/summary`);
      expect(req.request.method).toBe('GET');
      expect(params).toEqual({ dateFrom: '2026-10-01', dateTo: '2026-10-07', ubicacionId: '7' });
      expect(req.request.context.get(SKIP_HTTP_ERROR_ALERT)).toBe(true);
      req.flush([]);

      expect(received).toEqual([]);
    });

    it('sin tienda (null o undefined) no manda ubicacionId', () => {
      service.captureSummary({ ...RANGE, locationId: null }).subscribe();
      service.captureSummary(RANGE).subscribe();

      const reqs = httpMock.match((r) => r.url === `${API}/sales/captures/summary`);
      expect(reqs).toHaveLength(2);
      for (const req of reqs) {
        expect(req.request.params.has('ubicacionId')).toBe(false);
        req.flush([]);
      }
    });
  });

  describe('postingSummary', () => {
    it('hace GET /netsuite/sales/summary con el rango y locationId, sin alerta global', () => {
      service.postingSummary({ ...RANGE, locationId: 7 }).subscribe();

      const { req, params } = paramsOf(`${API}/netsuite/sales/summary`);
      expect(params).toEqual({ dateFrom: '2026-10-01', dateTo: '2026-10-07', locationId: '7' });
      expect(req.request.context.get(SKIP_HTTP_ERROR_ALERT)).toBe(true);
      req.flush([]);
    });

    it('sin tienda no manda locationId', () => {
      service.postingSummary({ ...RANGE, locationId: null }).subscribe();

      const { req, params } = paramsOf(`${API}/netsuite/sales/summary`);
      expect(params).toEqual(RANGE);
      req.flush([]);
    });
  });

  describe('batches', () => {
    it('hace GET /netsuite/sales/batches con la tienda, el día y limit 50', () => {
      service.batches(7, '2026-10-02').subscribe();

      const { req, params } = paramsOf(`${API}/netsuite/sales/batches`);
      expect(params).toEqual({ locationId: '7', businessDate: '2026-10-02', limit: '50' });
      expect(req.request.context.get(SKIP_HTTP_ERROR_ALERT)).toBe(true);
      req.flush([]);
    });

    it('sin tienda solo manda el día y el límite', () => {
      service.batches(null, '2026-10-02').subscribe();

      const { req, params } = paramsOf(`${API}/netsuite/sales/batches`);
      expect(params).toEqual({ businessDate: '2026-10-02', limit: '50' });
      req.flush([]);
    });
  });

  describe('batch', () => {
    it('hace GET /netsuite/sales/batches/{batchId} sin alerta global', () => {
      service.batch('B-1').subscribe();

      const req = httpMock.expectOne(`${API}/netsuite/sales/batches/B-1`);
      expect(req.request.method).toBe('GET');
      expect(req.request.context.get(SKIP_HTTP_ERROR_ALERT)).toBe(true);
      req.flush({ batch: null, documentTotal: 0, documents: [] });
    });

    it('codifica el id del lote en la URL', () => {
      service.batch('A B/1').subscribe();

      httpMock.expectOne(`${API}/netsuite/sales/batches/A%20B%2F1`).flush({});
    });
  });

  describe('excluded', () => {
    it('hace GET /netsuite/sales/excluded con el rango, la tienda y limit 1000', () => {
      service.excluded({ ...RANGE, locationId: 7 }).subscribe();

      const { req, params } = paramsOf(`${API}/netsuite/sales/excluded`);
      expect(params).toEqual({ dateFrom: '2026-10-01', dateTo: '2026-10-07', locationId: '7', limit: '1000' });
      expect(req.request.context.get(SKIP_HTTP_ERROR_ALERT)).toBe(true);
      req.flush([]);
    });
  });

  describe('requests', () => {
    it('hace GET /netsuite/sales/requests con la tienda, el día y limit 200', () => {
      service.requests(7, '2026-10-02').subscribe();

      const { req, params } = paramsOf(`${API}/netsuite/sales/requests`);
      expect(params).toEqual({ locationId: '7', businessDate: '2026-10-02', limit: '200' });
      expect(req.request.context.get(SKIP_HTTP_ERROR_ALERT)).toBe(true);
      req.flush([]);
    });

    it('omite la tienda y el día nulos o vacíos', () => {
      service.requests(null, null).subscribe();
      service.requests(null, '').subscribe();

      const reqs = httpMock.match((r) => r.url === `${API}/netsuite/sales/requests`);
      expect(reqs).toHaveLength(2);
      for (const req of reqs) {
        expect(req.request.params.keys()).toEqual(['limit']);
        req.flush([]);
      }
    });
  });
});

describe('describeLogError', () => {
  const error = (status: number, url: string | null = null, body: unknown = null) =>
    new HttpErrorResponse({ status, url: url ?? undefined, error: body });

  it('un 403 de /netsuite/ nombra send_netsuite_sales', () => {
    expect(describeLogError(error(403, '/netsuite/sales/summary?dateFrom=2026-10-01'))).toBe(
      'Tu cuenta no tiene el permiso para consultar esta bitácora (send_netsuite_sales).',
    );
  });

  it('un 403 de otra ruta (o sin URL) nombra view_dashboard', () => {
    const text = 'Tu cuenta no tiene el permiso para consultar esta bitácora (view_dashboard).';
    expect(describeLogError(error(403, '/sales/captures/summary'))).toBe(text);
    expect(describeLogError(error(403))).toBe(text);
  });

  it('un status 0 es un problema de conexión', () => {
    expect(describeLogError(error(0))).toBe('No se pudo conectar con el servidor. Intenta de nuevo.');
  });

  it('otro error HTTP usa el detail del ProblemDetail', () => {
    expect(describeLogError(error(400, null, { detail: 'El rango acepta como máximo 31 días' }))).toBe(
      'El rango acepta como máximo 31 días',
    );
  });

  it('sin detail (o vacío) o con un error que no es HTTP usa el texto por defecto', () => {
    const generic = 'No se pudo cargar la bitácora. Intenta de nuevo.';
    expect(describeLogError(error(500))).toBe(generic);
    expect(describeLogError(error(500, null, { detail: '' }))).toBe(generic);
    expect(describeLogError(error(500, null, { detail: 42 }))).toBe(generic);
    expect(describeLogError(new Error('boom'))).toBe(generic);
  });
});
