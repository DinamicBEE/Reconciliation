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
import { CatalogService } from '../../../core/services/catalog.service';
import { CaptureDaySummary } from '../data/logs-api.service';
import { LogStoresService } from '../data/log-stores.service';
import { CaptureLog } from './capture-log';

const URL = `${environment.apiUrl}/sales/captures/summary`;
const STORES = [
  { id: 7, nombre: 'Centro' },
  { id: 8, nombre: 'Polanco' },
];

function summary(ubicacionId: number, businessDate: string, overrides: Partial<CaptureDaySummary> = {}): CaptureDaySummary {
  return {
    ubicacionId,
    businessDate,
    runCount: 1,
    lastRunId: 10,
    lastStatus: 'OK',
    lastRunAt: `${businessDate}T23:00:00`,
    lastError: null,
    declaredCount: 20,
    capturedCount: 20,
    capturedAmount: 2000,
    difference: 0,
    sentCount: 20,
    sentAmount: 2000,
    accountedCount: 20,
    accountedAmount: 2000,
    netsuite: { pending: 0, inProcess: 0, posted: 20, postedWithWarning: 0, failed: 0, excluded: 0 },
    gaps: [],
    openIssues: 0,
    notReceivedFolios: 0,
    folioRanges: [],
    ...overrides,
  };
}

const DAYS = [
  summary(7, '2026-10-19'),
  summary(7, '2026-10-20', { lastStatus: 'ERROR', lastError: 'Facturiza no respondió a tiempo', difference: 3, openIssues: 2 }),
  summary(8, '2026-10-20', {
    lastStatus: 'INCOMPLETE',
    declaredCount: null,
    difference: null,
    gaps: ['FOLIO_GAP'],
    notReceivedFolios: 12,
    folioRanges: [
      { prefix: 'H23E', docType: 1, folioMin: 197100, folioMax: 197480, receivedCount: 374, missingCount: 12, missingRanges: '197190-197195,197301,197355,197400-197402,197450' },
      { prefix: 'NC', docType: 2, folioMin: 50, folioMax: 50, receivedCount: 1, missingCount: 0, missingRanges: null },
    ],
  }),
];

describe('CaptureLog', () => {
  let fixture: ComponentFixture<CaptureLog>;
  let el: HTMLElement;
  let httpMock: HttpTestingController;

  beforeEach(async () => {
    // Solo `Date`: el rango por defecto sale de "hoy" (20/10/2026).
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 9, 20, 10, 0));
    TestBed.configureTestingModule({
      imports: [CaptureLog],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideCountry(ACTIVE_COUNTRY),
        provideNzI18n(es_ES),
        provideNzDateFnsAdapter(),
        { provide: CatalogService, useValue: { ubicaciones: () => STORES } },
        {
          provide: LogStoresService,
          useValue: {
            options: signal(STORES.map((s) => ({ value: s.id, label: s.nombre }))),
            nameOf: (id: number | null) => STORES.find((s) => s.id === id)?.nombre ?? `Tienda ${id}`,
          },
        },
      ],
    });
    httpMock = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(CaptureLog);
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

  const pending = () => httpMock.match((r) => r.url === URL);
  const one = (): TestRequest => {
    const reqs = pending();
    expect(reqs).toHaveLength(1);
    return reqs[0];
  };
  const params = (req: TestRequest) =>
    Object.fromEntries(req.request.params.keys().map((key) => [key, req.request.params.get(key)]));

  async function respond(body: CaptureDaySummary[] = DAYS, req: TestRequest = one()): Promise<void> {
    req.flush(body);
    await fixture.whenStable();
  }

  const norm = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, ' ').trim();
  const count = () => norm(el.querySelector('[role="status"]')?.textContent);
  const rows = () => Array.from(el.querySelectorAll<HTMLTableRowElement>('tbody tr.ant-table-row'));
  const selects = () => fixture.debugElement.queryAll(By.directive(NzSelectComponent));
  const alert = () => el.querySelector<HTMLElement>('nz-alert');

  async function search(term: string): Promise<void> {
    const input = el.querySelector<HTMLInputElement>('input[type="search"]')!;
    input.value = term;
    input.dispatchEvent(new Event('input'));
    await fixture.whenStable();
  }

  // Orden de los selects en la barra: 0 = ubicación, 1 = estado.
  async function choose(index: 0 | 1, value: unknown): Promise<void> {
    selects()[index].triggerEventHandler('ngModelChange', value);
    await render();
  }

  async function pickRange(range: Date[] | null): Promise<void> {
    fixture.debugElement.query(By.css('nz-range-picker')).triggerEventHandler('ngModelChange', range);
    await render();
  }

  it('al abrir pide los últimos 7 días sin tienda', async () => {
    const req = one();
    expect(params(req)).toEqual({ dateFrom: '2026-10-14', dateTo: '2026-10-20' });

    await respond(DAYS, req);

    expect(count()).toBe('3 registros');
  });

  it('nombra la tienda y pinta capturados, diferencia y estado, sin la columna Declarados', async () => {
    await respond();

    const texts = rows().map((row) => norm(row.textContent));
    expect(texts[0]).toContain('Centro');
    expect(texts[0]).toContain('19/10/2026');
    expect(texts[1]).toContain('Con error');
    expect(texts[1]).toContain('Facturiza no respondió a tiempo');
    expect(texts[2]).toContain('Polanco');
    expect(texts[2]).toContain('Incompleta');
    expect(texts[2]).toContain('—');
    const headers = Array.from(el.querySelectorAll('thead th')).map((th) => norm(th.textContent));
    expect(headers).not.toContain('Declarados');
    expect(headers).not.toContain('Corridas');
  });

  it('al elegir tienda vuelve a pedir con ubicacionId', async () => {
    await respond();

    await choose(0, 8);

    const req = one();
    expect(params(req)).toEqual({ dateFrom: '2026-10-14', dateTo: '2026-10-20', ubicacionId: '8' });
    await respond([DAYS[2]], req);
    expect(count()).toBe('1 registro');
  });

  it('al cambiar el rango vuelve a pedir con los días elegidos', async () => {
    await respond();

    await pickRange([new Date(2026, 8, 1), new Date(2026, 8, 30)]);

    const req = one();
    expect(params(req)).toEqual({ dateFrom: '2026-09-01', dateTo: '2026-09-30' });
    await respond([], req);
    expect(el.textContent).toContain('No hay capturas en el rango con estos filtros.');
  });

  it('un rango de más de 31 días avisa y no pide nada', async () => {
    await respond();

    await pickRange([new Date(2026, 8, 1), new Date(2026, 9, 2)]);

    expect(pending()).toHaveLength(0);
    expect(norm(alert()?.textContent)).toContain('El rango acepta como máximo 31 días; elige uno más corto.');
  });

  it('sin rango pide elegirlo y no consulta', async () => {
    await respond();

    await pickRange(null);

    expect(pending()).toHaveLength(0);
    expect(norm(alert()?.textContent)).toContain('Elige el rango de días.');
  });

  it('el estado filtra en el cliente, sin volver a pedir', async () => {
    await respond();

    await choose(1, 'ERROR');

    expect(pending()).toHaveLength(0);
    expect(count()).toBe('1 registro');
    expect(norm(rows()[0].textContent)).toContain('Con error');
  });

  it('la búsqueda alcanza la tienda y el error sin distinguir mayúsculas', async () => {
    await respond();

    await search('  POLANCO ');
    expect(count()).toBe('1 registro');

    await search('facturiza');
    expect(count()).toBe('1 registro');
    expect(norm(rows()[0].textContent)).toContain('20/10/2026');

    expect(pending()).toHaveLength(0);
  });

  it('un 403 muestra que falta view_dashboard', async () => {
    one().flush({ detail: 'Forbidden' }, { status: 403, statusText: 'Forbidden' });
    await fixture.whenStable();

    expect(norm(alert()?.textContent)).toContain('Tu cuenta no tiene el permiso para consultar esta bitácora (view_dashboard).');
    expect(count()).toBe('0 registros');
  });

  it('separa lo recibido de lo faltante: "Folios" sin faltantes y "Folios faltantes" por serie', async () => {
    await respond();

    const cells = Array.from(rows()[2].querySelectorAll('td'));
    const folios = norm(cells.at(-2)!.textContent);
    const gaps = cells.at(-1)!;
    expect(folios).toContain('H23E · Factura');
    expect(folios).toContain('197100–197480 · 374 recibidos');
    expect(folios).toContain('NC · Nota crédito');
    expect(folios).toContain('50 · 1 recibido');
    expect(folios).not.toContain('Falta');

    expect(norm(gaps.querySelector('nz-tag')?.textContent)).toBe('12 faltantes');
    expect(norm(gaps.textContent)).toContain('H23E · Factura 197190-197195, 197301, 197355 y 2 más');
    expect(norm(gaps.querySelector('.visually-hidden')?.textContent)).toBe(': 197400-197402, 197450');
    expect(norm(gaps.textContent)).not.toContain('NC · Nota crédito');
    expect(el.textContent).not.toContain('Ver capturas');
  });

  it('"Ninguno" con 0 faltantes y "—" sin lectura completa del día, nunca "0"', async () => {
    await respond([summary(7, '2026-10-20'), summary(7, '2026-10-19', { notReceivedFolios: null })]);

    expect(norm(Array.from(rows()[0].querySelectorAll('td')).at(-1)!.textContent)).toBe('Ninguno');
    const cells = rows()[1].querySelectorAll('td');
    expect(norm(cells[cells.length - 1].textContent)).toBe('—');
    expect(norm(cells[cells.length - 2].textContent)).toBe('—');
    expect(rows()[1].querySelector('nz-tag.folio-gap__tag')).toBeNull();
  });
});
