import { WritableSignal, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Observable, Subject, of, throwError } from 'rxjs';
import { CatalogService } from '../../../core/services/catalog.service';
import { OrganizationCatalogService, UbicacionCatalogEntry } from '../../../core/services/organization-catalog.service';
import { CatalogEntry } from '../../../shared/models/catalog-entry.model';
import {
  SaleDetail,
  SaleListItem,
  SalesApiService,
  SalesListPage,
  SalesListParams,
} from './sales-api.service';
import { SALES_PAGE_SIZE_OPTIONS, SalesDashboardService } from './sales-dashboard.service';

const DEBOUNCE_MS = 300;

function item(id: number): SaleListItem {
  return {
    id,
    folio: `A-${id}`,
    documentType: 'INVOICE',
    date: '2026-10-20',
    time: null,
    store: { id: 7, name: 'Centro' },
    customer: null,
    tenderMedia: null,
    reconciliationStatus: { id: 10, code: 'por_conciliar', description: 'Por conciliar' },
    subtotal: 1,
    taxes: 0,
    total: 1,
  };
}

function detail(id: number): SaleDetail {
  return {
    id,
    folio: `A-${id}`,
    documentType: 'INVOICE',
    date: '2026-10-20',
    time: '13:45:00',
    store: { id: 7, name: 'Centro' },
    reconciliationStatus: { id: 10, code: 'por_conciliar', description: 'Por conciliar' },
    reference: null,
    customer: null,
    fiscal: null,
    lines: [],
    payments: [],
    adjustments: null,
    taxes: [],
    breakdown: null,
  };
}

const PAGE: SalesListPage = { data: [item(1), item(2)], total: 42, page: 1, pageSize: 10 };

const NO_FILTERS = {
  dateFrom: undefined,
  dateTo: undefined,
  subsidiary: undefined,
  store: undefined,
  status: undefined,
  integrationStatus: undefined,
  tenderMedia: undefined,
  search: undefined,
};

// Doble de `OrganizationCatalogService` con el mismo contrato de la relación tienda → empresa.
function organizationDouble(
  relation: () => readonly UbicacionCatalogEntry[],
  ready: () => boolean,
  loading: () => boolean,
  ensureLoaded: unknown,
) {
  const companyOf = (id: number) => relation().find((u) => u.id === id)?.subsidiariaId ?? null;
  return {
    ubicaciones: relation,
    ubicacionesReady: ready,
    ubicacionesLoading: loading,
    ensureLoaded,
    companyOf,
    storesOfCompany: <T extends { id: number }>(companyId: number | null, stores: readonly T[]) =>
      companyId === null || !ready() ? [] : stores.filter((s) => companyOf(s.id) === companyId),
  };
}

describe('SalesDashboardService', () => {
  let service: SalesDashboardService;
  let api: {
    list: ReturnType<typeof vi.fn<(params: SalesListParams) => Observable<SalesListPage>>>;
    listAll: ReturnType<typeof vi.fn>;
    detail: ReturnType<typeof vi.fn<(id: number) => Observable<SaleDetail>>>;
  };
  // Ámbito de la sesión: por defecto sin ubicaciones (todas).
  let ubicaciones: WritableSignal<readonly CatalogEntry[]>;
  let subsidiarias: WritableSignal<readonly CatalogEntry[]>;
  // Relación tienda → empresa (`GET /catalogs/ubicaciones`); por defecto aún no llega.
  let relation: WritableSignal<readonly UbicacionCatalogEntry[]>;
  let relationReady: WritableSignal<boolean>;
  let relationLoading: WritableSignal<boolean>;
  let ensureOrganization: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    // `debounceTime` usa temporizadores: se controlan con los de Vitest.
    vi.useFakeTimers();
    api = {
      list: vi.fn(() => of(PAGE)),
      listAll: vi.fn(() => of([item(1)])),
      detail: vi.fn((id: number) => of(detail(id))),
    };
    ubicaciones = signal<readonly CatalogEntry[]>([]);
    subsidiarias = signal<readonly CatalogEntry[]>([]);
    relation = signal<readonly UbicacionCatalogEntry[]>([]);
    relationReady = signal(false);
    relationLoading = signal(false);
    ensureOrganization = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        SalesDashboardService,
        { provide: SalesApiService, useValue: api },
        { provide: CatalogService, useValue: { ubicaciones: ubicaciones.asReadonly(), subsidiarias: subsidiarias.asReadonly() } },
        {
          provide: OrganizationCatalogService,
          useValue: organizationDouble(relation, relationReady, relationLoading, ensureOrganization),
        },
      ],
    });
    service = TestBed.inject(SalesDashboardService);
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.useRealTimers();
  });

  // Propaga los signals a `toObservable` y deja correr el debounce.
  function flushQuery(): void {
    TestBed.tick();
    vi.advanceTimersByTime(DEBOUNCE_MS);
  }

  const lastParams = () => api.list.mock.calls.at(-1)![0];

  // Sesión con la tienda 7 de la empresa 1 (relación cargada); elige esa empresa y esa tienda.
  function chooseStore7(): void {
    ubicaciones.set([{ id: 7, nombre: 'Centro' }]);
    relation.set([{ id: 7, nombre: 'Centro', subsidiariaId: 1 }]);
    relationReady.set(true);
    service.setSubsidiariaFilter(1);
    service.setStoreFilter(7);
  }

  describe('filtro inicial por el ámbito de la sesión', () => {
    // Servicio nuevo con el ámbito que el test fijó antes de crearlo.
    const fresh = () => TestBed.runInInjectionContext(() => new SalesDashboardService());

    it('sin ubicaciones en la sesión arranca con todas', () => {
      expect(service.storeFilter()).toBe('all');
      expect(service.subsidiariaFilter()).toBe('all');
    });

    it('con una sola ubicación arranca filtrado por ella y, al llegar la relación, fija su empresa y la manda', () => {
      ubicaciones.set([{ id: 42, nombre: 'Chapinero' }]);
      const scoped = fresh();
      expect(scoped.storeFilter()).toBe(42);
      expect(scoped.subsidiariaFilter()).toBe('all');

      relation.set([{ id: 42, nombre: 'Chapinero', subsidiariaId: 5 }]);
      relationReady.set(true);
      TestBed.tick();

      expect(scoped.subsidiariaFilter()).toBe(5);
      expect(scoped.effectiveStore()).toBe(42);
      flushQuery();
      // Consultan los dos servicios: el del beforeEach (todas) y el nuevo (la ubicación).
      expect(api.list.mock.calls.map(([params]) => params.store)).toEqual(expect.arrayContaining([undefined, 42]));
    });

    it('con una sola ubicación y una sola empresa manda la tienda aunque la relación no haya llegado', () => {
      subsidiarias.set([{ id: 5, nombre: 'Coctel del Mar' }]);
      ubicaciones.set([{ id: 42, nombre: 'Chapinero' }]);
      relationLoading.set(true);
      const scoped = fresh();

      expect(scoped.companyStores()).toEqual([]);
      expect(scoped.effectiveStore()).toBe(42);
      expect(scoped.filters().store).toBe(42);
    });

    it('si la relación no conoce la ubicación única, la empresa sigue en todas', () => {
      ubicaciones.set([{ id: 42, nombre: 'Chapinero' }]);
      const scoped = fresh();

      relation.set([{ id: 7, nombre: 'Centro', subsidiariaId: 5 }]);
      relationReady.set(true);
      TestBed.tick();

      expect(scoped.subsidiariaFilter()).toBe('all');
    });

    it('con varias ubicaciones arranca con todas', () => {
      ubicaciones.set([
        { id: 42, nombre: 'Chapinero' },
        { id: 43, nombre: 'Usaquén' },
      ]);

      expect(fresh().storeFilter()).toBe('all');
    });

    it('con una sola ubicación y una sola empresa arranca también en esa empresa', () => {
      subsidiarias.set([{ id: 5, nombre: 'Coctel del Mar' }]);
      ubicaciones.set([{ id: 42, nombre: 'Chapinero' }]);

      expect(fresh().subsidiariaFilter()).toBe(5);
    });

    it('con una sola ubicación pero varias empresas, la empresa arranca en todas', () => {
      subsidiarias.set([
        { id: 5, nombre: 'Coctel del Mar' },
        { id: 6, nombre: 'Hipermar' },
      ]);
      ubicaciones.set([{ id: 42, nombre: 'Chapinero' }]);

      expect(fresh().subsidiariaFilter()).toBe('all');
    });

    it('con varias ubicaciones la empresa arranca en todas aunque haya una sola', () => {
      subsidiarias.set([{ id: 5, nombre: 'Coctel del Mar' }]);
      ubicaciones.set([
        { id: 42, nombre: 'Chapinero' },
        { id: 43, nombre: 'Usaquén' },
      ]);

      expect(fresh().subsidiariaFilter()).toBe('all');
    });
  });

  describe('consulta inicial', () => {
    it('pide la página 1 con el tamaño por defecto y sin filtros', () => {
      flushQuery();
      expect(api.list).toHaveBeenCalledTimes(1);
      expect(lastParams()).toEqual({ ...NO_FILTERS, page: 1, pageSize: SALES_PAGE_SIZE_OPTIONS[0] });
    });

    it('no consulta antes de que pase el debounce', () => {
      TestBed.tick();
      vi.advanceTimersByTime(DEBOUNCE_MS - 1);
      expect(api.list).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1);
      expect(api.list).toHaveBeenCalledTimes(1);
    });

    it('publica filas y total de la respuesta', () => {
      flushQuery();
      expect(service.rows()).toEqual(PAGE.data);
      expect(service.total()).toBe(42);
      expect(service.loading()).toBe(false);
      expect(service.loadFailed()).toBe(false);
    });

    it('está cargando mientras la respuesta no llega', () => {
      const response = new Subject<SalesListPage>();
      api.list.mockReturnValue(response);
      flushQuery();
      expect(service.loading()).toBe(true);

      response.next(PAGE);
      expect(service.loading()).toBe(false);
      expect(service.rows()).toEqual(PAGE.data);
    });

    it('si falla marca loadFailed y vacía la tabla', () => {
      flushQuery();
      api.list.mockReturnValue(throwError(() => new Error('500')));
      service.reload();
      flushQuery();

      expect(service.loadFailed()).toBe(true);
      expect(service.loading()).toBe(false);
      expect(service.rows()).toEqual([]);
      expect(service.total()).toBe(0);
    });

    it('una consulta correcta posterior limpia loadFailed', () => {
      api.list.mockReturnValueOnce(throwError(() => new Error('500')));
      flushQuery();
      expect(service.loadFailed()).toBe(true);

      service.reload();
      flushQuery();
      expect(service.loadFailed()).toBe(false);
      expect(service.rows()).toEqual(PAGE.data);
    });
  });

  describe('filtros', () => {
    beforeEach(() => flushQuery());

    it('traduce tienda, estado y medio de pago a sus ids y vuelve a la página 1', () => {
      chooseStore7();
      service.setPage(3);
      service.setStoreFilter(7);
      service.setStatusFilter(10);
      service.setTenderMediaFilter(2);
      flushQuery();

      expect(api.list).toHaveBeenCalledTimes(2);
      expect(lastParams()).toEqual({ ...NO_FILTERS, subsidiary: 1, store: 7, status: 10, tenderMedia: 2, page: 1, pageSize: 10 });
    });

    it('el estado de NetSuite viaja como integrationStatus y vuelve a la página 1', () => {
      service.setPage(3);
      service.setIntegrationFilter('FAILED');
      flushQuery();

      expect(service.integrationFilter()).toBe('FAILED');
      expect(lastParams()).toEqual({ ...NO_FILTERS, integrationStatus: 'FAILED', page: 1, pageSize: 10 });

      service.setIntegrationFilter('all');
      expect(service.filters().integrationStatus).toBeUndefined();
    });

    it('"all" no viaja al backend', () => {
      chooseStore7();
      // Con empresa no hay "Todas" en tienda: se vuelve a "Todas las empresas".
      service.setSubsidiariaFilter('all');
      service.setStatusFilter('all');
      service.setTenderMediaFilter('all');
      service.setIntegrationFilter('all');
      expect(service.filters()).toEqual(NO_FILTERS);
    });

    it('el rango de fechas viaja como yyyy-MM-dd en hora local', () => {
      service.setDateRange([new Date(2026, 9, 1, 23, 30), new Date(2026, 9, 20)]);
      flushQuery();
      expect(lastParams()).toMatchObject({ dateFrom: '2026-10-01', dateTo: '2026-10-20', page: 1 });
    });

    it('un rango con huecos (botón "x" del picker) se normaliza a sin rango', () => {
      service.setDateRange([new Date(2026, 9, 1), new Date(2026, 9, 2)]);
      service.setDateRange([undefined, undefined] as unknown as [Date, Date]);
      expect(service.dateRange()).toBeNull();
      expect(service.filters().dateFrom).toBeUndefined();
      expect(service.filters().dateTo).toBeUndefined();
    });

    it('la búsqueda se recorta y vacía no se envía', () => {
      service.setSearch('  Ana  ');
      expect(service.filters().search).toBe('Ana');
      service.setSearch('   ');
      expect(service.filters().search).toBeUndefined();
    });

    it('teclear rápido dispara una sola consulta con el último texto', () => {
      for (const text of ['A', 'An', 'Ana']) {
        service.setSearch(text);
        TestBed.tick();
        vi.advanceTimersByTime(100);
      }
      expect(api.list).toHaveBeenCalledTimes(1);

      vi.advanceTimersByTime(DEBOUNCE_MS);
      expect(api.list).toHaveBeenCalledTimes(2);
      expect(lastParams()).toMatchObject({ search: 'Ana', page: 1 });
    });

    it('una empresa sin tiendas en la sesión vuelve a la página 1 y no consulta al backend', () => {
      relationReady.set(true);
      service.setPage(2);
      flushQuery();
      const calls = api.list.mock.calls.length;
      service.setSubsidiariaFilter(5);
      flushQuery();

      expect(service.subsidiariaFilter()).toBe(5);
      expect(service.page()).toBe(1);
      // Sin tiendas de esa empresa no hay qué pedir: la tabla queda vacía.
      expect(api.list.mock.calls.length).toBe(calls);
      expect(service.rows()).toEqual([]);
      expect(service.total()).toBe(0);
    });

    it('con empresa elegida y la relación en camino consulta por la empresa (subsidiary), sin tienda', () => {
      service.setSubsidiariaFilter(5);
      relationReady.set(false);
      service.setPage(3);
      flushQuery();

      expect(service.scopePending()).toBe(false);
      expect(lastParams()).toEqual({ ...NO_FILTERS, subsidiary: 5, page: 3, pageSize: 10 });
    });

    it('con "Todas las empresas", una tienda fija y la relación en camino no consulta (no sabe su empresa)', () => {
      const calls = api.list.mock.calls.length;
      service.setStoreFilter(42);
      flushQuery();

      expect(service.scopePending()).toBe(true);
      expect(api.list.mock.calls.length).toBe(calls);
    });
  });

  describe('filtro Empresa (resuelto en el front)', () => {
    const STORES: CatalogEntry[] = [
      { id: 7, nombre: 'Centro' },
      { id: 8, nombre: 'Polanco' },
      { id: 9, nombre: 'Satélite' },
    ];
    const RELATION: UbicacionCatalogEntry[] = [
      { id: 7, nombre: 'Centro', subsidiariaId: 1 },
      { id: 8, nombre: 'Polanco', subsidiariaId: 2 },
      { id: 9, nombre: 'Satélite', subsidiariaId: 1 },
    ];

    beforeEach(() => {
      ubicaciones.set(STORES);
      relation.set(RELATION);
      relationReady.set(true);
      flushQuery();
    });

    const ids = (list: readonly CatalogEntry[]) => list.map((u) => u.id);

    it('pide la relación tienda → empresa al crearse', () => {
      expect(ensureOrganization).toHaveBeenCalledTimes(1);
    });

    it('con "Todas las empresas" no ofrece tiendas y no manda tienda', () => {
      expect(service.companyStores()).toEqual([]);
      expect(service.effectiveStore()).toBe('all');
      expect(service.filters().store).toBeUndefined();
    });

    it('con "Todas las empresas" una tienda fija no viaja hasta conocer su empresa', () => {
      service.setStoreFilter(8);
      expect(service.effectiveStore()).toBe('all');

      // Con la relación ya cargada, el effect fija la empresa de esa tienda.
      TestBed.tick();
      expect(service.subsidiariaFilter()).toBe(2);
      expect(service.effectiveStore()).toBe(8);
    });

    it('con una empresa solo ofrece sus tiendas, en el orden de la sesión', () => {
      service.setSubsidiariaFilter(1);

      expect(ids(service.companyStores())).toEqual([7, 9]);
    });

    it('con una empresa y "todas las tiendas" viaja solo la empresa (todas sus tiendas)', () => {
      service.setSubsidiariaFilter(1);
      flushQuery();

      expect(service.effectiveStore()).toBe('all');
      expect(lastParams()).toEqual({ ...NO_FILTERS, subsidiary: 1, page: 1, pageSize: 10 });
    });

    it('si la tienda elegida pertenece a la empresa, se respeta', () => {
      service.setSubsidiariaFilter(1);
      service.setStoreFilter(9);
      flushQuery();

      expect(service.effectiveStore()).toBe(9);
      expect(lastParams()).toMatchObject({ subsidiary: 1, store: 9 });
    });

    it('si la tienda elegida es de otra empresa, viajan todas las de la empresa elegida', () => {
      service.setSubsidiariaFilter(1);
      service.setStoreFilter(8);
      flushQuery();

      expect(service.storeFilter()).toBe(8);
      expect(service.effectiveStore()).toBe('all');
      expect(lastParams()).toMatchObject({ subsidiary: 1, store: undefined });
    });

    it('una empresa sin tiendas en la sesión no manda tienda', () => {
      service.setSubsidiariaFilter(3);

      expect(service.companyStores()).toEqual([]);
      expect(service.effectiveStore()).toBe('all');
      expect(service.filters().store).toBeUndefined();
    });

    it('mientras la relación carga no ofrece tiendas de ninguna empresa y lo marca como cargando', () => {
      relation.set([]);
      relationReady.set(false);
      relationLoading.set(true);
      service.setSubsidiariaFilter(2);

      expect(service.companyStores()).toEqual([]);
      expect(service.storesLoading()).toBe(true);

      relation.set(RELATION);
      relationReady.set(true);
      relationLoading.set(false);

      expect(ids(service.companyStores())).toEqual([8]);
      expect(service.effectiveStore()).toBe('all');
      expect(service.filters().subsidiary).toBe(2);
      expect(service.storesLoading()).toBe(false);
    });

    it('mientras la relación carga se respeta la tienda elegida', () => {
      relation.set([]);
      relationReady.set(false);
      service.setSubsidiariaFilter(2);
      service.setStoreFilter(8);

      expect(service.effectiveStore()).toBe(8);
      expect(service.filters()).toMatchObject({ subsidiary: 2, store: 8 });
    });

    it('cambiar de empresa vuelve la tienda a "Todas" y viajan todas las de la nueva', () => {
      service.setSubsidiariaFilter(1);
      service.setStoreFilter(9);

      service.setSubsidiariaFilter(2);

      expect(service.storeFilter()).toBe('all');
      expect(service.effectiveStore()).toBe('all');
      expect(service.filters()).toMatchObject({ subsidiary: 2, store: undefined });
    });

    it('al volver a "Todas las empresas" la tienda vuelve a "Todas" y no viaja', () => {
      service.setSubsidiariaFilter(1);
      service.setStoreFilter(9);
      service.setSubsidiariaFilter('all');

      expect(service.storeFilter()).toBe('all');
      expect(service.effectiveStore()).toBe('all');
      expect(service.filters().store).toBeUndefined();
      expect(service.filters().subsidiary).toBeUndefined();
    });
  });

  describe('paginación', () => {
    beforeEach(() => flushQuery());

    it('cambiar de página conserva filtros y tamaño', () => {
      chooseStore7();
      service.setPage(4);
      flushQuery();
      expect(lastParams()).toMatchObject({ store: 7, page: 4, pageSize: 10 });
    });

    it('cambiar el tamaño de página vuelve a la página 1', () => {
      service.setPage(4);
      service.setPageSize(50);
      flushQuery();
      expect(lastParams()).toMatchObject({ page: 1, pageSize: 50 });
    });
  });

  describe('cancelación y recarga', () => {
    it('una consulta nueva cancela la anterior y descarta su respuesta tardía', () => {
      const first = new Subject<SalesListPage>();
      const second = new Subject<SalesListPage>();
      api.list.mockReturnValueOnce(first).mockReturnValueOnce(second);

      flushQuery();
      service.setPage(2);
      flushQuery();
      expect(first.observed).toBe(false);

      first.next({ ...PAGE, data: [item(99)] });
      expect(service.rows()).toEqual([]);

      second.next({ ...PAGE, page: 2 });
      expect(service.rows()).toEqual(PAGE.data);
    });

    it('reload repite la misma consulta', () => {
      flushQuery();
      chooseStore7();
      flushQuery();
      const before = lastParams();

      service.reload();
      flushQuery();
      expect(api.list).toHaveBeenCalledTimes(3);
      expect(lastParams()).toEqual(before);
    });
  });

  describe('exportación', () => {
    it('pide todas las filas con los filtros actuales, sin paginación', () => {
      chooseStore7();
      service.setSearch(' x ');
      let rows: SaleListItem[] | undefined;
      service.exportRows().subscribe((r) => (rows = r));

      expect(api.listAll).toHaveBeenCalledWith({ ...NO_FILTERS, subsidiary: 1, store: 7, search: 'x' });
      expect(rows).toEqual([item(1)]);
    });
  });

  describe('detalle', () => {
    it('openSale y closeSale controlan la venta seleccionada', () => {
      expect(service.selectedSale()).toBeNull();
      service.openSale(item(5));
      expect(service.selectedSale()).toEqual(item(5));
      service.closeSale();
      expect(service.selectedSale()).toBeNull();
    });
  });

  describe('detalle de la venta (GET /sales/{id})', () => {
    // Publica la respuesta del resource (microtarea) y deja correr el planificador.
    async function settle(): Promise<void> {
      TestBed.tick();
      await vi.advanceTimersByTimeAsync(0);
      TestBed.tick();
    }

    it('sin venta abierta no pide el detalle y no hay carga ni error', async () => {
      await settle();

      expect(api.detail).not.toHaveBeenCalled();
      expect(service.saleDetail()).toBeNull();
      expect(service.saleDetailLoading()).toBe(false);
      expect(service.saleDetailFailed()).toBe(false);
    });

    it('al abrir una venta pide su detalle por id y lo publica', async () => {
      service.openSale(item(5));
      await settle();

      expect(api.detail).toHaveBeenCalledExactlyOnceWith(5);
      expect(service.saleDetail()).toEqual(detail(5));
      expect(service.saleDetailLoading()).toBe(false);
      expect(service.saleDetailFailed()).toBe(false);
    });

    it('mientras llega está cargando y el detalle es null', async () => {
      const response = new Subject<SaleDetail>();
      api.detail.mockReturnValue(response);
      service.openSale(item(5));
      await settle();

      expect(service.saleDetailLoading()).toBe(true);
      expect(service.saleDetail()).toBeNull();

      response.next(detail(5));
      response.complete();
      await settle();

      expect(service.saleDetailLoading()).toBe(false);
      expect(service.saleDetail()?.id).toBe(5);
    });

    it('si falla marca saleDetailFailed y el detalle queda en null', async () => {
      api.detail.mockReturnValue(throwError(() => new Error('500')));
      service.openSale(item(5));
      await settle();

      expect(service.saleDetailFailed()).toBe(true);
      expect(service.saleDetail()).toBeNull();
      expect(service.saleDetailLoading()).toBe(false);
    });

    it('reloadSaleDetail vuelve a pedir el detalle y limpia el error si responde', async () => {
      api.detail.mockReturnValueOnce(throwError(() => new Error('500')));
      service.openSale(item(5));
      await settle();
      expect(service.saleDetailFailed()).toBe(true);

      service.reloadSaleDetail();
      await settle();

      expect(api.detail).toHaveBeenCalledTimes(2);
      expect(api.detail).toHaveBeenLastCalledWith(5);
      expect(service.saleDetailFailed()).toBe(false);
      expect(service.saleDetail()).toEqual(detail(5));
    });

    it('si la respuesta es de otra venta (id distinto) no la muestra', async () => {
      api.detail.mockReturnValue(of(detail(99)));
      service.openSale(item(5));
      await settle();

      expect(service.saleDetail()).toBeNull();
    });

    it('al abrir otra venta pide su detalle y no muestra el de la anterior mientras llega', async () => {
      service.openSale(item(5));
      await settle();
      expect(service.saleDetail()?.id).toBe(5);

      const response = new Subject<SaleDetail>();
      api.detail.mockReturnValue(response);
      service.openSale(item(6));
      await settle();

      expect(api.detail).toHaveBeenLastCalledWith(6);
      expect(service.saleDetail()).toBeNull();

      response.next(detail(6));
      await settle();

      expect(service.saleDetail()?.id).toBe(6);
    });

    it('una respuesta tardía de la venta anterior no pisa a la abierta', async () => {
      const first = new Subject<SaleDetail>();
      const second = new Subject<SaleDetail>();
      api.detail.mockReturnValueOnce(first).mockReturnValueOnce(second);
      service.openSale(item(5));
      await settle();
      service.openSale(item(6));
      await settle();

      second.next(detail(6));
      await settle();
      first.next(detail(5));
      await settle();

      expect(service.saleDetail()?.id).toBe(6);
    });

    it('al cerrar la venta el detalle vuelve a null sin pedir nada más', async () => {
      service.openSale(item(5));
      await settle();

      service.closeSale();
      await settle();

      expect(service.saleDetail()).toBeNull();
      expect(api.detail).toHaveBeenCalledTimes(1);
    });
  });
});
