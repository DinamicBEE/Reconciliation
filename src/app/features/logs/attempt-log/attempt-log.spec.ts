import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideNzDateFnsAdapter } from 'ng-zorro-antd/core/time';
import { es_ES, provideNzI18n } from 'ng-zorro-antd/i18n';
import { NzSelectComponent } from 'ng-zorro-antd/select';
import { environment } from '../../../../environments/environment';
import { SendRequest } from '../data/logs-api.service';
import { LogStoresService } from '../data/log-stores.service';
import { AttemptLog } from './attempt-log';

const URL = `${environment.apiUrl}/netsuite/sales/requests`;
const STORE_NAMES: Record<number, string> = { 7: 'Centro', 8: 'Polanco' };

function request(id: number, overrides: Partial<SendRequest> = {}): SendRequest {
  return {
    id,
    locationId: 7,
    locationName: null,
    businessDate: '2026-10-02',
    requestedBy: 'ana',
    status: 'DONE',
    reopenFailed: false,
    rounds: 1,
    attempts: 1,
    lastResult: 'OK',
    batchId: `B-${id}`,
    message: null,
    requestedAt: '2026-10-03T09:00:00',
    finishedAt: '2026-10-03T09:05:00',
    ...overrides,
  };
}

const REQUESTS = [
  request(1),
  request(2, { locationId: 8, status: 'ERROR', attempts: 3, requestedBy: 'luis', message: 'INSUFFICIENT_STOCK en FE-10' }),
  request(3, { locationId: null, locationName: 'Bodega', status: 'OPEN', reopenFailed: true, finishedAt: null }),
];

describe('AttemptLog', () => {
  let fixture: ComponentFixture<AttemptLog>;
  let el: HTMLElement;
  let httpMock: HttpTestingController;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [AttemptLog],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideNzI18n(es_ES),
        provideNzDateFnsAdapter(),
        {
          provide: LogStoresService,
          useValue: {
            options: signal([
              { value: 7, label: 'Centro' },
              { value: 8, label: 'Polanco' },
            ]),
            nameOf: (id: number | null, fallback?: string | null) =>
              (id !== null ? STORE_NAMES[id] : null) ?? fallback ?? `Tienda ${id}`,
          },
        },
      ],
    });
    httpMock = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(AttemptLog);
    el = fixture.nativeElement as HTMLElement;
    await render();
  });

  afterEach(() => {
    httpMock.verify();
    fixture.destroy();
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

  async function respond(body: SendRequest[] = REQUESTS, req: TestRequest = one()): Promise<void> {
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

  it('al abrir pide las solicitudes sin tienda ni día, con límite 200', async () => {
    const req = one();
    expect(params(req)).toEqual({ limit: '200' });

    await respond(REQUESTS, req);

    expect(count()).toBe('3 registros');
  });

  it('pinta tienda, usuario, estado y lote de cada solicitud', async () => {
    await respond();

    const texts = rows().map((row) => norm(row.textContent));
    expect(texts[0]).toContain('Centro');
    expect(texts[0]).toContain('ana');
    expect(texts[0]).toContain('Terminada');
    expect(texts[0]).toContain('Lote B-1');
    expect(texts[1]).toContain('Polanco');
    expect(texts[1]).toContain('Con error');
    expect(texts[2]).toContain('Bodega');
    expect(texts[2]).toContain('Reabre fallidas');
  });

  it('al elegir tienda y día vuelve a pedir con locationId y businessDate', async () => {
    await respond();

    await choose(0, 8);
    let req = one();
    expect(params(req)).toEqual({ locationId: '8', limit: '200' });
    await respond([REQUESTS[1]], req);

    fixture.debugElement.query(By.css('nz-date-picker')).triggerEventHandler('ngModelChange', new Date(2026, 9, 2));
    await render();
    req = one();
    expect(params(req)).toEqual({ locationId: '8', businessDate: '2026-10-02', limit: '200' });
    await respond([REQUESTS[1]], req);

    expect(count()).toBe('1 registro');
  });

  it('el estado filtra en el cliente, sin volver a pedir', async () => {
    await respond();

    await choose(1, 'ERROR');

    expect(pending()).toHaveLength(0);
    expect(count()).toBe('1 registro');
    expect(norm(rows()[0].textContent)).toContain('Polanco');
  });

  it('la búsqueda alcanza usuario, lote y mensaje sin distinguir mayúsculas', async () => {
    await respond();

    await search('  LUIS ');
    expect(count()).toBe('1 registro');

    await search('b-3');
    expect(count()).toBe('1 registro');
    expect(norm(rows()[0].textContent)).toContain('Bodega');

    await search('insufficient_stock');
    expect(count()).toBe('1 registro');

    await search('no-existe');
    expect(count()).toBe('0 registros');
    expect(el.textContent).toContain('No hay solicitudes de envío con estos filtros.');
    expect(pending()).toHaveLength(0);
  });

  it('un 403 muestra el permiso que falta y "Reintentar" vuelve a pedir', async () => {
    one().flush({ detail: 'Forbidden' }, { status: 403, statusText: 'Forbidden' });
    await fixture.whenStable();

    expect(norm(alert()?.textContent)).toContain('Tu cuenta no tiene el permiso para consultar esta bitácora (send_netsuite_sales).');

    Array.from(alert()!.querySelectorAll('button'))
      .find((b) => norm(b.textContent) === 'Reintentar')!
      .click();
    await render();
    await respond();

    expect(alert()).toBeNull();
    expect(count()).toBe('3 registros');
  });
});
