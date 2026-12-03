import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideCountry } from '../../../../core/country/active-country';
import { MoneyPipe } from '../../../../core/country/money.pipe';
import { NetsuiteRequest, NetsuiteRequestLine } from '../../data/bank-report-api.service';
import { NetsuiteRequestCard } from './netsuite-request';

function line(overrides: Partial<NetsuiteRequestLine> = {}): NetsuiteRequestLine {
  return {
    tenderCode: 'VISA',
    tender: 'Visa',
    bank: 'BANCOLOMBIA',
    payments: 12,
    transactions: 10,
    gross: 1000,
    net: 900,
    commission: 30,
    withholdingTax: 10,
    withholdingVat: 5,
    withholdingIca: 3,
    other: 2,
    residual: 50,
    residualAboveThreshold: false,
    ...overrides,
  };
}

// Sin zona horaria: la fecha se pinta igual en cualquier máquina.
function request(overrides: Partial<NetsuiteRequest> = {}): NetsuiteRequest {
  return { status: 'PENDING', requestedAt: '2026-10-16T10:05:00', residualThreshold: 5000, lines: [line()], ...overrides };
}

describe('NetsuiteRequestCard', () => {
  let fixture: ComponentFixture<NetsuiteRequestCard>;
  let el: HTMLElement;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [NetsuiteRequestCard], providers: [provideCountry()] });
    fixture = TestBed.createComponent(NetsuiteRequestCard);
    el = fixture.nativeElement as HTMLElement;
  });

  async function render(value: NetsuiteRequest): Promise<void> {
    fixture.componentRef.setInput('request', value);
    await fixture.whenStable();
  }

  const norm = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, ' ').trim();
  const money = (value: number) => norm(TestBed.runInInjectionContext(() => new MoneyPipe().transform(value)));
  const tag = () => el.querySelector<HTMLElement>('nz-tag')!;
  const subtitle = () => norm(el.querySelector('.netsuite-request__subtitle')?.textContent);
  const bodyRows = () => Array.from(el.querySelectorAll<HTMLTableRowElement>('tbody tr')).filter((tr) => tr.querySelector('td.text-right'));
  const cells = (tr: HTMLElement) => Array.from(tr.querySelectorAll('td')).map((td) => norm(td.textContent));

  it('va en una table-card con el título "Asiento en NetSuite"', async () => {
    await render(request());

    expect(el.querySelector('nz-card.table-card')).not.toBeNull();
    expect(norm(el.querySelector('.netsuite-request__title')?.textContent)).toBe('Asiento en NetSuite');
  });

  it.each([
    ['PENDING', 'Confirmada con asiento pendiente', 'processing'],
    ['PROCESSING', 'Asiento en proceso', 'processing'],
    ['SENT', 'Asiento registrado', 'success'],
    ['ERROR', 'Error de asiento', 'error'],
  ])('el estado %s se muestra como "%s" con el color %s', async (status, label, color) => {
    await render(request({ status }));

    expect(norm(tag().textContent)).toBe(label);
    expect(tag().classList.contains(`ant-tag-${color}`)).toBe(true);
  });

  it('un estado desconocido se muestra tal cual, sin color de estado', async () => {
    await render(request({ status: 'QUEUED' }));

    expect(norm(tag().textContent)).toBe('QUEUED');
    expect(tag().className).not.toMatch(/ant-tag-(processing|success|error)/);
  });

  it('el subtítulo trae la fecha de la solicitud y el umbral del residuo', async () => {
    await render(request());

    expect(subtitle()).toBe(`Solicitado el 16/10/2026 10:05. Umbral del residuo: ${money(5000)}.`);
  });

  it('sin fecha ni umbral el subtítulo queda vacío', async () => {
    await render(request({ requestedAt: null, residualThreshold: null }));

    expect(subtitle()).toBe('');
  });

  it('un umbral en 0 sí se muestra', async () => {
    await render(request({ requestedAt: null, residualThreshold: 0 }));

    expect(subtitle()).toBe(`Umbral del residuo: ${money(0)}.`);
  });

  it('la tabla tiene medio de pago, bruto, neto, comisión y retenciones, y residuo', async () => {
    await render(request());

    expect(Array.from(el.querySelectorAll('thead th')).map((th) => norm(th.textContent))).toEqual([
      'Medio de pago',
      'Bruto',
      'Neto',
      'Comisión y retenciones',
      'Residuo',
    ]);
  });

  it('cada línea muestra medio, banco, conteos e importes; comisión y retenciones se suman', async () => {
    await render(request());

    expect(bodyRows()).toHaveLength(1);
    // 30 + 10 + 5 + 3 + 2 = 50
    const row = bodyRows()[0];
    expect(norm(row.querySelector('.cell-title')?.textContent)).toBe('Visa');
    expect(norm(row.querySelector('.cell-subtitle')?.textContent)).toBe('BANCOLOMBIA · 12 pagos · 10 transacciones');
    expect(cells(row).slice(1)).toEqual([
      money(1000),
      money(900),
      money(50),
      money(50),
    ]);
  });

  it('sin nombre de medio usa el código; sin código ni banco pinta "—"', async () => {
    await render(request({ lines: [line({ tender: null }), line({ tender: null, tenderCode: null, bank: null })] }));

    const titles = bodyRows().map((tr) => norm(tr.querySelector('.cell-title')?.textContent));
    expect(titles).toEqual(['VISA', '—']);
    expect(norm(bodyRows()[1].querySelector('.cell-subtitle')?.textContent)).toBe('— · 12 pagos · 10 transacciones');
  });

  it('un residuo sobre el umbral se resalta con "Sobre el umbral"; el resto no', async () => {
    await render(request({ lines: [line({ residual: 9000, residualAboveThreshold: true }), line()] }));

    const [over, normal] = bodyRows().map((tr) => tr.querySelectorAll('td')[4]);
    expect(over.classList.contains('netsuite-request__over')).toBe(true);
    expect(norm(over.textContent)).toBe(`${money(9000)} Sobre el umbral`);
    expect(normal.classList.contains('netsuite-request__over')).toBe(false);
    expect(norm(normal.textContent)).toBe(money(50));
  });

  it('sin líneas muestra "Sin importes que asentar."', async () => {
    await render(request({ lines: [] }));

    expect(bodyRows()).toHaveLength(0);
    expect(norm(el.querySelector('nz-table')?.textContent)).toContain('Sin importes que asentar.');
  });
});
