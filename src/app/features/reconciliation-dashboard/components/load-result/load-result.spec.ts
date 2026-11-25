import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideCountry } from '../../../../core/country/active-country';
import { BankReportImport } from '../../data/bank-report-api.service';
import { LoadResult } from './load-result';

function imported(overrides: Partial<BankReportImport> = {}): BankReportImport {
  return {
    fileId: 77,
    bank: 'BANCOLOMBIA',
    fileName: 'bancolombia_Reporte.xlsx',
    alreadyLoaded: false,
    transactionsRead: 1250,
    inserted: 1240,
    skipped: 8,
    transactionDateFrom: '2026-09-05',
    transactionDateTo: '2026-09-12',
    problems: [
      { row: 14, message: 'Fecha inválida' },
      { row: 30, message: 'Importe vacío' },
    ],
    ...overrides,
  };
}

describe('LoadResult', () => {
  let fixture: ComponentFixture<LoadResult>;
  let el: HTMLElement;

  async function render(result: BankReportImport, bankName: string | null = null): Promise<void> {
    fixture.componentRef.setInput('result', result);
    fixture.componentRef.setInput('bankName', bankName);
    await fixture.whenStable();
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [LoadResult], providers: [provideCountry()] });
    fixture = TestBed.createComponent(LoadResult);
    el = fixture.nativeElement as HTMLElement;
  });

  const norm = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, ' ').trim();
  const metrics = () =>
    Object.fromEntries(
      Array.from(el.querySelectorAll('.load-result__metric')).map((m) => [norm(m.querySelector('dt')?.textContent), norm(m.querySelector('dd')?.textContent)]),
    );
  const metric = (label: string) =>
    Array.from(el.querySelectorAll<HTMLElement>('.load-result__metric')).find((m) => norm(m.querySelector('dt')?.textContent) === label)!;
  const summary = () => el.querySelector<HTMLElement>('[role="status"]');

  it('muestra el título, el banco, el archivo y el periodo de los movimientos', async () => {
    await render(imported(), 'Bancolombia');

    expect(norm(el.querySelector('.load-result__title')?.textContent)).toBe('Resultado de la carga');
    expect(norm(el.querySelector('.load-result__subtitle')?.textContent)).toBe('Bancolombia · bancolombia_Reporte.xlsx · 05/09/2026 – 12/09/2026');
  });

  it('sin nombre de banco usa el código; sin rango omite el periodo', async () => {
    await render(imported({ transactionDateFrom: null, transactionDateTo: '2026-09-12' }));

    expect(norm(el.querySelector('.load-result__subtitle')?.textContent)).toBe('BANCOLOMBIA · bancolombia_Reporte.xlsx');
  });

  it('un rango de un solo día muestra una sola fecha', async () => {
    await render(imported({ transactionDateFrom: '2026-09-05', transactionDateTo: '2026-09-05' }));

    expect(norm(el.querySelector('.load-result__subtitle')?.textContent)).toContain('· 05/09/2026');
    expect(norm(el.querySelector('.load-result__subtitle')?.textContent)).not.toContain('–');
  });

  it('muestra leídos, incorporados, omitidos por duplicado y con error', async () => {
    await render(imported());

    expect(Object.keys(metrics())).toEqual(['Leídos', 'Incorporados', 'Omitidos por duplicado', 'Con error']);
    expect(metrics()['Omitidos por duplicado']).toBe('8');
    expect(metrics()['Con error']).toBe('2');
    // El separador de miles depende del locale del país; solo se comparan los dígitos.
    expect(metrics()['Leídos'].replace(/\D/g, '')).toBe('1250');
    expect(metrics()['Incorporados'].replace(/\D/g, '')).toBe('1240');
  });

  it('anuncia cuántos movimientos se incorporaron en un role="status"', async () => {
    await render(imported({ transactionsRead: 4, inserted: 3 }));

    expect(norm(summary()?.textContent)).toBe('Se incorporaron 3 de 4 movimientos leídos.');
  });

  it('si el reporte ya estaba cargado lo avisa en lugar del resumen', async () => {
    await render(imported({ alreadyLoaded: true, inserted: 0, skipped: 1250 }));

    expect(norm(summary()?.textContent)).toBe('Este reporte ya estaba cargado: se ligó a la conciliación sin guardarlo otra vez.');
  });

  it('las líneas rechazadas van en un <details> cerrado y "Con error" se resalta', async () => {
    await render(imported());

    const details = el.querySelector('details')!;
    expect(details.open).toBe(false);
    expect(norm(details.querySelector('summary')?.textContent)).toBe('Ver las 2 líneas rechazadas');
    expect(Array.from(details.querySelectorAll('li')).map((li) => norm(li.textContent))).toEqual([
      'Línea 14: Fecha inválida',
      'Línea 30: Importe vacío',
    ]);
    expect(metric('Con error').classList).toContain('load-result__metric--error');
  });

  it('con una sola línea rechazada usa el singular', async () => {
    await render(imported({ problems: [{ row: 3, message: 'Sin referencia' }] }));

    expect(norm(el.querySelector('summary')?.textContent)).toBe('Ver la línea rechazada');
  });

  it('sin errores no muestra el <details> ni resalta "Con error"', async () => {
    await render(imported({ problems: [] }));

    expect(el.querySelector('details')).toBeNull();
    expect(metrics()['Con error']).toBe('0');
    expect(metric('Con error').classList).not.toContain('load-result__metric--error');
  });
});
