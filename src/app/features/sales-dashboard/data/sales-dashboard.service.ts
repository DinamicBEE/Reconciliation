import { Injectable, computed, inject, signal } from '@angular/core';
import { rxResource, takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { Observable, catchError, debounceTime, of, switchMap, tap } from 'rxjs';
import { toIsoDate } from '../../../shared/utils/iso-date.util';
import { CatalogService } from '../../../core/services/catalog.service';
import { OrganizationCatalogService } from '../../../core/services/organization-catalog.service';
import { SaleListItem, SalesApiService, SalesListParams } from './sales-api.service';

/** Id de `SalesCatalogService.tenderMedia` que recibe `GET /sales` como `tenderMedia`. */
export type TenderMediaFilter = number | 'all';
/** Id de ubicación del login (`CatalogService`) que recibe `GET /sales` como `store`. */
export type StoreFilter = number | 'all';
/** Id de `SalesCatalogService.reconciliationStatuses` que recibe `GET /sales` como `status`. */
export type StatusFilter = number | 'all';
/** Rango de fechas completo o `null`. */
export type DateRangeFilter = [Date, Date] | null;
/**
 * Filtro "Empresa" (id de subsidiaria del login).
 *
 * @remarks Se resuelve en el front: acota las tiendas y `GET /sales` solo recibe la tienda.
 * @see docs/codigo/ventas.md#resumen-de-venta
 */
export type SubsidiariaFilter = number | 'all';

/** Tamaños de página del paginador (máximo del backend: 100). */
export const SALES_PAGE_SIZE_OPTIONS = [10, 20, 50, 100];
const SEARCH_DEBOUNCE_MS = 300;

/**
 * Estado de "Resumen de venta" con paginación en el servidor sobre `GET /sales`.
 *
 * @remarks Provisto en `SalesDashboard.providers`: el estado vive lo que vive la pantalla.
 * @see docs/codigo/ventas.md#resumen-de-venta
 */
@Injectable()
export class SalesDashboardService {
  private readonly api = inject(SalesApiService);
  private readonly catalog = inject(CatalogService);
  private readonly organization = inject(OrganizationCatalogService);

  readonly selectedSale = signal<SaleListItem | null>(null);

  // `GET /sales/{id}` de la venta abierta; el resumen de la fila se ve mientras llega.
  private readonly detailResource = rxResource({
    params: () => this.selectedSale()?.id,
    stream: ({ params: id }) => this.api.detail(id),
  });
  /** Detalle de la venta abierta; `null` mientras llega, si falló o si es de otra venta. */
  readonly saleDetail = computed(() => {
    const detail = this.detailResource.hasValue() ? this.detailResource.value() : undefined;
    return detail && detail.id === this.selectedSale()?.id ? detail : null;
  });
  readonly saleDetailLoading = this.detailResource.isLoading;
  readonly saleDetailFailed = computed(() => !!this.detailResource.error());

  reloadSaleDetail(): void {
    this.detailResource.reload();
  }

  readonly dateRange = signal<DateRangeFilter>(null);
  // Ámbito del usuario (7.16 del DED): con una sola ubicación en la sesión arranca en ella y en su empresa.
  readonly storeFilter = signal<StoreFilter>(onlyId(this.catalog.ubicaciones()));
  readonly subsidiariaFilter = signal<SubsidiariaFilter>(
    this.storeFilter() === 'all' ? 'all' : onlyId(this.catalog.subsidiarias()),
  );

  /** Tiendas de la sesión en la empresa elegida; todas con "Todas las empresas" o sin la relación cargada. */
  readonly companyStores = computed(() => {
    const company = this.subsidiariaFilter();
    const stores = this.catalog.ubicaciones();
    const companyOf = new Map(this.organization.ubicaciones().map((u) => [u.id, u.subsidiariaId]));
    if (company === 'all' || companyOf.size === 0) return stores;
    return stores.filter((u) => companyOf.get(u.id) === company);
  });

  /**
   * Tienda que viaja a `GET /sales`: con una empresa elegida siempre es una de sus tiendas (la primera si no hay otra).
   *
   * @see docs/codigo/ventas.md#resumen-de-venta
   */
  readonly effectiveStore = computed<StoreFilter>(() => {
    const store = this.storeFilter();
    if (this.subsidiariaFilter() === 'all') return store;
    const stores = this.companyStores();
    if (store !== 'all' && stores.some((u) => u.id === store)) return store;
    return stores[0]?.id ?? 'all';
  });
  readonly statusFilter = signal<StatusFilter>('all');
  readonly tenderMediaFilter = signal<TenderMediaFilter>('all');
  readonly search = signal('');
  readonly page = signal(1);
  readonly pageSize = signal(SALES_PAGE_SIZE_OPTIONS[0]);

  readonly rows = signal<SaleListItem[]>([]);
  readonly total = signal(0);
  readonly loading = signal(false);
  readonly loadFailed = signal(false);

  /** Filtros sin paginación en el formato de `GET /sales`; también los usa la exportación. */
  readonly filters = computed<Omit<SalesListParams, 'page' | 'pageSize'>>(() => {
    const range = this.dateRange();
    const store = this.effectiveStore();
    const status = this.statusFilter();
    const tenderMedia = this.tenderMediaFilter();
    return {
      dateFrom: range ? toIsoDate(range[0]) : undefined,
      dateTo: range ? toIsoDate(range[1]) : undefined,
      store: store === 'all' ? undefined : store,
      status: status === 'all' ? undefined : status,
      tenderMedia: tenderMedia === 'all' ? undefined : tenderMedia,
      search: this.search().trim() || undefined,
    };
  });

  // Sube para repetir la consulta actual (p. ej. tras reprocesar).
  private readonly refreshTick = signal(0);

  // `tick` no viaja al backend: solo fuerza repetir la misma consulta.
  private readonly query = computed<{ params: SalesListParams; tick: number }>(() => ({
    params: { ...this.filters(), page: this.page(), pageSize: this.pageSize() },
    tick: this.refreshTick(),
  }));

  constructor() {
    // Relación tienda → empresa (`GET /catalogs/ubicaciones`) para el filtro "Empresa".
    this.organization.ensureLoaded();
    toObservable(this.query)
      .pipe(
        // Agrupa cambios seguidos (p. ej. filtro + regreso a la página 1) y deja
        // de consultar en cada tecla de la búsqueda.
        debounceTime(SEARCH_DEBOUNCE_MS),
        tap(() => {
          this.loading.set(true);
          this.loadFailed.set(false);
        }),
        switchMap((query) =>
          this.api.list(query.params).pipe(
            // El aviso del error lo da `httpErrorAlertInterceptor`.
            catchError(() => {
              this.loadFailed.set(true);
              return of(null);
            }),
          ),
        ),
        takeUntilDestroyed(),
      )
      .subscribe((res) => {
        this.loading.set(false);
        if (res) {
          this.rows.set(res.data);
          this.total.set(res.total);
        } else {
          this.rows.set([]);
          this.total.set(0);
        }
      });
  }

  /** Normaliza a `null` el `[undefined, undefined]` que emite la "x" del range-picker. */
  setDateRange(range: DateRangeFilter): void {
    this.dateRange.set(range && range[0] && range[1] ? range : null);
    this.page.set(1);
  }

  setSubsidiariaFilter(filter: SubsidiariaFilter): void {
    this.subsidiariaFilter.set(filter);
    this.page.set(1);
  }

  setStoreFilter(filter: StoreFilter): void {
    this.storeFilter.set(filter);
    this.page.set(1);
  }

  setStatusFilter(filter: StatusFilter): void {
    this.statusFilter.set(filter);
    this.page.set(1);
  }

  setTenderMediaFilter(filter: TenderMediaFilter): void {
    this.tenderMediaFilter.set(filter);
    this.page.set(1);
  }

  setSearch(value: string): void {
    this.search.set(value);
    this.page.set(1);
  }

  setPage(page: number): void {
    this.page.set(page);
  }

  setPageSize(size: number): void {
    this.pageSize.set(size);
    this.page.set(1);
  }

  /** Todas las filas de los filtros actuales, no solo la página. */
  exportRows(): Observable<SaleListItem[]> {
    return this.api.listAll(this.filters());
  }

  /** Vuelve a consultar la página actual con los filtros actuales. */
  reload(): void {
    this.refreshTick.update((n) => n + 1);
  }

  openSale(sale: SaleListItem): void {
    this.selectedSale.set(sale);
  }

  closeSale(): void {
    this.selectedSale.set(null);
  }
}

// Id de la única entrada del catálogo de la sesión; `'all'` si hay varias o ninguna.
function onlyId(entries: readonly { id: number }[]): number | 'all' {
  return entries.length === 1 ? entries[0].id : 'all';
}
