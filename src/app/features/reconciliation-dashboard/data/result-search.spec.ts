import { HttpErrorResponse } from '@angular/common/http';
import { ApplicationRef, Injector, WritableSignal, runInInjectionContext, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Observable, Subject, of, throwError } from 'rxjs';
import type { Mock } from 'vitest';
import { BankMatchAllResults, BankMatchItem, BankReportApiService, ResultsFilter } from './bank-report-api.service';
import { ResultSearch, createResultSearch } from './result-search';

const item = (id: number): BankMatchItem => ({
  id,
  date: '2026-10-02',
  reference: `AUT-${id}`,
  description: 'VISA',
  pos: 100,
  bank: 100,
  difference: 0,
  status: 'MATCH',
  rule: null,
});

const found = (...ids: number[]): BankMatchAllResults => ({
  reconciliation: {
    id: 7,
    code: 'CON-0007',
    store: { id: 1, name: 'Tienda' },
    periodStart: '2026-10-01',
    periodEnd: '2026-10-15',
    status: { code: 'por_conciliar', description: 'Por conciliar' },
    files: [],
  },
  summary: {
    total: ids.length,
    matches: { count: ids.length, percent: 100 },
    differences: { count: 0, percent: 0 },
    unmatched: { count: 0, percent: 0 },
    toManage: { count: 0, percent: 0 },
  },
  items: ids.map(item),
});

describe('createResultSearch', () => {
  let allResults: Mock<(id: string, filter?: ResultsFilter) => Observable<BankMatchAllResults>>;
  let id: WritableSignal<string | null>;
  let search: ResultSearch;

  beforeEach(() => {
    allResults = vi.fn(() => of(found(2, 5)));
    id = signal<string | null>('CON-0007');
    TestBed.configureTestingModule({ providers: [{ provide: BankReportApiService, useValue: { allResults } }] });
    search = runInInjectionContext(TestBed.inject(Injector), () => createResultSearch(id));
  });

  // Corre el efecto del recurso y espera a que entregue (resuelve en una microtarea).
  async function flush(): Promise<void> {
    TestBed.tick();
    await TestBed.inject(ApplicationRef).whenStable();
  }

  it('sin término no pide nada: ids en null, sin carga ni error', async () => {
    await flush();

    expect(search.term()).toBe('');
    expect(search.ids()).toBeNull();
    expect(search.loading()).toBe(false);
    expect(search.failed()).toBe(false);
    expect(allResults).not.toHaveBeenCalled();
  });

  it('set recorta el término y pide todas las filas con esa búsqueda', async () => {
    search.set('  AUT-2  ');
    await flush();

    expect(search.term()).toBe('AUT-2');
    expect(allResults).toHaveBeenCalledExactlyOnceWith('CON-0007', { search: 'AUT-2' });
  });

  it('devuelve los ids encontrados como texto', async () => {
    search.set('AUT');
    await flush();

    expect(search.ids()).toEqual(new Set(['2', '5']));
    expect(search.loading()).toBe(false);
  });

  it('sin resultados devuelve un conjunto vacío (no null)', async () => {
    allResults.mockReturnValue(of(found()));
    search.set('NADA');
    await flush();

    expect(search.ids()).toEqual(new Set());
  });

  it('mientras llega la respuesta está cargando y ids sigue en null', async () => {
    const pending = new Subject<BankMatchAllResults>();
    allResults.mockReturnValue(pending);
    search.set('AUT');
    // Solo el efecto: whenStable esperaría a la respuesta pendiente.
    TestBed.tick();

    expect(search.loading()).toBe(true);
    expect(search.ids()).toBeNull();

    pending.next(found(5));
    pending.complete();
    await flush();

    expect(search.loading()).toBe(false);
    expect(search.ids()).toEqual(new Set(['5']));
  });

  it('si falla marca failed y no filtra', async () => {
    allResults.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 500 })));
    search.set('AUT');
    await flush();

    expect(search.failed()).toBe(true);
    expect(search.ids()).toBeNull();
  });

  it('volver a un término vacío (o solo espacios) quita el filtro sin pedir más', async () => {
    search.set('AUT');
    await flush();
    search.set('   ');
    await flush();

    expect(search.term()).toBe('');
    expect(search.ids()).toBeNull();
    expect(allResults).toHaveBeenCalledTimes(1);
  });

  it('sin id de conciliación no busca', async () => {
    id.set(null);
    search.set('AUT');
    await flush();

    expect(allResults).not.toHaveBeenCalled();
    expect(search.ids()).toBeNull();
  });

  it('al cambiar de conciliación repite la búsqueda con el nuevo id', async () => {
    search.set('AUT');
    await flush();
    id.set('CON-0008');
    await flush();

    expect(allResults).toHaveBeenLastCalledWith('CON-0008', { search: 'AUT' });
  });
});
