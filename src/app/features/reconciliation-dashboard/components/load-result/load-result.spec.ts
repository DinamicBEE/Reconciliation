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

  async function render(result: BankReportImport): Promise<void> {
    fixture.componentRef.setInput('result', result);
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
  // La card que contiene la métrica (para revisar su color e icono).
  const card = (label: string) => metric(label).closest<HTMLElement>('nz-card')!;

  it('muestra incorporados, omitidos por duplicado, con error y leídos, en ese orden', async () => {
    await render(imported());

    expect(Object.keys(metrics())).toEqual(['Incorporados', 'Omitidos por duplicado', 'Con error', 'Leídos']);
    expect(metrics()['Omitidos por duplicado']).toBe('8');
    expect(metrics()['Con error']).toBe('2');
    // El separador de miles depende del locale del país; solo se comparan los dígitos.
    expect(metrics()['Leídos'].replace(/\D/g, '')).toBe('1250');
    expect(metrics()['Incorporados'].replace(/\D/g, '')).toBe('1240');
  });

  it('no repite encabezado ni resumen: solo las cuatro tarjetas', async () => {
    await render(imported());

    expect(el.querySelectorAll('nz-card').length).toBe(4);
    expect(el.querySelector('.load-result__title, .load-result__subtitle, [role="status"]')).toBeNull();
  });

  it('cada tarjeta lleva el color de su resultado', async () => {
    await render(imported());

    expect(card('Incorporados').classList).toContain('status-card-success');
    expect(card('Omitidos por duplicado').classList).toContain('status-card-warning');
    expect(card('Con error').classList).toContain('status-card-error');
    expect(card('Leídos').classList).toContain('status-card-neutral');
  });

  it('el icono va a la izquierda de la etiqueta y el valor, oculto para lectores de pantalla', async () => {
    await render(imported());

    for (const label of ['Incorporados', 'Omitidos por duplicado', 'Con error', 'Leídos']) {
      const body = card(label).querySelector('.status-card__body')!;
      const [icon, text] = Array.from(body.children);
      expect(icon.classList).toContain('status-card__icon');
      expect(icon.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
      expect(text).toBe(metric(label));
    }
  });

  it('cada tarjeta es su propio <dl> con la etiqueta arriba del valor', async () => {
    await render(imported());

    for (const label of ['Incorporados', 'Omitidos por duplicado', 'Con error', 'Leídos']) {
      const list = metric(label);
      expect(list.tagName).toBe('DL');
      expect(Array.from(list.children).map((c) => c.tagName)).toEqual(['DT', 'DD']);
    }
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
