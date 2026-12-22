import { formatNumber } from '@angular/common';
import { WritableSignal, computed, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NgModel } from '@angular/forms';
import { By } from '@angular/platform-browser';
import { provideNzDateFnsAdapter } from 'ng-zorro-antd/core/time';
import { es_ES, provideNzI18n } from 'ng-zorro-antd/i18n';
import { NzMessageService } from 'ng-zorro-antd/message';
import { NzOptionComponent, NzSelectComponent } from 'ng-zorro-antd/select';
import { NzTooltipDirective } from 'ng-zorro-antd/tooltip';
import { Subject, of, throwError } from 'rxjs';
import { AccessControlService } from '../../core/auth/access-control.service';
import { ACTIVE_COUNTRY, provideCountry } from '../../core/country/active-country';
import { COUNTRY_PROFILES } from '../../core/country/country-profiles';
import { CountryProfile } from '../../core/country/country.model';
import { MoneyPipe } from '../../core/country/money.pipe';
import { CatalogService } from '../../core/services/catalog.service';
import { OrganizationCatalogService } from '../../core/services/organization-catalog.service';
import { PermissionKey } from '../../shared/models/access.model';
import { CaptureJobService } from './data/capture-job.service';
import { CaptureJob, SaleDetail, SaleIntegration, SaleListItem, SalesApiService } from './data/sales-api.service';
import { SalesCatalogService } from './data/sales-catalog.service';
import { DateRangeFilter, SalesDashboardService } from './data/sales-dashboard.service';
import { ReprocessModal } from './reprocess-modal/reprocess-modal';
import { SalesDashboard } from './sales-dashboard';
import { toIsoDate } from '../../shared/utils/iso-date.util';

const STORES = [
  { id: 7, nombre: 'Centro' },
  { id: 8, nombre: 'Polanco' },
];

function sale(id: number, overrides: Partial<SaleListItem> = {}): SaleListItem {
  return {
    id,
    folio: `A-${id}`,
    documentType: 'INVOICE',
    date: '2026-10-20',
    time: '14:05',
    store: { id: 7, name: 'Centro' },
    customer: { id: 3, document: 'XAXX010101000', name: 'Ana López', finalConsumer: false },
    tenderMedia: { id: 1, code: 'EF', description: 'Efectivo', mixed: false, paymentCount: 1 },
    reconciliationStatus: { id: 10, code: 'conciliado', description: 'Conciliado' },
    subtotal: 100,
    taxes: 16,
    total: 116,
    ...overrides,
  };
}

// Detalle completo de `GET /sales/{id}` para la venta 7; cada prueba lo ajusta.
function saleDetail(overrides: Partial<SaleDetail> = {}): SaleDetail {
  return {
    id: 7,
    folio: 'A-7',
    documentType: 'INVOICE',
    date: '2026-10-20',
    time: '14:05:00',
    store: { id: 7, name: 'Centro' },
    reconciliationStatus: { id: 10, code: 'conciliado', description: 'Conciliado' },
    reference: { posCheckNumber: '1234', posFolio: 55 },
    customer: {
      id: 3,
      documentType: { code: '31', description: 'NIT' },
      document: '900123456',
      checkDigit: '7',
      name: 'Mariscos S.A.S.',
      email: 'compras@mariscos.co',
      phone: '6011234567',
      mobilePhone: '3001234567',
      address: 'Calle 1 # 2-3',
      personType: { code: '1', description: 'Persona jurídica' },
      taxRegime: { code: '48', description: 'Responsable de IVA' },
      finalConsumer: false,
    },
    fiscal: {
      prefix: 'FE',
      number: '1234',
      cufe: 'cufe-abc-123',
      billedAt: '2026-10-20T13:45:00',
      resolutionNumber: '18760000001',
      dianPaymentMethods: [
        { code: '10', description: 'Efectivo' },
        { code: '48', description: 'Tarjeta Crédito' },
      ],
    },
    lines: [
      { seq: 1, productCode: 'P-01', description: 'Ceviche', quantity: 2, unitPrice: 30, amount: 60, taxAmount: 11.4, taxCode: '01', taxRate: 19 },
      { seq: 2, productCode: null, description: 'Limonada', quantity: 1, unitPrice: 10, amount: 10, taxAmount: null, taxCode: null, taxRate: null },
    ],
    payments: [
      {
        seq: 1,
        tenderMedia: { id: 2, code: 'TC', description: 'Tarjeta' },
        dianPaymentMethod: { code: '48', description: 'Tarjeta Crédito' },
        amount: 50,
        cardNetwork: 'VISA',
        acquirer: 'Credibanco',
        approvalCode: 'AUT123',
        paidAt: '2026-10-20T13:50:00',
      },
      {
        seq: 2,
        tenderMedia: null,
        dianPaymentMethod: null,
        amount: 33.4,
        cardNetwork: null,
        acquirer: null,
        approvalCode: null,
        paidAt: null,
      },
    ],
    adjustments: {
      discountTotal: 5,
      tipTotal: 7,
      otherChargesTotal: 0,
      items: [
        { seq: 1, kind: 'DISCOUNT', reason: 'Cliente frecuente', percentage: 10, amount: 5 },
        { seq: 2, kind: 'TIP', reason: null, percentage: null, amount: 7 },
      ],
    },
    taxes: [
      { code: '01', rate: 19, base: 60, amount: 11.4 },
      { code: '22', rate: 66, base: 1, amount: 66 },
    ],
    breakdown: { linesTotal: 70, subtotal: 65, taxes: 11.4, charges: 7, total: 83.4, totalPaid: 83.4 },
    ...overrides,
  };
}

// Doble de `CaptureJobService` (root): la tarjeta y el modal tienen su propia spec.
function createCaptureJobsStub() {
  const job = signal<CaptureJob | null>(null);
  const followError = signal<string | null>(null);
  return {
    job,
    scope: signal(''),
    followError,
    running: computed(() => job()?.status === 'RUNNING' && !followError()),
    newSalesTick: signal(0),
    start: vi.fn(),
    dismiss: vi.fn(),
  };
}

// Doble de `SalesDashboardService` con los signals que lee la plantilla y métodos
// espiados; el servicio real tiene su propia spec.
function createServiceStub() {
  return {
    selectedSale: signal<SaleListItem | null>(null),
    saleDetail: signal<SaleDetail | null>(null),
    saleDetailLoading: signal(false),
    saleDetailFailed: signal(false),
    reloadSaleDetail: vi.fn(),
    dateRange: signal<DateRangeFilter>(null),
    subsidiariaFilter: signal<number | 'all'>('all'),
    storeFilter: signal<number | 'all'>('all'),
    // Tiendas de la empresa elegida ([] con "Todas las empresas") y la tienda que viaja a `GET /sales`.
    companyStores: signal<readonly { id: number; nombre: string }[]>([]),
    storesLoading: signal(false),
    effectiveStore: signal<number | 'all'>('all'),
    statusFilter: signal<number | 'all'>('all'),
    integrationFilter: signal<string>('all'),
    tenderMediaFilter: signal<number | 'all'>('all'),
    search: signal(''),
    page: signal(1),
    pageSize: signal(10),
    rows: signal<SaleListItem[]>([]),
    total: signal(0),
    loading: signal(false),
    loadFailed: signal(false),
    setDateRange: vi.fn(),
    setSubsidiariaFilter: vi.fn(),
    setStoreFilter: vi.fn(),
    setStatusFilter: vi.fn(),
    setIntegrationFilter: vi.fn(),
    setTenderMediaFilter: vi.fn(),
    setSearch: vi.fn(),
    setPage: vi.fn(),
    setPageSize: vi.fn(),
    exportRows: vi.fn(() => of<SaleListItem[]>([])),
    reload: vi.fn(),
    openSale: vi.fn(),
    closeSale: vi.fn(),
  };
}

describe('SalesDashboard', () => {
  let fixture: ComponentFixture<SalesDashboard>;
  let el: HTMLElement;
  let service: ReturnType<typeof createServiceStub>;
  let permissions: WritableSignal<PermissionKey[]>;
  let salesCatalog: { ensureLoaded: ReturnType<typeof vi.fn>; integrationLoading: WritableSignal<boolean> };
  let captureJobs: ReturnType<typeof createCaptureJobsStub>;
  let message: { info: ReturnType<typeof vi.fn>; create: ReturnType<typeof vi.fn>; error: ReturnType<typeof vi.fn> };
  let salesApi: Partial<SalesApiService>;

  async function setup(granted: PermissionKey[] = ['view_dashboard'], country: CountryProfile = ACTIVE_COUNTRY) {
    service = createServiceStub();
    permissions = signal(granted);
    salesCatalog = { ensureLoaded: vi.fn(), integrationLoading: signal(false) };
    captureJobs = createCaptureJobsStub();
    message = { info: vi.fn(), create: vi.fn(), error: vi.fn() };
    salesApi = {};

    TestBed.configureTestingModule({
      imports: [SalesDashboard],
      providers: [
        // Igual que `app.config.ts`: país, i18n y adaptador de fechas de ng-zorro.
        provideCountry(country),
        provideNzI18n(es_ES),
        provideNzDateFnsAdapter(),
        {
          provide: CatalogService,
          useValue: {
            ubicaciones: signal(STORES),
            subsidiarias: signal([{ id: 1, nombre: 'Coctel del Mar SA' }]),
            findUbicacion: (id: number | null) => STORES.find((s) => s.id === id) ?? null,
          },
        },
        {
          provide: AccessControlService,
          useValue: {
            hasPermission: (key: PermissionKey) => permissions().includes(key),
            canReprocessSales: () => permissions().includes('capture_sales'),
          },
        },
        {
          provide: SalesCatalogService,
          useValue: {
            ensureLoaded: salesCatalog.ensureLoaded,
            loading: signal(false),
            integrationLoading: salesCatalog.integrationLoading,
            integrationStatuses: signal([
              { code: 'POSTED', description: 'Contabilizada' },
              { code: 'FAILED', description: 'Con error' },
            ]),
            reconciliationStatuses: signal([
              { id: 10, code: 'conciliado', description: 'Conciliado' },
              { id: 11, code: 'por_conciliar', description: 'Por conciliar' },
            ]),
            tenderMedia: signal([
              { id: 1, code: 'EF', description: 'Efectivo', pendingReview: false },
              { id: 2, code: 'XYZ', description: 'Vale', pendingReview: true },
            ]),
          },
        },
        { provide: NzMessageService, useValue: message },
        { provide: CaptureJobService, useValue: captureJobs },
        { provide: SalesApiService, useValue: salesApi },
        {
          provide: OrganizationCatalogService,
          useValue: {
            ubicaciones: signal([]),
            ubicacionesReady: signal(true),
            ubicacionesLoading: signal(false),
            ensureLoaded: vi.fn(),
            storesOfCompany: () => [],
            companyOf: () => null,
          },
        },
      ],
    });
    // `overrideProvider` (no `overrideComponent`) reemplaza en el injector del componente
    // sin recompilar en JIT, así la cobertura sigue mapeada a la plantilla.
    TestBed.overrideProvider(SalesDashboardService, { useValue: service });
    await TestBed.compileComponents();

    fixture = TestBed.createComponent(SalesDashboard);
    el = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();
  }

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  const tableRows = () => Array.from(el.querySelectorAll<HTMLTableRowElement>('tbody tr.clickable-row'));
  const cells = (row: HTMLTableRowElement) => Array.from(row.querySelectorAll('td')).map((td) => td.textContent?.replace(/\s+/g, ' ').trim());
  const buttonByText = (text: string) =>
    Array.from(el.querySelectorAll<HTMLButtonElement>('button')).find((b) => b.textContent?.includes(text));
  const selects = () => fixture.debugElement.queryAll(By.directive(NzSelectComponent));
  // `nz-option` no se proyecta al DOM mientras el select está cerrado: se leen
  // las opciones declaradas desde el `contentChildren` del select.
  const optionsOf = (index: number) =>
    (selects()[index].componentInstance as NzSelectComponent).listOfNzOptionComponent
      .toArray()
      .map((opt: NzOptionComponent) => ({ value: opt.nzValue, label: opt.nzLabel }));
  const reprocessModal = () => fixture.debugElement.query(By.directive(ReprocessModal))?.componentInstance as ReprocessModal | undefined;

  async function render() {
    await fixture.whenStable();
  }

  describe('renderizado', () => {
    beforeEach(() => setup());

    it('carga los catálogos de ventas al entrar', () => {
      expect(salesCatalog.ensureLoaded).toHaveBeenCalledTimes(1);
    });

    it('no pinta su título (lo da el header) y muestra la columna de ubicación con el vocabulario del país', () => {
      expect(el.querySelector('nz-page-header')).toBeNull();
      const headers = Array.from(el.querySelectorAll('thead th')).map((th) => th.textContent?.trim());
      expect(headers).toContain(ACTIVE_COUNTRY.vocabulary.location);
    });

    it('sin filas muestra el mensaje de "sin coincidencias"', () => {
      expect(tableRows()).toHaveLength(0);
      expect(el.textContent).toContain('Ninguna venta coincide con los filtros aplicados.');
    });

    it('si falló la carga muestra el mensaje de error', async () => {
      service.loadFailed.set(true);
      await render();
      expect(el.textContent).toContain('No se pudieron cargar las ventas.');
    });

    it('pinta una fila por venta con fecha, tienda, cliente, medio de pago, estado e importes', async () => {
      service.rows.set([sale(1)]);
      service.total.set(1);
      await render();

      expect(tableRows()).toHaveLength(1);
      const [, store, customer, media, status, netsuite, subtotal, taxes, total] = cells(tableRows()[0]);
      // Celda principal: folio con la fecha y la hora como subtítulo.
      const folioCell = tableRows()[0].querySelector('td')!;
      expect(folioCell.querySelector('.cell-title')?.textContent?.trim()).toBe('A-1');
      expect(folioCell.querySelector('.cell-subtitle')?.textContent?.replace(/\s+/g, ' ').trim()).toBe('20/10/2026 14:05');
      expect(store).toBe('Centro');
      expect(customer).toBe('Ana López');
      expect(media).toBe('Efectivo');
      expect(status).toBe('Conciliado');
      // Factura de un backend sin estado de integración.
      expect(netsuite).toBe('—');
      const money = (value: number) =>
        (TestBed.runInInjectionContext(() => new MoneyPipe().transform(value)) ?? '').replace(/\s+/g, ' ').trim();
      expect([subtotal, taxes, total]).toEqual([money(100), money(16), money(116)]);
    });

    it('marca las notas crédito y cubre los datos ausentes', async () => {
      service.rows.set([sale(2, { documentType: 'CREDIT_NOTE', time: null, customer: null, tenderMedia: null })]);
      await render();

      const [, , customer, media] = cells(tableRows()[0]);
      const folioCell = tableRows()[0].querySelector('td')!;
      expect(folioCell.querySelector('.cell-title')?.textContent?.trim()).toBe('A-2');
      expect(folioCell.querySelector('nz-tag')?.textContent?.trim()).toBe('Nota crédito');
      expect(folioCell.querySelector('.cell-subtitle')?.textContent?.trim()).toBe('20/10/2026');
      expect(customer).toBe('Sin cliente');
      expect(media).toBe('Sin pagos');
    });

    it('las columnas de estado son "Conciliación" y "NetSuite"', () => {
      const headers = Array.from(el.querySelectorAll('thead th')).map((th) => th.textContent?.trim());
      expect(headers).toContain('Conciliación');
      expect(headers).not.toContain('Estado');
      expect(headers.indexOf('NetSuite')).toBe(headers.indexOf('Conciliación') + 1);
    });

    it('la columna NetSuite muestra el estado del backend con su color', async () => {
      service.rows.set([
        sale(1, { integrationStatus: { code: 'POSTED', description: 'Contabilizada' } }),
        sale(2, { integrationStatus: { code: 'FAILED', description: 'Con error' } }),
      ]);
      await render();

      const tagOf = (row: HTMLTableRowElement) => row.querySelectorAll('td')[5].querySelector('app-integration-status-tag nz-tag')!;
      expect(tagOf(tableRows()[0]).textContent?.trim()).toBe('Contabilizada');
      expect(tagOf(tableRows()[0]).classList).toContain('ant-tag-success');
      expect(tagOf(tableRows()[1]).textContent?.trim()).toBe('Con error');
      expect(tagOf(tableRows()[1]).classList).toContain('ant-tag-error');
    });

    it('una nota crédito solo lleva el tag bajo el folio y en NetSuite sale excluida, con el motivo en un tooltip', async () => {
      service.rows.set([sale(2, { documentType: 'CREDIT_NOTE' })]);
      await render();

      const folioCell = tableRows()[0].querySelector('td')!;
      expect(folioCell.querySelector('.sale-excluded')).toBeNull();
      expect(folioCell.querySelector('.cell-title')?.textContent?.trim()).toBe('A-2');
      expect(folioCell.querySelector('nz-tag')?.textContent?.trim()).toBe('Nota crédito');

      const tag = fixture.debugElement.query(By.css('tbody tr.clickable-row app-integration-status-tag'));
      expect(tag.nativeElement.textContent.trim()).toBe('Excluida — registro manual');
      expect(tag.nativeElement.querySelector('nz-tag').classList).toContain('ant-tag-purple');
      expect(tag.injector.get(NzTooltipDirective).title).toBe(
        'Las notas crédito no se envían a NetSuite: el área contable las registra a mano.',
      );
    });

    it('una factura con estado de NetSuite no lleva el tooltip de excluida', async () => {
      service.rows.set([sale(1, { integrationStatus: { code: 'POSTED', description: 'Contabilizada' } })]);
      await render();

      const tag = fixture.debugElement.query(By.css('tbody tr.clickable-row app-integration-status-tag'));
      expect(tag.injector.get(NzTooltipDirective).title).toBeNull();
    });

    it('una factura no lleva la marca de excluida', async () => {
      service.rows.set([sale(1)]);
      await render();

      expect(el.querySelector('.sale-excluded')).toBeNull();
      expect(tableRows()[0].querySelector('td:first-child nz-tag')).toBeNull();
    });

    it('un pago mixto muestra el medio principal y cuántos pagos más hay', async () => {
      service.rows.set([
        sale(3, { tenderMedia: { id: 2, code: 'TC', description: 'Tarjeta', mixed: true, paymentCount: 3 } }),
      ]);
      await render();
      expect(cells(tableRows()[0])[3]).toBe('Tarjeta +2');
    });

    it('el estado usa la etiqueta del código conocido y, si es desconocido, la descripción del backend', async () => {
      service.rows.set([
        sale(4, { reconciliationStatus: { id: 12, code: 'desconciliado', description: 'x' } }),
        sale(5, { reconciliationStatus: { id: 13, code: 'diferencia', description: 'x' } }),
        sale(6, { reconciliationStatus: { id: 14, code: 'sin_coincidencia', description: 'x' } }),
        sale(7, { reconciliationStatus: { id: 99, code: 'NUEVO', description: 'Estado nuevo' } }),
      ]);
      await render();
      expect(tableRows().map((row) => cells(row)[4])).toEqual(['Desconciliado', 'Con diferencia', 'Sin coincidencia', 'Estado nuevo']);
      expect(tableRows()[3].querySelector('nz-tag')!.classList).toContain('ant-tag-default');
    });

    it('clic, Enter o Espacio en la fila abren el detalle de la venta (sin columna de acciones)', async () => {
      const row = sale(6);
      service.rows.set([row]);
      await render();
      const tr = tableRows()[0];

      expect(tr.tabIndex).toBe(0);
      expect(tr.querySelector('button')).toBeNull();
      expect(Array.from(el.querySelectorAll('thead th')).map((th) => th.textContent?.trim())).not.toContain('Acciones');

      tr.click();
      expect(service.openSale).toHaveBeenCalledWith(row);

      service.openSale.mockClear();
      tr.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
      expect(service.openSale).toHaveBeenCalledTimes(1);

      service.openSale.mockClear();
      const space = new KeyboardEvent('keydown', { key: ' ', cancelable: true });
      tr.dispatchEvent(space);
      expect(service.openSale).toHaveBeenCalledTimes(1);
      expect(space.defaultPrevented).toBe(true);
    });

    it('la tabla no usa scroll horizontal', async () => {
      service.rows.set([sale(1)]);
      await render();
      const scroll = fixture.debugElement.query(By.css('nz-table')).componentInstance.nzScroll;
      expect(scroll.x ?? null).toBeNull();
    });

    it('con una venta seleccionada muestra el drawer con su detalle', async () => {
      service.selectedSale.set(
        sale(7, { tenderMedia: { id: 2, code: 'TC', description: 'Tarjeta', mixed: true, paymentCount: 2 } }),
      );
      await render();

      const drawer = document.querySelector('.ant-drawer');
      expect(drawer?.textContent).toContain('Venta A-7');
      expect(drawer?.textContent).toContain('XAXX010101000');
      expect(drawer?.textContent).toContain('(pago mixto: 2 pagos)');
    });

    it('el drawer muestra el estado con la descripción del backend si el código es desconocido', async () => {
      service.selectedSale.set(sale(7, { reconciliationStatus: { id: 99, code: 'NUEVO', description: 'Estado nuevo' } }));
      await render();

      expect(document.querySelector('.ant-drawer .info-field__value-row nz-tag')?.textContent?.trim()).toBe('Estado nuevo');
    });
  });

  describe('detalle de la venta (drawer)', () => {
    const norm = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, ' ').trim();
    const money = (value: number) => norm(TestBed.runInInjectionContext(() => new MoneyPipe().transform(value)));
    const drawer = () => document.querySelector<HTMLElement>('.ant-drawer')!;
    const headings = () => Array.from(drawer().querySelectorAll('.sale-drawer__heading')).map((h) => norm(h.textContent));
    const section = (heading: string) =>
      Array.from(drawer().querySelectorAll<HTMLElement>('.sale-drawer__section')).find(
        (s) => norm(s.querySelector('.sale-drawer__heading')?.textContent) === heading,
      );
    // Campos `label -> valor` de una sección con `.info-field`.
    const fields = (heading: string) =>
      Object.fromEntries(
        Array.from(section(heading)!.querySelectorAll('.info-field')).map((f) => [
          norm(f.querySelector('.info-field__label')?.textContent),
          norm(f.querySelector('.info-field__value')?.textContent),
        ]),
      );
    // Sin el placeholder de la tabla vacía.
    const tableRowsOf = (heading: string) =>
      Array.from(section(heading)!.querySelectorAll('tbody tr'))
        .filter((tr) => !tr.classList.contains('ant-table-placeholder'))
        .map((tr) => Array.from(tr.querySelectorAll('td')).map((td) => norm(td.textContent)))
        .filter((cells) => cells.some((cell) => cell !== ''));

    function integration(overrides: Partial<SaleIntegration> = {}): SaleIntegration {
      return {
        status: { code: 'FAILED', description: 'Con error' },
        netsuiteTransaction: null,
        postedAt: null,
        resultCode: 'ITEM_NOT_FOUND',
        resultType: 'functional',
        message: 'El artículo P-01 no existe en NetSuite.',
        ...overrides,
      };
    }

    async function open(detail: SaleDetail | null = saleDetail(), row: SaleListItem = sale(7)): Promise<void> {
      service.selectedSale.set(row);
      service.saleDetail.set(detail);
      await render();
    }

    beforeEach(() => setup());

    it('con el detalle pinta las secciones en orden', async () => {
      await open();

      expect(headings()).toEqual([
        'Resumen de la venta',
        'Cliente',
        'Comprobante fiscal',
        'Productos',
        'Pagos',
        'Descuentos y propinas',
        'Impuestos',
        'Importes',
      ]);
    });

    it('el resumen muestra el total: el del detalle y, mientras llega, el de la fila', async () => {
      const row = sale(7);
      await open(null, row);
      expect(fields('Resumen de la venta')['Total']).toBe(money(row.total));

      const detail = saleDetail();
      service.saleDetail.set(detail);
      await render();
      expect(fields('Resumen de la venta')['Total']).toBe(money(detail.breakdown!.total));
    });

    describe('Contabilización', () => {
      // El valor es el tag de integración (no un `.info-field__value`).
      const accountingField = () =>
        Array.from(section('Resumen de la venta')!.querySelectorAll<HTMLElement>('.info-field')).find(
          (f) => norm(f.querySelector('.info-field__label')?.textContent) === 'Contabilización',
        );
      const accountingTag = () =>
        fixture.debugElement
          .queryAll(By.css('app-integration-status-tag'))
          .find((d) => accountingField()?.contains(d.nativeElement as HTMLElement));

      it('una nota crédito muestra el tag "Excluida — registro manual" con su tooltip', async () => {
        await open(saleDetail(), sale(7, { documentType: 'CREDIT_NOTE' }));

        expect(norm(accountingTag()!.nativeElement.textContent)).toBe('Excluida — registro manual');
        expect(accountingTag()!.injector.get(NzTooltipDirective).title).toBe(
          'Las notas crédito no se envían a NetSuite: el área contable las registra a mano.',
        );
      });

      it('una factura con estado de NetSuite muestra su tag, sin tooltip', async () => {
        await open(saleDetail(), sale(7, { integrationStatus: { code: 'POSTED_WITH_WARNING', description: 'Con advertencia' } }));

        expect(norm(accountingTag()!.nativeElement.textContent)).toBe('Con advertencia');
        expect(accountingTag()!.nativeElement.querySelector('nz-tag').classList).toContain('ant-tag-warning');
        expect(accountingTag()!.injector.get(NzTooltipDirective).title).toBeNull();
      });

      it('el campo va después del tipo de documento', async () => {
        await open(saleDetail(), sale(7, { documentType: 'CREDIT_NOTE' }));

        const labels = Object.keys(fields('Resumen de la venta'));
        expect(labels[labels.indexOf('Contabilización') - 1]).toMatch(/documento/i);
      });

      it('una factura sin estado de NetSuite (backend anterior) no muestra el campo', async () => {
        await open();

        expect(accountingField()).toBeUndefined();
      });
    });

    describe('Integración con NetSuite', () => {
      it('con resultado muestra transacción, fecha, código, tipo y mensaje tras el comprobante', async () => {
        await open(
          saleDetail({
            integration: integration({ netsuiteTransaction: 'CS-9001', postedAt: '2026-10-20T14:10:00', resultType: 'warning' }),
          }),
        );

        expect(headings().slice(2, 5)).toEqual(['Comprobante fiscal', 'Integración con NetSuite', 'Productos']);
        expect(fields('Integración con NetSuite')).toEqual({
          'Transacción (Cash Sale)': 'CS-9001',
          Contabilizada: '20/10/2026 14:10',
          Código: 'ITEM_NOT_FOUND',
          Tipo: 'Advertencia',
        });
        expect(norm(section('Integración con NetSuite')!.querySelector('.sale-drawer__integration-message')?.textContent)).toBe(
          'El artículo P-01 no existe en NetSuite.',
        );
      });

      it('los datos ausentes van como "—" y sin mensaje no pinta el párrafo', async () => {
        await open(saleDetail({ integration: integration({ resultType: null, message: null }) }));

        expect(fields('Integración con NetSuite')).toEqual({
          'Transacción (Cash Sale)': '—',
          Contabilizada: '—',
          Código: 'ITEM_NOT_FOUND',
          Tipo: '—',
        });
        expect(section('Integración con NetSuite')!.querySelector('.sale-drawer__integration-message')).toBeNull();
      });

      it('solo con el estado (sin transacción, código ni mensaje) no pinta la sección', async () => {
        await open(
          saleDetail({
            integration: integration({ status: { code: 'PENDING', description: 'Pendiente' }, resultCode: null, resultType: null, message: null }),
          }),
        );

        expect(section('Integración con NetSuite')).toBeUndefined();
      });

      it('sin integración no pinta la sección', async () => {
        await open(saleDetail({ integration: null }));

        expect(section('Integración con NetSuite')).toBeUndefined();
      });

      describe('error que pide acción (QA D1–D3)', () => {
        const banner = () => drawer().querySelector<HTMLElement>('.sale-drawer__issue nz-alert');
        const summaryTag = () =>
          Array.from(section('Resumen de la venta')!.querySelectorAll<HTMLElement>('.info-field'))
            .find((f) => norm(f.querySelector('.info-field__label')?.textContent) === 'Contabilización')
            ?.querySelector('nz-tag');
        const pendingStoreNotMapped = () =>
          integration({
            status: { code: 'PENDING', description: 'Pendiente' },
            resultCode: 'STORE_NOT_MAPPED',
            message: 'La tienda no corresponde a una ubicación activa.',
          });

        it('con código de error y estado "Pendiente" muestra banner rojo y el tag "Con error"', async () => {
          await open(
            saleDetail({ integration: pendingStoreNotMapped() }),
            sale(7, { integrationStatus: { code: 'PENDING', description: 'Pendiente' } }),
          );

          expect(banner()!.querySelector('.ant-alert-error')).not.toBeNull();
          expect(norm(banner()!.textContent)).toContain(
            'Requiere acción del administrador: Homologar la tienda en NetSuite y reprocesar el día',
          );
          expect(norm(banner()!.textContent)).toContain('Código: STORE_NOT_MAPPED');
          expect(norm(summaryTag()!.textContent)).toBe('Con error');
          expect(summaryTag()!.classList).toContain('ant-tag-error');
        });

        it('STORE_NOT_MAPPED marca la sede como sin homologar', async () => {
          await open(saleDetail({ integration: pendingStoreNotMapped() }));

          expect(norm(section('Resumen de la venta')!.querySelector('.sale-drawer__unmapped')?.textContent)).toBe(
            'Sin homologar en NetSuite',
          );
        });

        it('el tipo funcional se lee como acción, no como "lo corrige el negocio"', async () => {
          await open(saleDetail({ integration: integration() }));

          expect(fields('Integración con NetSuite')['Tipo']).toBe('Funcional (requiere acción del administrador)');
        });

        it('un recuperable de hoy avisa en ámbar sin cambiar el estado; uno viejo pasa a soporte', async () => {
          const pending = { code: 'PENDING', description: 'Pendiente' };
          const retry = integration({ status: pending, resultCode: 'USAGE_LIMIT_REACHED', resultType: 'recoverable' });
          await open(saleDetail({ date: toIsoDate(new Date()), integration: retry }), sale(7, { integrationStatus: pending }));

          expect(banner()!.querySelector('.ant-alert-warning')).not.toBeNull();
          expect(norm(banner()!.textContent)).toContain('Se reintentará solo');
          expect(norm(summaryTag()!.textContent)).toBe('Pendiente');

          await open(saleDetail({ date: '2026-10-20', integration: retry }), sale(7, { integrationStatus: pending }));

          expect(banner()!.querySelector('.ant-alert-error')).not.toBeNull();
          expect(norm(banner()!.textContent)).toContain('Requiere atención de soporte');
          expect(norm(summaryTag()!.textContent)).toBe('Con error');
        });

        it('una venta reenviada conserva su estado y no muestra el error anterior', async () => {
          const sent = { code: 'SENT', description: 'Enviada' };
          await open(
            saleDetail({ integration: integration({ status: sent, resultCode: 'STORE_NOT_MAPPED' }) }),
            sale(7, { integrationStatus: sent }),
          );

          expect(banner()).toBeNull();
          expect(section('Resumen de la venta')!.querySelector('.sale-drawer__unmapped')).toBeNull();
          expect(norm(summaryTag()!.textContent)).toBe('Enviada');
        });

        it('una venta contabilizada con advertencia no muestra banner; la región viva sigue', async () => {
          await open(
            saleDetail({
              integration: integration({ status: { code: 'POSTED_WITH_WARNING', description: 'Con advertencia' }, resultType: 'warning' }),
            }),
          );

          expect(banner()).toBeNull();
          expect(drawer().querySelector('.sale-drawer__issue')!.getAttribute('role')).toBe('status');
        });
      });
    });

    it('sin detalle (aún no llega) solo muestra el resumen de la fila y los importes', async () => {
      await open(null);

      expect(headings()).toEqual(['Resumen de la venta', 'Importes']);
    });

    describe('Cliente', () => {
      it('muestra nombre, documento con dígito de verificación, tipo de persona, régimen, correo, celular y dirección', async () => {
        await open();

        expect(fields('Cliente')).toEqual({
          Nombre: 'Mariscos S.A.S.',
          Documento: 'NIT 900123456-7',
          'Tipo de persona': 'Persona jurídica',
          'Régimen fiscal': 'Responsable de IVA',
          Correo: 'compras@mariscos.co',
          Teléfono: '3001234567',
          Dirección: 'Calle 1 # 2-3',
        });
      });

      it('sin celular usa el teléfono fijo y los datos ausentes van como "—"', async () => {
        const base = saleDetail().customer!;
        await open(
          saleDetail({
            customer: { ...base, mobilePhone: null, email: null, address: null, personType: null, taxRegime: null, checkDigit: null },
          }),
        );

        expect(fields('Cliente')).toMatchObject({
          Documento: 'NIT 900123456',
          'Tipo de persona': '—',
          'Régimen fiscal': '—',
          Correo: '—',
          Teléfono: '6011234567',
          Dirección: '—',
        });
      });

      it('sin ningún teléfono muestra "—"', async () => {
        await open(saleDetail({ customer: { ...saleDetail().customer!, mobilePhone: null, phone: null } }));

        expect(fields('Cliente')['Teléfono']).toBe('—');
      });

      it('sin cliente no pinta la sección', async () => {
        await open(saleDetail({ customer: null }));

        expect(section('Cliente')).toBeUndefined();
      });
    });

    describe('Comprobante fiscal', () => {
      it('muestra número (prefijo + número), fecha de facturación, resolución, medios DIAN y CUFE', async () => {
        await open();

        expect(fields('Comprobante fiscal')).toEqual({
          Número: 'FE1234',
          Facturada: '20/10/2026 13:45',
          'Resolución DIAN': '18760000001',
          'Medios de pago DIAN': '10 Efectivo, 48 Tarjeta Crédito',
          CUFE: 'cufe-abc-123',
          [ACTIVE_COUNTRY.invoice.queryLabel]: ACTIVE_COUNTRY.invoice.queryLinkText,
        });
        expect(section('Comprobante fiscal')!.querySelector('.sale-drawer__cufe')!.getAttribute('title')).toBe('cufe-abc-123');
      });

      describe('copiar CUFE', () => {
        const copyButton = () => section('Comprobante fiscal')!.querySelector<HTMLButtonElement>('.sale-drawer__copy');
        const status = () => norm(section('Comprobante fiscal')!.querySelector('[role="status"]')?.textContent);
        const clickCopy = async (writeText: () => Promise<void>) => {
          const spy = vi.fn(writeText);
          vi.stubGlobal('navigator', { clipboard: { writeText: spy } });
          copyButton()!.click();
          await Promise.resolve();
          await render();
          return spy;
        };

        afterEach(() => vi.unstubAllGlobals());

        it('copia el valor completo y lo confirma en el botón y al lector de pantalla', async () => {
          await open();
          expect(norm(copyButton()!.textContent)).toBe('Copiar CUFE');

          const spy = await clickCopy(() => Promise.resolve());

          expect(spy).toHaveBeenCalledWith('cufe-abc-123');
          expect(norm(copyButton()!.textContent)).toBe('Copiado CUFE');
          expect(status()).toBe('CUFE copiado');
        });

        it('si el navegador lo impide, avisa del fallo', async () => {
          await open();

          await clickCopy(() => Promise.reject(new Error('denegado')));

          expect(norm(copyButton()!.textContent)).toBe('Copiar CUFE');
          expect(status()).toBe('No se pudo copiar el CUFE');
          expect(message.error).toHaveBeenCalledOnce();
        });

        it('sin CUFE no hay botón', async () => {
          await open(saleDetail({ fiscal: { ...saleDetail().fiscal!, cufe: null } }));

          expect(copyButton()).toBeNull();
        });
      });

      it('sin datos fiscales muestra "—" en cada campo', async () => {
        await open(
          saleDetail({
            fiscal: { prefix: null, number: null, cufe: null, billedAt: null, resolutionNumber: null, dianPaymentMethods: [] },
          }),
        );

        expect(fields('Comprobante fiscal')).toEqual({
          Número: '—',
          Facturada: '—',
          'Resolución DIAN': '—',
          'Medios de pago DIAN': '—',
          CUFE: '—',
        });
      });

      it('sin comprobante no pinta la sección', async () => {
        await open(saleDetail({ fiscal: null }));

        expect(section('Comprobante fiscal')).toBeUndefined();
      });

      it('sin CUFE no ofrece el enlace de consulta', async () => {
        await open(saleDetail({ fiscal: { ...saleDetail().fiscal!, cufe: null } }));

        expect(section('Comprobante fiscal')!.querySelector('a')).toBeNull();
      });
    });

    describe('Productos', () => {
      it('lista cada línea con código, cantidad, precio, impuesto e importe', async () => {
        await open();

        expect(tableRowsOf('Productos')).toEqual([
          ['Ceviche (P-01)', formatNumber(2, ACTIVE_COUNTRY.locale, '1.0-3'), money(30), money(11.4), money(60)],
          ['Limonada', formatNumber(1, ACTIVE_COUNTRY.locale, '1.0-3'), money(10), '—', money(10)],
        ]);
      });

      it('los encabezados distinguen el impuesto de la línea y el subtotal sin impuesto', async () => {
        await open();

        const headers = Array.from(section('Productos')!.querySelectorAll('thead th')).map((th) => norm(th.textContent));
        expect(headers).toEqual(['Producto', 'Cantidad', 'Precio unitario', 'Impuesto línea', 'Subtotal']);
      });

      it('sin líneas capturadas muestra el aviso', async () => {
        await open(saleDetail({ lines: [] }));

        expect(tableRowsOf('Productos')).toEqual([]);
        expect(norm(section('Productos')!.textContent)).toContain('Los productos de esta venta aún no se capturaron.');
      });
    });

    describe('Pagos', () => {
      it('muestra medio con su código DIAN, franquicia y adquirente, aprobación, fecha e importe', async () => {
        await open();

        expect(tableRowsOf('Pagos')).toEqual([
          ['Tarjeta · DIAN 48', 'VISA · Credibanco', 'AUT123', '20/10/2026 13:50', money(50)],
          ['—', '—', '—', '—', money(33.4)],
        ]);
      });

      it('sin pagos muestra el aviso', async () => {
        await open(saleDetail({ payments: [] }));

        expect(norm(section('Pagos')!.textContent)).toContain('La venta no tiene pagos.');
      });
    });

    describe('Descuentos y propinas', () => {
      it('distingue descuento de propina y muestra motivo, porcentaje e importe', async () => {
        await open();

        expect(tableRowsOf('Descuentos y propinas')).toEqual([
          ['Descuento', 'Cliente frecuente', `${formatNumber(10, ACTIVE_COUNTRY.locale, '1.0-2')} %`, `− ${money(5)}`],
          ['Propina / recargo', '—', '—', `+ ${money(7)}`],
        ]);
      });

      it('sin ajustes o con la lista vacía no pinta la sección', async () => {
        await open(saleDetail({ adjustments: null }));
        expect(section('Descuentos y propinas')).toBeUndefined();

        service.saleDetail.set(saleDetail({ adjustments: { discountTotal: 0, tipTotal: 0, otherChargesTotal: 0, items: [] } }));
        await render();
        expect(section('Descuentos y propinas')).toBeUndefined();
      });
    });

    describe('Impuestos', () => {
      it('muestra el tributo con su nombre DIAN, la tasa, la base y el impuesto', async () => {
        await open();

        expect(tableRowsOf('Impuestos')).toEqual([
          ['IVA (01)', `${formatNumber(19, ACTIVE_COUNTRY.locale, '1.0-2')} %`, money(60), money(11.4)],
          // La bolsa (22) es un valor por unidad: sin "%".
          ['Impuesto a las bolsas (22)', formatNumber(66, ACTIVE_COUNTRY.locale, '1.0-2'), money(1), money(66)],
        ]);
      });

      it('sin impuestos no pinta la sección', async () => {
        await open(saleDetail({ taxes: [] }));

        expect(section('Impuestos')).toBeUndefined();
      });
    });

    describe('Importes', () => {
      it('con el desglose del back muestra subtotal, impuestos, propinas, total y total pagado de él', async () => {
        await open();

        expect(fields('Importes')).toEqual({
          Subtotal: money(65),
          Impuestos: money(11.4),
          'Propinas y recargos': money(7),
          Total: money(83.4),
          'Total pagado': money(83.4),
        });
      });

      it('sin desglose usa los importes de la fila, sin propinas ni total pagado', async () => {
        await open(saleDetail({ breakdown: null }));

        expect(fields('Importes')).toEqual({ Subtotal: money(100), Impuestos: money(16), Total: money(116) });
      });

      it('sin detalle también usa los importes de la fila', async () => {
        await open(null);

        expect(fields('Importes')).toEqual({ Subtotal: money(100), Impuestos: money(16), Total: money(116) });
      });
    });

    describe('secciones colapsables e íconos (QA D7, D9)', () => {
      const collapsibles = () => Array.from(drawer().querySelectorAll<HTMLDetailsElement>('details.sale-drawer__collapse'));
      const openOnes = () =>
        collapsibles()
          .filter((d) => d.open)
          .map((d) => norm(d.querySelector('summary')?.textContent));

      it('sin error abre solo Productos e Importes; el resumen no se colapsa', async () => {
        const posted = { status: { code: 'POSTED', description: 'Contabilizada' }, netsuiteTransaction: 'CS-1' };
        await open(saleDetail({ integration: integration({ ...posted, resultCode: null, resultType: null, message: null }) }));

        expect(openOnes()).toEqual(['Productos', 'Importes']);
        expect(section('Resumen de la venta')!.tagName).toBe('SECTION');
        expect(section('Integración con NetSuite')!.tagName).toBe('DETAILS');
      });

      it('con un error que pide acción abre también Integración con NetSuite', async () => {
        await open(
          saleDetail({
            integration: integration({
              status: { code: 'FAILED', description: 'Con error' },
              resultCode: 'STORE_NOT_MAPPED',
              message: 'La tienda no corresponde a una ubicación activa.',
            }),
          }),
        );

        expect(openOnes()).toEqual(['Integración con NetSuite', 'Productos', 'Importes']);
      });

      it('todas las secciones y todos los campos llevan ícono decorativo', async () => {
        await open(saleDetail({ integration: integration() }));

        const icon = 'app-sale-icon[aria-hidden="true"] path[d]';
        expect(collapsibles().length).toBeGreaterThan(5);
        expect(collapsibles().filter((d) => !d.querySelector(`summary ${icon}`))).toEqual([]);
        const heads = Array.from(drawer().querySelectorAll('.info-field__head'));
        expect(heads.filter((h) => !h.querySelector(`${icon}, svg[aria-hidden="true"]`)).map((h) => norm(h.textContent))).toEqual([]);
      });

      it('el aviso de carga queda fuera de las secciones colapsables', async () => {
        service.saleDetailLoading.set(true);
        await open(null);

        expect(drawer().querySelector('.sale-drawer__note')!.closest('details')).toBeNull();
      });
    });

    describe('carga y error', () => {
      const note = () => drawer().querySelector<HTMLElement>('.sale-drawer__note');
      const retry = () =>
        Array.from(drawer().querySelectorAll<HTMLButtonElement>('button')).find((b) => norm(b.textContent) === 'Reintentar');

      it('mientras carga muestra el aviso, sin botón de reintentar', async () => {
        service.saleDetailLoading.set(true);
        await open(null);

        expect(norm(note()?.textContent)).toBe('Cargando el detalle de la venta…');
        expect(retry()).toBeUndefined();
      });

      it('si falló muestra el error con "Reintentar" (icono + label) y vuelve a pedir el detalle', async () => {
        service.saleDetailFailed.set(true);
        await open(null);

        expect(norm(note()?.textContent)).toContain('No se pudo cargar el detalle de la venta.');
        const button = retry()!;
        expect(button.firstElementChild?.tagName.toLowerCase()).toBe('svg');

        button.click();

        expect(service.reloadSaleDetail).toHaveBeenCalledTimes(1);
      });

      it('con el detalle cargado no muestra avisos', async () => {
        await open();

        expect(note()).toBeNull();
      });
    });
  });

  describe('filtros', () => {
    beforeEach(() => setup());

    it('con "Todas las empresas" la tienda solo ofrece "Todas"; estados, NetSuite y medios salen del catálogo', () => {
      expect(optionsOf(1)).toEqual([{ value: 'all', label: ACTIVE_COUNTRY.vocabulary.allLocations }]);
      expect(optionsOf(2)).toEqual([
        { value: 'all', label: 'Todos los estados' },
        { value: 10, label: 'Conciliado' },
        { value: 11, label: 'Por conciliar' },
      ]);
      expect(optionsOf(3)).toEqual([
        { value: 'all', label: 'NetSuite: todos' },
        { value: 'POSTED', label: 'Contabilizada' },
        { value: 'FAILED', label: 'Con error' },
      ]);
      expect(optionsOf(4)).toEqual([
        { value: 'all', label: 'Todos los medios' },
        { value: 1, label: 'Efectivo' },
        { value: 2, label: 'Vale (por revisar)' },
      ]);
    });

    it('el filtro de empresa lista las subsidiarias y está habilitado', () => {
      expect(optionsOf(0)).toEqual([
        { value: 'all', label: 'Todas las empresas' },
        { value: 1, label: 'Coctel del Mar SA' },
      ]);
      expect((selects()[0].componentInstance as NzSelectComponent).nzDisabled).toBe(false);
      expect(selects()[0].nativeElement.getAttribute('aria-label')).toBe('Empresa');
    });

    it('con una empresa elegida la tienda ofrece "Todas" (las de la empresa) y sus tiendas', async () => {
      service.subsidiariaFilter.set(1);
      service.companyStores.set([STORES[1]]);
      await render();

      expect(optionsOf(1)).toEqual([
        { value: 'all', label: ACTIVE_COUNTRY.vocabulary.allLocations },
        { value: 8, label: 'Polanco' },
      ]);
      expect(selects()[1].nativeElement.getAttribute('aria-label')).toBe(ACTIVE_COUNTRY.vocabulary.location);
    });

    it('el filtro de NetSuite muestra el filtro actual y la carga de su catálogo', async () => {
      const netsuite = () => selects()[3];
      expect(netsuite().nativeElement.getAttribute('aria-label')).toBe('Estado de NetSuite');
      expect((netsuite().componentInstance as NzSelectComponent).nzLoading).toBe(false);

      service.integrationFilter.set('FAILED');
      salesCatalog.integrationLoading.set(true);
      await render();

      expect(netsuite().injector.get(NgModel).model).toBe('FAILED');
      expect((netsuite().componentInstance as NzSelectComponent).nzLoading).toBe(true);
    });

    it('el select de tienda está bloqueado sin empresa y se habilita al elegirla', async () => {
      const storeSelect = () => selects()[1].componentInstance as NzSelectComponent;
      expect(storeSelect().nzDisabled).toBe(true);

      service.subsidiariaFilter.set(1);
      service.companyStores.set(STORES);
      await render();

      expect(storeSelect().nzDisabled).toBe(false);
      expect(optionsOf(1).map((o) => o.value)).toEqual(['all', 7, 8]);
    });

    it('con empresa y la relación en camino no ofrece tiendas y muestra que carga', async () => {
      const storeSelect = () => selects()[1].componentInstance as NzSelectComponent;
      service.storesLoading.set(true);
      await render();
      expect(storeSelect().nzLoading).toBe(false);

      service.subsidiariaFilter.set(1);
      await render();

      expect(storeSelect().nzLoading).toBe(true);
      expect(optionsOf(1)).toEqual([{ value: 'all', label: ACTIVE_COUNTRY.vocabulary.allLocations }]);
    });

    it('el select de tienda muestra la tienda que viaja al backend (effectiveStore)', async () => {
      service.storeFilter.set(7);
      service.effectiveStore.set(8);
      await render();

      expect(selects()[1].injector.get(NgModel).model).toBe(8);
    });

    it('cada select actualiza su filtro en el estado de la pantalla', () => {
      selects()[0].triggerEventHandler('ngModelChange', 1);
      selects()[1].triggerEventHandler('ngModelChange', 7);
      selects()[2].triggerEventHandler('ngModelChange', 11);
      selects()[3].triggerEventHandler('ngModelChange', 'FAILED');
      selects()[4].triggerEventHandler('ngModelChange', 2);

      expect(service.setSubsidiariaFilter).toHaveBeenCalledWith(1);
      expect(service.setStoreFilter).toHaveBeenCalledWith(7);
      expect(service.setStatusFilter).toHaveBeenCalledWith(11);
      expect(service.setIntegrationFilter).toHaveBeenCalledWith('FAILED');
      expect(service.setTenderMediaFilter).toHaveBeenCalledWith(2);
    });

    it('el rango de fechas actualiza el filtro', () => {
      const range: [Date, Date] = [new Date(2026, 9, 1), new Date(2026, 9, 20)];
      fixture.debugElement.query(By.css('nz-range-picker')).triggerEventHandler('ngModelChange', range);
      expect(service.setDateRange).toHaveBeenCalledWith(range);
    });

    it('la búsqueda envía el texto escrito', async () => {
      const input = el.querySelector<HTMLInputElement>('input[placeholder="Buscar por folio, documento o cliente"]')!;
      input.value = 'Ana';
      input.dispatchEvent(new Event('input'));
      await render();
      expect(service.setSearch).toHaveBeenCalledWith('Ana');
    });

    it('la paginación del servidor cambia página y tamaño', () => {
      const table = fixture.debugElement.query(By.css('nz-table'));
      table.triggerEventHandler('nzPageIndexChange', 3);
      table.triggerEventHandler('nzPageSizeChange', 50);
      expect(service.setPage).toHaveBeenCalledWith(3);
      expect(service.setPageSize).toHaveBeenCalledWith(50);
    });
  });

  describe('Capturas del día', () => {
    it('ya no está en el Dashboard: los folios viven en la Bitácora de captura', async () => {
      await setup();
      expect(buttonByText('Capturas del día')).toBeUndefined();
    });
  });

  describe('Reprocesar', () => {
    it('no se muestra sin el permiso capture_sales, ni el modal', async () => {
      await setup(['view_dashboard', 'export_reports']);
      expect(buttonByText('Reprocesar')).toBeUndefined();
      expect(reprocessModal()).toBeUndefined();
    });

    it('con capture_sales siempre está habilitado, con icono + label', async () => {
      await setup(['view_dashboard', 'capture_sales']);
      const button = buttonByText('Reprocesar')!;
      expect(button.disabled).toBe(false);
      expect(button.firstElementChild?.tagName.toLowerCase()).toBe('svg');
    });

    it('al perder el permiso desaparece', async () => {
      await setup(['capture_sales']);
      permissions.set(['view_dashboard']);
      await render();
      expect(buttonByText('Reprocesar')).toBeUndefined();
    });

    it('abre el modal con el rango y la ubicación de los filtros', async () => {
      await setup(['capture_sales']);
      const range: [Date, Date] = [new Date(2026, 9, 19), new Date(2026, 9, 20)];
      service.dateRange.set(range);
      service.effectiveStore.set(8);
      await render();
      expect(reprocessModal()!.open()).toBe(false);

      buttonByText('Reprocesar')!.click();
      await render();

      expect(reprocessModal()!.open()).toBe(true);
      expect(reprocessModal()!.initialRange()).toEqual(range);
      expect(reprocessModal()!.initialStoreId()).toBe(8);
    });

    it('con "todas las ubicaciones" el modal abre sin ubicación', async () => {
      await setup(['capture_sales']);
      expect(reprocessModal()!.initialStoreId()).toBeNull();
      expect(reprocessModal()!.initialRange()).toBeNull();
    });

    it('sin permiso se ignora la apertura (defensa en profundidad)', async () => {
      await setup(['view_dashboard']);
      const cmp = fixture.componentInstance as unknown as { openReprocess(): void; reprocessOpen(): boolean };
      cmp.openReprocess();
      expect(cmp.reprocessOpen()).toBe(false);
    });
  });

  describe('reproceso en segundo plano', () => {
    beforeEach(() => setup(['view_dashboard']));

    it('sin carga no muestra la tarjeta de avance', () => {
      expect(el.querySelector('app-capture-job-card')).toBeNull();
    });

    it('con una carga muestra la tarjeta de avance', async () => {
      captureJobs.job.set({ jobId: 'job-1', status: 'RUNNING', capturesTotal: 2, capturesDone: 1, problems: [] } as unknown as CaptureJob);
      await render();

      const card = el.querySelector('app-capture-job-card');
      expect(card).not.toBeNull();
      expect(card!.textContent).toContain('Reproceso en curso');
    });

    it('al entrar no recarga la tabla', () => {
      expect(service.reload).not.toHaveBeenCalled();
    });

    it('recarga la tabla cada vez que una carga trae documentos nuevos', async () => {
      captureJobs.newSalesTick.set(1);
      await render();
      expect(service.reload).toHaveBeenCalledTimes(1);

      captureJobs.newSalesTick.set(2);
      await render();
      expect(service.reload).toHaveBeenCalledTimes(2);
    });
  });

  describe('consulta pública del documento (Colombia)', () => {
    const CO = COUNTRY_PROFILES.CO;
    const link = () => document.querySelector<HTMLAnchorElement>('.ant-drawer a.sale-drawer__external');

    beforeEach(() => setup(['view_dashboard'], CO));

    async function openWithCufe(cufe: string | null): Promise<void> {
      service.selectedSale.set(sale(7));
      service.saleDetail.set(saleDetail({ fiscal: { ...saleDetail().fiscal!, cufe } }));
      await render();
    }

    it('con CUFE muestra "Ver documento en la DIAN" en otra pestaña, sin opener ni referrer', async () => {
      await openWithCufe('cufe-abc-123');

      const a = link()!;
      expect(a.textContent?.trim()).toBe('Ver documento en la DIAN');
      expect(a.getAttribute('href')).toBe('https://catalogo-vpfe.dian.gov.co/document/searchqr?documentkey=cufe-abc-123');
      expect(a.getAttribute('target')).toBe('_blank');
      expect(a.getAttribute('rel')).toBe('noopener noreferrer');
      expect(a.getAttribute('aria-label')).toBe('Ver documento en la DIAN (se abre en una pestaña nueva)');
      expect(a.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
    });

    it('codifica el CUFE en la URL', async () => {
      await openWithCufe('a&b=c d');

      expect(link()!.getAttribute('href')).toBe('https://catalogo-vpfe.dian.gov.co/document/searchqr?documentkey=a%26b%3Dc%20d');
    });

    it('sin CUFE no muestra el enlace', async () => {
      await openWithCufe(null);

      expect(link()).toBeNull();
    });
  });

  describe('Exportar', () => {
    let createObjectURL: ReturnType<typeof vi.fn<(blob: Blob) => string>>;
    let revokeObjectURL: ReturnType<typeof vi.fn>;
    let anchorClick: ReturnType<typeof vi.spyOn>;

    beforeEach(() => {
      // jsdom no implementa `URL.createObjectURL`: se simula y se evita la descarga real.
      createObjectURL = vi.fn(() => 'blob:mock');
      revokeObjectURL = vi.fn();
      Object.assign(URL, { createObjectURL, revokeObjectURL });
      anchorClick = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    });

    afterEach(() => {
      Reflect.deleteProperty(URL, 'createObjectURL');
      Reflect.deleteProperty(URL, 'revokeObjectURL');
    });

    it('no se muestra sin el permiso export_reports', async () => {
      await setup(['view_dashboard']);
      expect(buttonByText('Exportar')).toBeUndefined();
    });

    it('sin resultados avisa y no descarga nada', async () => {
      await setup(['export_reports']);
      buttonByText('Exportar')!.click();
      await render();

      expect(service.exportRows).toHaveBeenCalledTimes(1);
      expect(message.info).toHaveBeenCalledWith('No hay ventas que exportar con los filtros actuales.');
      expect(createObjectURL).not.toHaveBeenCalled();
      expect(anchorClick).not.toHaveBeenCalled();
    });

    it('descarga un CSV con BOM UTF-8 y la fecha del día en el nombre', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date(2026, 9, 21, 10, 0));
      await setup(['export_reports']);
      service.exportRows.mockReturnValue(of([sale(1), sale(2, { customer: null })]));

      buttonByText('Exportar')!.click();
      await render();

      expect(createObjectURL).toHaveBeenCalledTimes(1);
      const blob = createObjectURL.mock.calls[0][0];
      expect(blob.type).toBe('text/csv;charset=utf-8;');
      const bytes = new Uint8Array(await blob.arrayBuffer());
      expect(Array.from(bytes.slice(0, 3))).toEqual([0xef, 0xbb, 0xbf]);
      const text = new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes).slice(1);
      const lines = text.split('\n');
      expect(lines).toHaveLength(3);
      expect(lines[0]).toContain(`Hora,${ACTIVE_COUNTRY.vocabulary.location},Cliente`);
      expect(lines[1]).toContain('A-1,Factura,2026-10-20,14:05,Centro,Ana López');

      expect(anchorClick).toHaveBeenCalledTimes(1);
      const anchor = anchorClick.mock.contexts[0] as HTMLAnchorElement;
      expect(anchor.download).toBe('resumen-de-venta_2026-10-21.csv');
      expect(anchor.getAttribute('href')).toBe('blob:mock');
      expect(revokeObjectURL).toHaveBeenCalledWith('blob:mock');
    });

    it('mientras exporta ignora clics repetidos y muestra el botón en carga', async () => {
      await setup(['export_reports']);
      const response = new Subject<SaleListItem[]>();
      service.exportRows.mockReturnValue(response);

      buttonByText('Exportar')!.click();
      await render();
      expect(buttonByText('Exportar')!.classList).toContain('ant-btn-loading');

      buttonByText('Exportar')!.click();
      expect(service.exportRows).toHaveBeenCalledTimes(1);

      response.next([]);
      response.complete();
      await render();
      expect(buttonByText('Exportar')!.classList).not.toContain('ant-btn-loading');
    });

    it('si falla la exportación libera el botón', async () => {
      await setup(['export_reports']);
      service.exportRows.mockReturnValue(throwError(() => new Error('500')));

      buttonByText('Exportar')!.click();
      await render();

      expect(buttonByText('Exportar')!.classList).not.toContain('ant-btn-loading');
      expect(createObjectURL).not.toHaveBeenCalled();
      buttonByText('Exportar')!.click();
      expect(service.exportRows).toHaveBeenCalledTimes(2);
    });
  });
});
