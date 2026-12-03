import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Observable, Subject, of, throwError } from 'rxjs';
import type { Mock } from 'vitest';
import { ACTIVE_COUNTRY, provideCountry } from '../../../../../core/country/active-country';
import { MoneyPipe } from '../../../../../core/country/money.pipe';
import { BankMatchCandidates, BankMatchItem, BankReportApiService } from '../../../data/bank-report-api.service';
import { RelationCandidates } from './relation-candidates';

// Línea del POS sin pareja: sus candidatas son movimientos del banco.
const POS_ITEM: BankMatchItem = {
  id: 5,
  date: '2026-09-10',
  reference: 'RAP-0001',
  description: null,
  pos: 350,
  bank: null,
  difference: null,
  status: 'UNMATCHED',
  rule: null,
};

function bankItem(id: number, amount = 100 + id, description: string | null = 'VISA'): BankMatchItem {
  return {
    id,
    date: '2026-09-08',
    reference: `MOV-${id}`,
    description,
    pos: null,
    bank: amount,
    difference: null,
    status: 'UNMATCHED',
    rule: null,
  };
}

function pageOf(candidates: BankMatchItem[], total = candidates.length, page = 1, item = POS_ITEM): BankMatchCandidates {
  return { item, candidates, total, page, pageSize: 10 };
}

const norm = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, ' ').trim();

describe('RelationCandidates', () => {
  let fixture: ComponentFixture<RelationCandidates>;
  let el: HTMLElement;
  let api: {
    candidates: Mock<
      (id: string, itemId: string, search?: string, page?: number, pageSize?: number) => Observable<BankMatchCandidates>
    >;
  };
  let emitted: BankMatchItem[][];

  beforeEach(async () => {
    emitted = [];
    api = { candidates: vi.fn(() => of(pageOf([bankItem(1, 350), bankItem(2, 360)]))) };
    await TestBed.configureTestingModule({
      imports: [RelationCandidates],
      providers: [provideCountry(ACTIVE_COUNTRY), { provide: BankReportApiService, useValue: api }],
    }).compileComponents();
  });

  async function render(itemId = '5', disabled = false, stable = true): Promise<void> {
    fixture = TestBed.createComponent(RelationCandidates);
    el = fixture.nativeElement as HTMLElement;
    fixture.componentRef.setInput('reconciliationId', 'CON-0007');
    fixture.componentRef.setInput('itemId', itemId);
    fixture.componentRef.setInput('disabled', disabled);
    fixture.componentInstance.selectionChange.subscribe((items) => emitted.push(items));
    if (stable) {
      await settle();
      return;
    }
    // Con la petición pendiente la app no se estabiliza: solo se corren los ciclos.
    fixture.detectChanges();
    await Promise.resolve();
    fixture.detectChanges();
  }

  async function settle(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  const money = (value: number) => norm(TestBed.runInInjectionContext(() => new MoneyPipe().transform(value)));
  const bodyRows = () =>
    Array.from(el.querySelectorAll<HTMLTableRowElement>('nz-table tbody tr')).filter(
      (tr) => !tr.classList.contains('ant-table-placeholder') && !tr.classList.contains('ant-table-measure-row'),
    );
  const rowTexts = () => bodyRows().map((tr) => Array.from(tr.querySelectorAll('td')).map((td) => norm(td.textContent)));
  const checkbox = (index: number) => bodyRows()[index].querySelector<HTMLInputElement>('input[type="checkbox"]')!;
  const searchInput = () => el.querySelector<HTMLInputElement>('input[type="search"]')!;
  const title = () => norm(el.querySelector('.relation-candidates__title')?.textContent);
  const subtitle = () => norm(el.querySelector('.relation-candidates__subtitle')?.textContent);
  const alert = () => el.querySelector<HTMLElement>('[role="alert"]');
  const lastCall = () => api.candidates.mock.lastCall!;

  async function toggle(index: number): Promise<void> {
    checkbox(index).click();
    await settle();
  }

  async function searchFor(text: string, how: 'enter' | 'search' = 'enter'): Promise<void> {
    const input = searchInput();
    input.value = text;
    input.dispatchEvent(how === 'enter' ? new KeyboardEvent('keydown', { key: 'Enter' }) : new Event('search'));
    await settle();
  }

  describe('carga', () => {
    it('pide la página 1 de 10 de la línea, sin búsqueda', async () => {
      await render();

      expect(api.candidates).toHaveBeenCalledExactlyOnceWith('CON-0007', '5', '', 1, 10);
    });

    it('pinta fecha, referencia con su franquicia (o el lado) e importe de cada candidata', async () => {
      api.candidates.mockReturnValue(of(pageOf([bankItem(1, 350), bankItem(2, 99.9, null)])));
      await render();

      expect(rowTexts()).toEqual([
        ['', '08/09/2026', 'MOV-1VISA', money(350)],
        ['', '08/09/2026', 'MOV-2Banco', money(99.9)],
      ]);
    });

    it('para una línea del POS las candidatas son del banco; para una del banco, del POS', async () => {
      await render();
      expect(title()).toBe('Candidatas del banco');

      api.candidates.mockReturnValue(of(pageOf([], 0, 1, { ...bankItem(9), pos: null })));
      fixture.componentRef.setInput('itemId', '9');
      await settle();

      expect(title()).toBe('Candidatas del POS');
    });

    it('sin candidatas muestra el texto vacío de la tabla', async () => {
      api.candidates.mockReturnValue(of(pageOf([])));
      await render();

      expect(bodyRows()).toHaveLength(0);
      expect(norm(el.textContent)).toContain('No hay filas sin pareja del lado contrario.');
    });

    it('mientras carga la tabla muestra el indicador de carga', async () => {
      const pending = new Subject<BankMatchCandidates>();
      api.candidates.mockReturnValue(pending);
      await render('5', false, false);

      expect(el.querySelector('nz-table .ant-spin-spinning')).not.toBeNull();

      pending.next(pageOf([bankItem(1)]));
      pending.complete();
      await settle();

      expect(el.querySelector('nz-table .ant-spin-spinning')).toBeNull();
      expect(bodyRows()).toHaveLength(1);
    });
  });

  describe('búsqueda', () => {
    it('con Enter busca el texto y vuelve a la página 1', async () => {
      api.candidates.mockReturnValue(of(pageOf([bankItem(1)], 25)));
      await render();
      fixture.debugElement.query((d) => d.name === 'nz-table').triggerEventHandler('nzPageIndexChange', 3);
      await settle();
      expect(lastCall()).toEqual(['CON-0007', '5', '', 3, 10]);

      await searchFor('MOV-1');

      expect(lastCall()).toEqual(['CON-0007', '5', 'MOV-1', 1, 10]);
    });

    it('el evento "search" (la x del input) también busca', async () => {
      await render();

      await searchFor('', 'search');
      await searchFor('ABC', 'search');

      expect(lastCall()).toEqual(['CON-0007', '5', 'ABC', 1, 10]);
    });
  });

  describe('paginación en el servidor', () => {
    it('con más de 10 candidatas muestra la paginación y pide la página elegida', async () => {
      api.candidates.mockReturnValue(of(pageOf([bankItem(1)], 25)));
      await render();

      el.querySelector<HTMLElement>('nz-pagination li[title="2"]')!.click();
      await settle();

      expect(lastCall()).toEqual(['CON-0007', '5', '', 2, 10]);
    });
  });

  describe('selección', () => {
    beforeEach(() => render());

    it('elegir emite las filas elegidas y actualiza el contador', async () => {
      expect(subtitle()).toContain('Elige una o varias.');

      await toggle(0);
      expect(emitted.at(-1)!.map((i) => i.id)).toEqual([1]);
      expect(subtitle()).toContain('1 elegida.');

      await toggle(1);
      expect(emitted.at(-1)!.map((i) => i.id)).toEqual([1, 2]);
      expect(subtitle()).toContain('2 elegidas.');
    });

    it('desmarcar quita la fila de lo emitido', async () => {
      await toggle(0);
      await toggle(1);

      await toggle(0);

      expect(emitted.at(-1)!.map((i) => i.id)).toEqual([2]);
      expect(checkbox(0).checked).toBe(false);
      expect(checkbox(1).checked).toBe(true);
    });

    it('conserva lo elegido al cambiar de página', async () => {
      await toggle(0);
      api.candidates.mockReturnValue(of(pageOf([bankItem(11), bankItem(12)], 12, 2)));
      fixture.debugElement.query((d) => d.name === 'nz-table').triggerEventHandler('nzPageIndexChange', 2);
      await settle();

      await toggle(0);

      expect(emitted.at(-1)!.map((i) => i.id)).toEqual([1, 11]);

      api.candidates.mockReturnValue(of(pageOf([bankItem(1, 350), bankItem(2, 360)], 12, 1)));
      fixture.debugElement.query((d) => d.name === 'nz-table').triggerEventHandler('nzPageIndexChange', 1);
      await settle();

      expect(checkbox(0).checked).toBe(true);
      expect(checkbox(1).checked).toBe(false);
    });

    it('otra línea descarta la selección y la búsqueda', async () => {
      await toggle(0);
      await searchFor('MOV');

      fixture.componentRef.setInput('itemId', '6');
      await settle();

      expect(lastCall()).toEqual(['CON-0007', '6', '', 1, 10]);
      expect(subtitle()).toContain('Elige una o varias.');
      expect(checkbox(0).checked).toBe(false);
    });
  });

  it('deshabilitado no deja elegir', async () => {
    await render('5', true);

    expect(checkbox(0).disabled).toBe(true);
    (fixture.componentInstance as unknown as { toggle(item: BankMatchItem, checked: boolean): void }).toggle(bankItem(1), true);
    await settle();

    // Solo el `[]` del reinicio al cargar la línea: ninguna selección.
    expect(emitted.filter((items) => items.length > 0)).toEqual([]);
  });

  describe('error', () => {
    it('muestra el error del back con "Reintentar" en lugar de la tabla', async () => {
      api.candidates.mockReturnValue(
        throwError(() => new HttpErrorResponse({ status: 400, error: { detail: 'La fila ya tiene pareja.' } })),
      );
      await render();

      expect(norm(alert()?.textContent)).toContain('La fila ya tiene pareja.');
      expect(el.querySelector('nz-table')).toBeNull();
      const retry = Array.from(alert()!.querySelectorAll('button')).find((b) => norm(b.textContent) === 'Reintentar')!;
      expect(retry.firstElementChild?.tagName.toLowerCase()).toBe('svg');
    });

    it('"Reintentar" vuelve a pedir la misma página y pinta el resultado', async () => {
      api.candidates.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 0 })));
      await render();
      expect(norm(alert()?.textContent)).toContain('No se pudo conectar con el servidor.');

      api.candidates.mockReturnValue(of(pageOf([bankItem(1)])));
      alert()!.querySelector<HTMLButtonElement>('button')!.click();
      await settle();

      expect(api.candidates).toHaveBeenCalledTimes(2);
      expect(lastCall()).toEqual(['CON-0007', '5', '', 1, 10]);
      expect(alert()).toBeNull();
      expect(bodyRows()).toHaveLength(1);
    });
  });
});
