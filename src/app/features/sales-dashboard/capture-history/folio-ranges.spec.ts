import { TestBed } from '@angular/core/testing';
import { FolioRange } from '../data/sales-api.service';
import { FolioRanges } from './folio-ranges';

function range(overrides: Partial<FolioRange> = {}): FolioRange {
  return {
    prefix: 'FE',
    docType: 1,
    folioMin: 197180,
    folioMax: 197200,
    receivedCount: 14,
    missingCount: 7,
    missingRanges: '197190-197196',
    ...overrides,
  };
}

describe('FolioRanges', () => {
  const norm = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, ' ').trim();

  async function render(ranges: FolioRange[]): Promise<HTMLElement> {
    const fixture = TestBed.createComponent(FolioRanges);
    fixture.componentRef.setInput('ranges', ranges);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  const rows = (el: HTMLElement) =>
    Array.from(el.querySelectorAll('tbody tr')).map((tr) => Array.from(tr.querySelectorAll('td')).map((td) => norm(td.textContent)));

  it('tiene una leyenda accesible y los encabezados de cada columna', async () => {
    const el = await render([]);
    expect(norm(el.querySelector('caption')?.textContent)).toBe('Rangos de folios recibidos');
    expect(Array.from(el.querySelectorAll('thead th')).map((th) => norm(th.textContent))).toEqual([
      'Prefijo',
      'Documento',
      'Desde',
      'Hasta',
      'Recibidos',
      'No recibidos',
      'Folios no recibidos',
    ]);
    expect(rows(el)).toEqual([]);
  });

  it('pinta una fila por serie con el tipo de documento y los folios no recibidos', async () => {
    const el = await render([range(), range({ prefix: 'NC', docType: 2, folioMin: 10, folioMax: 12, receivedCount: 3, missingCount: 0, missingRanges: null })]);

    expect(rows(el)).toEqual([
      ['FE', 'Factura', '197180', '197200', '14', '7', '197190-197196'],
      ['NC', 'Nota crédito', '10', '12', '3', '0', '—'],
    ]);
  });

  it('resalta los no recibidos solo cuando hay alguno', async () => {
    const el = await render([range(), range({ prefix: 'NC', missingCount: 0, missingRanges: null })]);
    const missingCells = Array.from(el.querySelectorAll('tbody tr')).map((tr) => tr.querySelectorAll('td')[5]);

    expect(missingCells[0].classList).toContain('folio-ranges__missing');
    expect(missingCells[1].classList).not.toContain('folio-ranges__missing');
  });

  it('una lectura parcial (missingCount null) muestra "—" sin resaltar', async () => {
    const el = await render([range({ missingCount: null, missingRanges: null })]);
    const cells = el.querySelectorAll('tbody td');

    expect(norm(cells[5].textContent)).toBe('—');
    expect(cells[5].classList).not.toContain('folio-ranges__missing');
    expect(norm(cells[6].textContent)).toBe('—');
  });
});
