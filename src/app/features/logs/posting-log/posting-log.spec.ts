import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideNzDateFnsAdapter } from 'ng-zorro-antd/core/time';
import { es_ES, provideNzI18n } from 'ng-zorro-antd/i18n';
import { NzSelectComponent } from 'ng-zorro-antd/select';
import { environment } from '../../../../environments/environment';
import { ACTIVE_COUNTRY, provideCountry } from '../../../core/country/active-country';
import { ExcludedSale, PostingDaySummary, SaleBatch, SaleBatchDetail } from '../data/logs-api.service';
import { LogStoresService } from '../data/log-stores.service';
import { PostingLog } from './posting-log';

const API = environment.apiUrl;
const SUMMARY_URL = `${API}/netsuite/sales/summary`;
const EXCLUDED_URL = `${API}/netsuite/sales/excluded`;
const BATCHES_URL = `${API}/netsuite/sales/batches`;
const STORE_NAMES: Record<number, string> = { 7: 'Centro', 8: 'Polanco' };

function day(locationId: number | null, businessDate: string, overrides: Partial<PostingDaySummary> = {}): PostingDaySummary {
  return {
    locationId,
    locationName: null,
    businessDate,
    pending: 0,
    sent: 0,
    posted: 10,
    postedWithWarning: 0,
    failed: 0,
    excluded: 0,
    total: 10,
    ...overrides,
  };
}

const DAYS = [
  day(7, '2026-10-19'),
  day(7, '2026-10-20', { failed: 2, posted: 8 }),
  day(8, '2026-10-20', { pending: 3, posted: 7 }),
  day(null, '2026-10-20', { locationName: 'Bodega', postedWithWarning: 1, posted: 9 }),
];

function batch(batchId: string, overrides: Partial<SaleBatch> = {}): SaleBatch {
  return {
    batchId,
    locationId: 7,
    locationName: null,
    businessDate: '2026-10-20',
    sequenceNumber: 1,
    status: 'PARTIAL',
    documentCount: 10,
    totalAmount: 1000,
    attempts: 2,
    posted: { count: 8, amount: 800 },
    skipped: null,
    failed: { count: 2, amount: 200 },
    cashSales: ['CS-1'],
    error: { code: 'E1', type: null, message: 'Homologación de tributo', path: null },
    createdAt: '2026-10-21T02:00:00',
    finishedAt: '2026-10-21T02:05:00',
    ...overrides,
  };
}

const DETAIL: SaleBatchDetail = {
  batch: batch('B-1'),
  documentTotal: 2,
  documents: [
    {
      documentId: 1,
      prefix: 'FE',
      folio: '100',
      result: 'POSTED',
      cashSale: 'CS-1',
      code: null,
      type: null,
      message: null,
      netsuiteCode: null,
      currentStatus: 'POSTED',
    },
    {
      documentId: 2,
      prefix: 'FE',
      folio: '101',
      result: 'FAILED',
      cashSale: null,
      code: 'TAX',
      type: 'VALIDATION',
      message: 'Tributo sin homologar',
      netsuiteCode: null,
      currentStatus: 'FAILED',
    },
  ],
};

function excluded(documentId: number, overrides: Partial<ExcludedSale> = {}): ExcludedSale {
  return {
    documentId,
    locationId: 7,
    locationName: null,
    businessDate: '2026-10-20',
    prefix: 'NC',
    folio: String(documentId),
    docType: 3,
    total: 50,
    status: 'EXCLUDED',
    code: 'CREDIT_NOTE',
    message: 'Nota crédito: no se envía',
    referencePrefix: 'FE',
    referenceFolio: '90',
    originalCaptured: true,
    originalCashSale: 'CS-9',
    ...overrides,
  };
}

const EXCLUDED = [excluded(500), excluded(501, { locationId: 8, referenceFolio: null, code: null, message: 'Documento anulado' })];

describe('PostingLog', () => {
  let fixture: ComponentFixture<PostingLog>;
  let el: HTMLElement;
  let httpMock: HttpTestingController;

  beforeEach(async () => {
    // Solo `Date`: el rango por defecto sale de "hoy" (20/10/2026).
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 9, 20, 10, 0));
    TestBed.configureTestingModule({
      imports: [PostingLog],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideCountry(ACTIVE_COUNTRY),
        provideNzI18n(es_ES),
        provideNzDateFnsAdapter(),
        {
          provide: LogStoresService,
          useValue: {
            options: signal([
              { value: 7, label: 'Centro' },
              { value: 8, label: 'Polanco' },
            ]),
            nameOf: (id: number | null, fallback?: string | null) => (id !== null ? STORE_NAMES[id] : null) ?? fallback ?? `Tienda ${id}`,
          },
        },
      ],
    });
    httpMock = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(PostingLog);
    el = fixture.nativeElement as HTMLElement;
    await render();
  });

  afterEach(() => {
    httpMock.verify();
    fixture.destroy();
    vi.useRealTimers();
  });

  // Con una petición en vuelo la app no queda estable: se pinta y se deja correr el recurso.
  async function render(): Promise<void> {
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
  }

  const pending = (url: string) => httpMock.match((r) => r.url === url);
  const one = (url: string): TestRequest => {
    const reqs = pending(url);
    expect(reqs).toHaveLength(1);
    return reqs[0];
  };
  const params = (req: TestRequest) => Object.fromEntries(req.request.params.keys().map((key) => [key, req.request.params.get(key)]));

  async function flush(req: TestRequest, body: object): Promise<void> {
    req.flush(body);
    await fixture.whenStable();
  }

  const norm = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, ' ').trim();
  const region = (label: string) => el.querySelector<HTMLElement>(`[role="region"][aria-label="${label}"]`)!;
  // La barra ya no muestra el conteo: se cuentan las filas de la tabla visible.
  const count = () => {
    const n = region('Contabilización por día') ? dayRows().length : excludedRows().length;
    return `${n} ${n === 1 ? 'registro' : 'registros'}`;
  };
  const dayRows = () => Array.from(region('Contabilización por día').querySelectorAll<HTMLTableRowElement>('tbody > tr.ant-table-row'));
  const excludedRows = () => Array.from(region('Ventas excluidas').querySelectorAll<HTMLTableRowElement>('tbody tr.ant-table-row'));
  const expandedRow = () => region('Contabilización por día').querySelector<HTMLElement>('tr.ant-table-expanded-row:not([hidden])');
  const selects = () => fixture.debugElement.queryAll(By.directive(NzSelectComponent));
  const alert = () => el.querySelector<HTMLElement>('nz-alert');
  const drawer = () => document.querySelector<HTMLElement>('.ant-drawer-content');
  const buttonIn = (root: HTMLElement, label: string) =>
    Array.from(root.querySelectorAll<HTMLButtonElement>('button')).find((b) => norm(b.textContent) === label);

  async function search(term: string): Promise<void> {
    const input = el.querySelector<HTMLInputElement>('input[type="search"]')!;
    input.value = term;
    input.dispatchEvent(new Event('input'));
    await fixture.whenStable();
  }

  // Orden de los selects en la barra: 0 = vista, 1 = ubicación, 2 = estado (solo en "Por día").
  async function choose(index: 0 | 1 | 2, value: unknown): Promise<void> {
    selects()[index].triggerEventHandler('ngModelChange', value);
    await render();
  }

  async function pickRange(range: Date[] | null): Promise<void> {
    fixture.debugElement.query(By.css('nz-range-picker')).triggerEventHandler('ngModelChange', range);
    await render();
  }

  async function pickView(view: 'dia' | 'excluidas'): Promise<void> {
    await choose(0, view);
  }

  async function loadDays(): Promise<void> {
    await flush(one(SUMMARY_URL), DAYS);
  }

  describe('por día', () => {
    it('al abrir pide el resumen de los últimos 7 días, sin pedir las excluidas', async () => {
      const req = one(SUMMARY_URL);
      expect(params(req)).toEqual({ dateFrom: '2026-10-14', dateTo: '2026-10-20' });
      expect(pending(EXCLUDED_URL)).toHaveLength(0);

      await flush(req, DAYS);

      expect(count()).toBe('4 registros');
    });

    it('calcula el estado de cada día y nombra la tienda (o usa el nombre del back)', async () => {
      await loadDays();

      const texts = dayRows().map((row) => norm(row.textContent));
      expect(texts[0]).toContain('Centro');
      expect(texts[0]).toContain('Contabilizado');
      expect(texts[1]).toContain('Con fallas');
      expect(texts[2]).toContain('Polanco');
      expect(texts[2]).toContain('En proceso');
      expect(texts[3]).toContain('Bodega');
      expect(texts[3]).toContain('Con avisos');
      expect(texts[3]).toContain('1 con aviso');
    });

    it('al elegir tienda vuelve a pedir con locationId', async () => {
      await loadDays();

      await choose(1, 7);

      const req = one(SUMMARY_URL);
      expect(params(req)).toEqual({ dateFrom: '2026-10-14', dateTo: '2026-10-20', locationId: '7' });
      await flush(req, DAYS.slice(0, 2));
      expect(count()).toBe('2 registros');
    });

    it('el estado y la búsqueda filtran en el cliente, sin volver a pedir', async () => {
      await loadDays();

      await choose(2, 'fallas');
      expect(count()).toBe('1 registro');
      expect(norm(dayRows()[0].textContent)).toContain('Con fallas');

      await choose(2, 'all');
      await search('  POLANCO ');
      expect(count()).toBe('1 registro');

      await search('bodega');
      expect(count()).toBe('1 registro');

      await search('no-existe');
      expect(count()).toBe('0 registros');
      expect(el.textContent).toContain('No hay ventas en el rango con estos filtros.');
      expect(pending(SUMMARY_URL)).toHaveLength(0);
    });

    it('un rango de más de 31 días avisa y no pide nada', async () => {
      await loadDays();

      await pickRange([new Date(2026, 8, 1), new Date(2026, 9, 2)]);

      expect(pending(SUMMARY_URL)).toHaveLength(0);
      expect(norm(alert()?.textContent)).toContain('El rango acepta como máximo 31 días; elige uno más corto.');
    });

    it('un 403 muestra que falta send_netsuite_sales y "Reintentar" vuelve a pedir', async () => {
      one(SUMMARY_URL).flush({ detail: 'Forbidden' }, { status: 403, statusText: 'Forbidden' });
      await fixture.whenStable();

      expect(norm(alert()?.textContent)).toContain('Tu cuenta no tiene el permiso para consultar esta bitácora (send_netsuite_sales).');

      buttonIn(alert()!, 'Reintentar')!.click();
      await render();
      await loadDays();

      expect(alert()).toBeNull();
      expect(count()).toBe('4 registros');
    });

    it('expandir un día pide sus lotes y los pinta', async () => {
      await loadDays();
      expect(pending(BATCHES_URL)).toHaveLength(0);

      dayRows()[1].querySelector<HTMLButtonElement>('button.ant-table-row-expand-icon')!.click();
      await render();

      const req = one(BATCHES_URL);
      expect(params(req)).toEqual({ locationId: '7', businessDate: '2026-10-20', limit: '50' });
      await flush(req, [batch('B-1')]);

      const detail = norm(expandedRow()?.textContent);
      expect(detail).toContain('Envío 1');
      expect(detail).toContain('Parcial');
      expect(detail).toContain('Homologación de tributo');
    });

    it('si fallan los lotes del día muestra el error en la fila expandida', async () => {
      await loadDays();
      dayRows()[0].querySelector<HTMLButtonElement>('button.ant-table-row-expand-icon')!.click();
      await render();

      one(BATCHES_URL).flush(null, { status: 0, statusText: 'Unknown Error' });
      await fixture.whenStable();

      expect(norm(expandedRow()?.querySelector('[role="alert"]')?.textContent)).toBe(
        'No se pudo conectar con el servidor. Intenta de nuevo.',
      );
    });

    it('"Ver documentos" abre el lote y pide su detalle', async () => {
      await loadDays();
      dayRows()[1].querySelector<HTMLButtonElement>('button.ant-table-row-expand-icon')!.click();
      await render();
      await flush(one(BATCHES_URL), [batch('B-1')]);

      buttonIn(expandedRow()!, 'Ver documentos')!.click();
      await render();

      const req = httpMock.expectOne(`${BATCHES_URL}/B-1`);
      expect(req.request.method).toBe('GET');
      await flush(req, DETAIL);

      expect(norm(document.querySelector('.ant-drawer-title')?.textContent)).toBe('Envío 1 — Centro');
      const content = norm(drawer()?.textContent);
      expect(content).toContain('CS-1');
      expect(content).toContain('FE100');
      expect(content).toContain('FE101');
      expect(content).toContain('Fallido');
      expect(content).toContain('Tributo sin homologar');
      expect(content).toContain('TAX · VALIDATION');
    });
  });

  describe('excluidas', () => {
    it('no se piden hasta elegir la vista; al elegirla se piden con el rango y limit 1000', async () => {
      await loadDays();
      expect(pending(EXCLUDED_URL)).toHaveLength(0);

      await pickView('excluidas');

      const req = one(EXCLUDED_URL);
      expect(params(req)).toEqual({ dateFrom: '2026-10-14', dateTo: '2026-10-20', limit: '1000' });
      await flush(req, EXCLUDED);

      expect(count()).toBe('2 registros');
      const texts = excludedRows().map((row) => norm(row.textContent));
      expect(texts[0]).toContain('NC500');
      expect(texts[0]).toContain('FE90');
      expect(texts[0]).toContain('Cash Sale CS-9');
      expect(texts[1]).toContain('Polanco');
      expect(texts[1]).toContain('Documento anulado');
    });

    it('oculta el filtro de estado y la búsqueda alcanza documento y motivo', async () => {
      await loadDays();
      await pickView('excluidas');
      await flush(one(EXCLUDED_URL), EXCLUDED);

      expect(selects()).toHaveLength(2);

      await search('nc501');
      expect(count()).toBe('1 registro');

      await search('NOTA CRÉDITO');
      expect(count()).toBe('1 registro');
      expect(norm(excludedRows()[0].textContent)).toContain('NC500');
      expect(pending(EXCLUDED_URL)).toHaveLength(0);
    });

    it('un error de las excluidas se muestra solo en su vista', async () => {
      await loadDays();
      await pickView('excluidas');

      one(EXCLUDED_URL).flush({ detail: 'Rango inválido' }, { status: 400, statusText: 'Bad Request' });
      await fixture.whenStable();
      expect(norm(alert()?.textContent)).toContain('Rango inválido');

      await pickView('dia');
      expect(alert()).toBeNull();
      expect(count()).toBe('4 registros');
    });
  });
});
