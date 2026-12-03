import { formatNumber } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { DebugElement, LOCALE_ID, WritableSignal, getDebugNode, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNzDateFnsAdapter } from 'ng-zorro-antd/core/time';
import { es_ES, provideNzI18n } from 'ng-zorro-antd/i18n';
import { NzMessageService } from 'ng-zorro-antd/message';
import { Router, provideRouter } from '@angular/router';
import { Observable, Subject, of, throwError } from 'rxjs';
import { AccessControlService } from '../../core/auth/access-control.service';
import { ACTIVE_COUNTRY, provideCountry } from '../../core/country/active-country';
import { CatalogService } from '../../core/services/catalog.service';
import { OrganizationCatalogService, UbicacionCatalogEntry } from '../../core/services/organization-catalog.service';
import { CatalogEntry } from '../../shared/models/catalog-entry.model';
import { SalesCatalogService } from '../sales-dashboard/data/sales-catalog.service';
import { BankCatalogService, BankOption } from './data/bank-catalog.service';
import {
  ReconciliationApiService,
  ReconciliationDto,
  ReconciliationListPage,
} from './data/reconciliation-api.service';
import { ReconciliationRun } from './data/reconciliation-run.model';
import { ReconciliationRunsStore } from './data/reconciliation-runs.store';
import { UnreconcileService } from './data/unreconcile.service';
import { ReconciliationDashboard } from './reconciliation-dashboard';

// `localStorage` en memoria: aísla el store (en Node 26 el global puede no funcionar).
function memoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (key: string) => data.get(key) ?? null,
    key: (index: number) => [...data.keys()][index] ?? null,
    removeItem: (key: string) => void data.delete(key),
    setItem: (key: string, value: string) => void data.set(key, String(value)),
  };
}

function dto(id: number, overrides: Partial<ReconciliationDto> = {}): ReconciliationDto {
  return {
    id,
    createdAt: '2026-10-01',
    company: { id: 1, name: 'Cóctel del Mar' },
    store: { id: 12, name: 'Centro' },
    periodStart: '2026-09-01',
    periodEnd: '2026-09-15',
    status: { id: 1, code: 'por_conciliar', description: 'Por conciliar' },
    comments: null,
    salesCount: 1234,
    ...overrides,
  };
}

const PAGE: ReconciliationListPage = {
  data: [
    dto(7, { comments: 'En espera del extracto bancario.' }),
    dto(3, { status: { id: 2, code: 'conciliado', description: 'Conciliado' }, salesCount: 0 }),
  ],
  total: 2,
  page: 1,
  pageSize: 10,
};

const COMPANIES: CatalogEntry[] = [
  { id: 1, nombre: 'Cóctel del Mar' },
  { id: 2, nombre: 'Otra Empresa' },
];

// Tiendas de la sesión: la 12 pertenece a la empresa 1 y la 13 no aparece en la relación cargada.
const SESSION_STORES: CatalogEntry[] = [
  { id: 10, nombre: 'Chapinero' },
  { id: 11, nombre: 'Usaquén' },
  { id: 12, nombre: 'Centro' },
  { id: 13, nombre: 'Sin relación' },
];

// Catálogo de `GET /reconciliations/banks` para el select "Banco o canal".
const BANKS: BankOption[] = [
  { id: 1, code: 'BANCOLOMBIA', name: 'Bancolombia' },
  { id: 2, code: 'RAPPI', name: 'Rappi' },
];

const RELATION: UbicacionCatalogEntry[] = [
  { id: 10, nombre: 'Chapinero', subsidiariaId: 1 },
  { id: 11, nombre: 'Usaquén', subsidiariaId: 2 },
  { id: 12, nombre: 'Centro', subsidiariaId: 1 },
  { id: 99, nombre: 'Fuera de la sesión', subsidiariaId: 1 },
];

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

interface Internals {
  companyOptions(): { value: number; label: string }[];
  storeOptions(): { value: number; label: string }[];
  newModalOpen(): boolean;
  newCompanyId: WritableSignal<number | null>;
  newStoreId: WritableSignal<number | null>;
  newPeriod: WritableSignal<[Date, Date] | null>;
  newBankCode: WritableSignal<string | null>;
  creating(): boolean;
  canStart(): boolean;
  openNewModal(): void;
  closeNewModal(): void;
  onCompanyChange(id: number | null): void;
  onNewPeriodChange(value: [Date, Date] | null): void;
  startReconciliation(): void;
  onDesconciliarClick(run: ReconciliationRun): void;
  unreconciling(): ReconciliationRun | null;
  onUnreconcileConfirmed(reason: string): void;
  onRetryReversal(run: ReconciliationRun): void;
}

const norm = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, ' ').trim();

describe('ReconciliationDashboard · modal "Nueva conciliación"', () => {
  let fixture: ComponentFixture<ReconciliationDashboard>;
  let cmp: Internals;
  let organizationStores: WritableSignal<readonly UbicacionCatalogEntry[]>;
  let relationReady: WritableSignal<boolean>;
  let relationLoading: WritableSignal<boolean>;
  let ensureLoaded: ReturnType<typeof vi.fn>;
  let permissions: string[];
  let api: { list: ReturnType<typeof vi.fn>; create: ReturnType<typeof vi.fn> };
  let listResponse: () => Observable<ReconciliationListPage>;
  let message: { success: ReturnType<typeof vi.fn>; info: ReturnType<typeof vi.fn>; create: ReturnType<typeof vi.fn> };
  let unreconcile: { request: ReturnType<typeof vi.fn>; retry: ReturnType<typeof vi.fn> };
  let banks: WritableSignal<readonly BankOption[]>;
  let banksLoading: WritableSignal<boolean>;
  let ensureBanks: ReturnType<typeof vi.fn>;

  // TestBed y componente con los dobles actuales (permisos, respuesta de la lista).
  async function mount(): Promise<void> {
    await TestBed.configureTestingModule({
      imports: [ReconciliationDashboard],
      providers: [
        provideRouter([]),
        provideCountry(ACTIVE_COUNTRY),
        provideNzI18n(es_ES),
        provideNzDateFnsAdapter(),
        {
          provide: CatalogService,
          useValue: {
            subsidiarias: signal(COMPANIES),
            ubicaciones: signal(SESSION_STORES),
            findSubsidiaria: (id: number | null) => COMPANIES.find((c) => c.id === id) ?? null,
            findUbicacion: (id: number | null) => SESSION_STORES.find((s) => s.id === id) ?? null,
          },
        },
        {
          provide: OrganizationCatalogService,
          useValue: organizationDouble(organizationStores, relationReady, relationLoading, ensureLoaded),
        },
        { provide: AccessControlService, useValue: { hasPermission: (key: string) => permissions.includes(key) } },
        { provide: ReconciliationApiService, useValue: api },
        { provide: SalesCatalogService, useValue: { reconciliationStatuses: signal([]), ensureLoaded: vi.fn() } },
        { provide: NzMessageService, useValue: message },
        { provide: UnreconcileService, useValue: unreconcile },
        {
          provide: BankCatalogService,
          useValue: { banks: banks.asReadonly(), loading: banksLoading.asReadonly(), ensureLoaded: ensureBanks },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(ReconciliationDashboard);
    cmp = fixture.componentInstance as unknown as Internals;
    await settle();
  }

  // Deja que el resource de la lista publique su valor y repinta.
  async function settle(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  const buttonLabels = () =>
    Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('button')).map((b) => b.textContent?.trim());

  beforeEach(async () => {
    organizationStores = signal<readonly UbicacionCatalogEntry[]>(RELATION);
    relationReady = signal(true);
    relationLoading = signal(false);
    ensureLoaded = vi.fn();
    permissions = ['create_reconciliation', 'import_settlements', 'match_reconciliation'];
    listResponse = () => of(PAGE);
    api = { list: vi.fn(() => listResponse()), create: vi.fn() };
    message = { success: vi.fn(), info: vi.fn(), create: vi.fn() };
    unreconcile = { request: vi.fn(), retry: vi.fn() };
    banks = signal<readonly BankOption[]>(BANKS);
    banksLoading = signal(false);
    ensureBanks = vi.fn();

    await mount();
  });

  const period = (): [Date, Date] => [new Date(2026, 8, 1), new Date(2026, 8, 15)];
  const labels = () => cmp.storeOptions().map((o) => o.label);

  it('las empresas salen de las subsidiarias de la sesión', () => {
    expect(cmp.companyOptions()).toEqual([
      { value: 1, label: 'Cóctel del Mar' },
      { value: 2, label: 'Otra Empresa' },
    ]);
  });

  describe('storeOptions', () => {
    it('sin empresa elegida está vacío', () => {
      expect(cmp.newCompanyId()).toBeNull();
      expect(cmp.storeOptions()).toEqual([]);
    });

    it('con la relación cargada filtra las tiendas de la sesión por la empresa elegida', () => {
      cmp.onCompanyChange(1);

      expect(cmp.storeOptions()).toEqual([
        { value: 10, label: 'Chapinero' },
        { value: 12, label: 'Centro' },
      ]);

      cmp.onCompanyChange(2);

      expect(cmp.storeOptions()).toEqual([{ value: 11, label: 'Usaquén' }]);
    });

    it('no ofrece tiendas que están en la relación pero no en la sesión', () => {
      cmp.onCompanyChange(1);

      expect(labels()).not.toContain('Fuera de la sesión');
    });

    it('con la relación cargada excluye las tiendas de la sesión que no figuran en ella', () => {
      cmp.onCompanyChange(1);
      cmp.onCompanyChange(2);

      expect(labels()).not.toContain('Sin relación');
    });

    it('una empresa sin tiendas en la relación deja la lista vacía', () => {
      organizationStores.set([{ id: 10, nombre: 'Chapinero', subsidiariaId: 1 }]);
      cmp.onCompanyChange(2);

      expect(cmp.storeOptions()).toEqual([]);
    });

    it('mientras la relación carga no ofrece ninguna tienda (tampoco las de otras empresas)', () => {
      organizationStores.set([]);
      relationReady.set(false);
      relationLoading.set(true);

      cmp.onCompanyChange(1);

      expect(cmp.storeOptions()).toEqual([]);
    });

    it('sin relación cargada y sin empresa sigue vacío', () => {
      organizationStores.set([]);
      relationReady.set(false);

      expect(cmp.storeOptions()).toEqual([]);
    });

    it('reacciona cuando la relación termina de cargar', () => {
      organizationStores.set([]);
      relationReady.set(false);
      cmp.onCompanyChange(1);
      expect(labels()).toEqual([]);

      organizationStores.set(RELATION);
      relationReady.set(true);

      expect(labels()).toEqual(['Chapinero', 'Centro']);
    });

    it('si la relación llegó vacía, una empresa no ofrece tiendas', () => {
      organizationStores.set([]);

      cmp.onCompanyChange(1);

      expect(cmp.storeOptions()).toEqual([]);
    });
  });

  describe('onCompanyChange', () => {
    it('guarda la empresa elegida', () => {
      cmp.onCompanyChange(2);

      expect(cmp.newCompanyId()).toBe(2);
    });

    it('descarta la tienda elegida al cambiar de empresa', () => {
      cmp.onCompanyChange(1);
      cmp.newStoreId.set(10);

      cmp.onCompanyChange(2);

      expect(cmp.newStoreId()).toBeNull();
    });

    it('descarta la tienda también al volver a elegir la misma empresa', () => {
      cmp.onCompanyChange(1);
      cmp.newStoreId.set(10);

      cmp.onCompanyChange(1);

      expect(cmp.newStoreId()).toBeNull();
    });

    it('limpiar la empresa (null) vacía las tiendas y descarta la tienda', () => {
      cmp.onCompanyChange(1);
      cmp.newStoreId.set(10);

      cmp.onCompanyChange(null);

      expect(cmp.newCompanyId()).toBeNull();
      expect(cmp.newStoreId()).toBeNull();
      expect(cmp.storeOptions()).toEqual([]);
    });
  });

  describe('canStart', () => {
    it('requiere empresa, tienda, periodo y banco', () => {
      expect(cmp.canStart()).toBe(false);

      cmp.onCompanyChange(1);
      expect(cmp.canStart()).toBe(false);

      cmp.newStoreId.set(10);
      expect(cmp.canStart()).toBe(false);

      cmp.onNewPeriodChange(period());
      expect(cmp.canStart()).toBe(false);

      cmp.newBankCode.set('BANCOLOMBIA');
      expect(cmp.canStart()).toBe(true);
    });

    it('quitar el banco vuelve a bloquear el inicio', () => {
      cmp.onCompanyChange(1);
      cmp.newStoreId.set(10);
      cmp.onNewPeriodChange(period());
      cmp.newBankCode.set('BANCOLOMBIA');

      cmp.newBankCode.set(null);

      expect(cmp.canStart()).toBe(false);
    });

    it('sin periodo no se puede iniciar aunque haya empresa y tienda', () => {
      cmp.onCompanyChange(1);
      cmp.newStoreId.set(10);

      expect(cmp.canStart()).toBe(false);
    });

    it('cambiar de empresa vuelve a bloquear el inicio hasta elegir otra tienda', () => {
      cmp.onCompanyChange(1);
      cmp.newStoreId.set(10);
      cmp.onNewPeriodChange(period());
      cmp.newBankCode.set('BANCOLOMBIA');
      expect(cmp.canStart()).toBe(true);

      cmp.onCompanyChange(2);

      expect(cmp.canStart()).toBe(false);
    });

    it('la "x" del range-picker (huecos) deja el periodo en null', () => {
      cmp.onNewPeriodChange(period());
      cmp.onNewPeriodChange([undefined, undefined] as unknown as [Date, Date]);

      expect(cmp.newPeriod()).toBeNull();
    });
  });

  describe('abrir y cerrar', () => {
    it('al abrir pide la relación de tiendas y el catálogo de bancos, y abre el modal', () => {
      expect(ensureLoaded).not.toHaveBeenCalled();
      expect(ensureBanks).not.toHaveBeenCalled();

      cmp.openNewModal();

      expect(ensureLoaded).toHaveBeenCalledTimes(1);
      expect(ensureBanks).toHaveBeenCalledTimes(1);
      expect(cmp.newModalOpen()).toBe(true);
    });

    it('cada apertura vuelve a llamar a ensureLoaded (reintenta si falló)', () => {
      cmp.openNewModal();
      cmp.closeNewModal();
      cmp.openNewModal();

      expect(ensureLoaded).toHaveBeenCalledTimes(2);
    });

    it('el botón "Nueva conciliación" abre el modal si hay permiso', () => {
      const trigger = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Nueva conciliación'),
      );

      trigger!.click();

      expect(ensureLoaded).toHaveBeenCalledTimes(1);
      expect(cmp.newModalOpen()).toBe(true);
    });

    it('sin el permiso create_reconciliation no hay botón para abrirlo, aunque tenga import_settlements', async () => {
      TestBed.resetTestingModule();
      permissions = ['import_settlements'];

      await mount();

      expect(buttonLabels()).not.toContain('Nueva conciliación');
    });

    it('con create_reconciliation hay botón aunque no tenga import_settlements', async () => {
      TestBed.resetTestingModule();
      permissions = ['create_reconciliation'];

      await mount();

      expect(buttonLabels()).toContain('Nueva conciliación');
    });

    it('cerrar descarta empresa, tienda, periodo y banco', () => {
      cmp.openNewModal();
      cmp.onCompanyChange(1);
      cmp.newStoreId.set(10);
      cmp.onNewPeriodChange(period());
      cmp.newBankCode.set('RAPPI');

      cmp.closeNewModal();

      expect(cmp.newModalOpen()).toBe(false);
      expect(cmp.newCompanyId()).toBeNull();
      expect(cmp.newStoreId()).toBeNull();
      expect(cmp.newPeriod()).toBeNull();
      expect(cmp.newBankCode()).toBeNull();
      expect(cmp.storeOptions()).toEqual([]);
    });

    it('el modal pide Empresa, Tienda, Banco o canal y Periodo, sin comentarios', () => {
      cmp.openNewModal();
      fixture.detectChanges();

      const fieldLabels = Array.from(document.body.querySelectorAll('.new-reco__label')).map((l) => l.textContent?.trim());
      expect(fieldLabels).toEqual(['Empresa', 'Tienda', 'Banco o canal', 'Periodo']);
      expect(document.body.querySelector('label[for="new-reco-bank"]')).not.toBeNull();
      expect(document.body.querySelector('nz-select#new-reco-bank')).not.toBeNull();
      expect(document.body.querySelector('#new-reco-comments')).toBeNull();

      cmp.closeNewModal();
      fixture.detectChanges();
    });
  });

  describe('select de tienda', () => {
    const storeSelect = () => document.body.querySelector<HTMLElement>('#new-reco-store');

    it('está deshabilitado sin empresa y se habilita al elegirla', () => {
      cmp.openNewModal();
      fixture.detectChanges();

      expect(storeSelect()).not.toBeNull();
      expect(storeSelect()!.classList.contains('ant-select-disabled')).toBe(true);
      expect(storeSelect()!.textContent).toContain('Selecciona primero una empresa');

      cmp.onCompanyChange(1);
      fixture.detectChanges();

      expect(storeSelect()!.classList.contains('ant-select-disabled')).toBe(false);
      expect(storeSelect()!.textContent).toContain('Selecciona una tienda');
    });

    it('volver a limpiar la empresa lo bloquea otra vez', () => {
      cmp.openNewModal();
      cmp.onCompanyChange(1);
      fixture.detectChanges();

      cmp.onCompanyChange(null);
      fixture.detectChanges();

      expect(storeSelect()!.classList.contains('ant-select-disabled')).toBe(true);
    });

    it('con empresa y la relación en camino muestra que está cargando', () => {
      relationReady.set(false);
      relationLoading.set(true);
      cmp.openNewModal();
      fixture.detectChanges();
      expect(storeSelect()!.querySelector('.anticon-loading')).toBeNull();

      cmp.onCompanyChange(1);
      fixture.detectChanges();

      expect(storeSelect()!.querySelector('.anticon-loading')).not.toBeNull();
      expect(cmp.storeOptions()).toEqual([]);
    });

    it('sin carga en vuelo no muestra el indicador', () => {
      cmp.openNewModal();
      cmp.onCompanyChange(1);
      fixture.detectChanges();

      expect(storeSelect()!.querySelector('.anticon-loading')).toBeNull();
    });

    afterEach(() => {
      cmp.closeNewModal();
      fixture.detectChanges();
    });
  });

  describe('select de banco o canal', () => {
    const bankSelect = () => document.body.querySelector<HTMLElement>('nz-select#new-reco-bank')!;

    function open(): void {
      cmp.openNewModal();
      fixture.detectChanges();
    }

    it('muestra su placeholder sin banco elegido', () => {
      open();

      expect(bankSelect().textContent).toContain('Selecciona el banco o canal del reporte');
      expect(cmp.newBankCode()).toBeNull();
    });

    it('las opciones salen del catálogo de bancos', async () => {
      open();

      bankSelect().querySelector<HTMLElement>('.ant-select-selector')!.click();
      await settle();

      const options = Array.from(document.body.querySelectorAll('.ant-select-item-option')).map((o) => norm(o.textContent));
      expect(options).toEqual(['Bancolombia', 'Rappi']);
    });

    it('mientras carga el catálogo el select muestra que está cargando', () => {
      banksLoading.set(true);
      open();

      expect(bankSelect().querySelector('.anticon-loading')).not.toBeNull();
    });

    it('elegir un banco lo guarda y, con lo demás, habilita el inicio', () => {
      open();
      cmp.onCompanyChange(1);
      cmp.newStoreId.set(10);
      cmp.onNewPeriodChange(period());

      // El modal vive en el overlay, fuera del árbol del fixture.
      (getDebugNode(bankSelect()) as DebugElement).triggerEventHandler('ngModelChange', 'RAPPI');

      expect(cmp.newBankCode()).toBe('RAPPI');
      expect(cmp.canStart()).toBe(true);
    });

    afterEach(() => {
      cmp.closeNewModal();
      fixture.detectChanges();
    });
  });

  describe('startReconciliation', () => {
    let navigate: ReturnType<typeof vi.spyOn>;

    beforeEach(() => {
      navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    });

    it('no hace nada si falta empresa, tienda o periodo', () => {
      cmp.onCompanyChange(1);
      cmp.newStoreId.set(10);

      cmp.startReconciliation();

      expect(navigate).not.toHaveBeenCalled();
    });

    // Modal con empresa 1, tienda 12 y el periodo del 1 al 15 de septiembre.
    function fillForm(): void {
      cmp.openNewModal();
      cmp.onCompanyChange(1);
      cmp.newStoreId.set(12);
      cmp.onNewPeriodChange(period());
      cmp.newBankCode.set('RAPPI');
    }

    it('no llama al backend si falta el banco', () => {
      fillForm();
      cmp.newBankCode.set(null);

      cmp.startReconciliation();

      expect(api.create).not.toHaveBeenCalled();
      expect(navigate).not.toHaveBeenCalled();
    });

    it('no llama al backend si falta el periodo', () => {
      cmp.onCompanyChange(1);
      cmp.newStoreId.set(10);

      cmp.startReconciliation();

      expect(api.create).not.toHaveBeenCalled();
    });

    it('manda POST con la tienda, el periodo en yyyy-MM-dd y el banco (sin comments)', () => {
      api.create.mockReturnValue(of(dto(50)));
      fillForm();

      cmp.startReconciliation();

      expect(api.create).toHaveBeenCalledExactlyOnceWith({ store: 12, periodStart: '2026-09-01', periodEnd: '2026-09-15', bank: 'RAPPI' });
    });

    it('en éxito guarda la conciliación creada en el store para el proceso', () => {
      api.create.mockReturnValue(of(dto(50)));
      fillForm();

      cmp.startReconciliation();

      expect(TestBed.inject(ReconciliationRunsStore).find('50')).toMatchObject({ id: '50', code: 'CON-0050' });
    });

    it('en éxito cierra el modal, recarga la tabla, avisa y navega al proceso', async () => {
      api.create.mockReturnValue(of(dto(50, { salesCount: 3 })));
      fillForm();
      const listCalls = api.list.mock.calls.length;

      cmp.startReconciliation();
      await settle();

      expect(cmp.newModalOpen()).toBe(false);
      expect(cmp.newCompanyId()).toBeNull();
      expect(cmp.newStoreId()).toBeNull();
      expect(cmp.creating()).toBe(false);
      expect(api.list.mock.calls.length).toBe(listCalls + 1);
      expect(message.success).toHaveBeenCalledWith('Conciliación CON-0050 creada con 3 ventas.');
      expect(cmp.newBankCode()).toBeNull();
      expect(navigate).toHaveBeenCalledExactlyOnceWith(['/conciliacion', '50', 'proceso'], { queryParams: { bank: 'RAPPI' } });
    });

    it('con una sola venta usa el singular', () => {
      api.create.mockReturnValue(of(dto(51, { salesCount: 1 })));
      fillForm();

      cmp.startReconciliation();

      expect(message.success).toHaveBeenCalledWith('Conciliación CON-0051 creada con 1 venta.');
    });

    it('el aviso usa el código que manda el backend', () => {
      api.create.mockReturnValue(of(dto(52, { code: 'CON-0099', salesCount: 2 })));
      fillForm();

      cmp.startReconciliation();

      expect(message.success).toHaveBeenCalledWith('Conciliación CON-0099 creada con 2 ventas.');
    });

    it('sin import_settlements crea y avisa, pero se queda en la tabla', () => {
      permissions = ['create_reconciliation'];
      api.create.mockReturnValue(of(dto(50)));
      fillForm();

      cmp.startReconciliation();

      expect(message.success).toHaveBeenCalledTimes(1);
      expect(cmp.newModalOpen()).toBe(false);
      expect(navigate).not.toHaveBeenCalled();
    });

    it('con import_settlements pero sin match_reconciliation crea y se queda en la tabla', () => {
      permissions = ['create_reconciliation', 'import_settlements'];
      api.create.mockReturnValue(of(dto(50)));
      fillForm();

      cmp.startReconciliation();

      expect(message.success).toHaveBeenCalledTimes(1);
      expect(navigate).not.toHaveBeenCalled();
    });

    it('mientras espera al backend está "creando": no se puede iniciar otra vez ni cerrar el modal', () => {
      const pending = new Subject<ReconciliationDto>();
      api.create.mockReturnValue(pending);
      fillForm();

      cmp.startReconciliation();

      expect(cmp.creating()).toBe(true);
      expect(cmp.canStart()).toBe(false);
      cmp.startReconciliation();
      expect(api.create).toHaveBeenCalledTimes(1);
      cmp.closeNewModal();
      expect(cmp.newModalOpen()).toBe(true);

      pending.next(dto(50));
      pending.complete();

      expect(cmp.creating()).toBe(false);
      expect(cmp.newModalOpen()).toBe(false);
    });

    it('un 409 muestra la advertencia del backend y deja el modal abierto con los datos', () => {
      api.create.mockReturnValue(
        throwError(() => new HttpErrorResponse({ status: 409, error: { detail: 'No hay ventas en el periodo.' } })),
      );
      fillForm();
      const listCalls = api.list.mock.calls.length;

      cmp.startReconciliation();

      expect(message.create).toHaveBeenCalledWith('warning', 'No hay ventas en el periodo.', { nzDuration: 8000 });
      expect(message.success).not.toHaveBeenCalled();
      expect(cmp.creating()).toBe(false);
      expect(cmp.newModalOpen()).toBe(true);
      expect(cmp.newStoreId()).toBe(12);
      expect(cmp.canStart()).toBe(true);
      expect(api.list.mock.calls.length).toBe(listCalls);
      expect(navigate).not.toHaveBeenCalled();
    });

    it('un error sin detalle muestra el error genérico', () => {
      api.create.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 500 })));
      fillForm();

      cmp.startReconciliation();

      expect(message.create).toHaveBeenCalledWith('error', 'No se pudo crear la conciliación. Intenta de nuevo.', {
        nzDuration: 8000,
      });
      expect(cmp.newModalOpen()).toBe(true);
    });
  });

  describe('Desconciliar', () => {
    const run = (overrides: Partial<ReconciliationRun> = {}): ReconciliationRun => ({
      id: '3',
      code: 'CON-0003',
      createdAt: '2026-10-01',
      companyName: 'Cóctel del Mar',
      storeName: 'Centro',
      periodStart: '2026-09-01',
      periodEnd: '2026-09-15',
      status: 'conciliado',
      comments: '',
      salesCount: 0,
      ...overrides,
    });
    const modalIntro = () => norm(document.body.querySelector('.unreconcile__intro')?.textContent);

    it('abre el modal de motivo nombrando la conciliación por su código, tienda y periodo', async () => {
      cmp.onDesconciliarClick(run());
      await settle();

      expect(cmp.unreconciling()).toEqual(run());
      expect(modalIntro()).toContain('Se pedirá revertir la conciliación CON-0003 de Centro (01/09/2026 – 15/09/2026).');
    });

    it('al confirmar pide la reversión con el motivo, cierra el modal y avisa con su código', () => {
      cmp.onDesconciliarClick(run());

      cmp.onUnreconcileConfirmed('Depósito duplicado en el banco');

      expect(unreconcile.request).toHaveBeenCalledExactlyOnceWith('3', 'Depósito duplicado en el banco');
      expect(cmp.unreconciling()).toBeNull();
      expect(message.info).toHaveBeenCalledWith(
        'Se solicitó desconciliar CON-0003. Queda en "Desconciliación pendiente" mientras se revierte.',
      );
    });

    it('confirmar sin modal abierto no pide nada', () => {
      cmp.onUnreconcileConfirmed('Motivo suficiente aquí');

      expect(unreconcile.request).not.toHaveBeenCalled();
    });

    it('una conciliación que no está conciliada no abre el modal', () => {
      cmp.onDesconciliarClick(run({ status: 'pendiente' }));
      cmp.onDesconciliarClick(run({ status: 'error_reversion' }));

      expect(cmp.unreconciling()).toBeNull();
    });

    it('"Reintentar reversión" solo reintenta tras un error de reversión', () => {
      cmp.onRetryReversal(run({ status: 'conciliado' }));
      expect(unreconcile.retry).not.toHaveBeenCalled();

      cmp.onRetryReversal(run({ status: 'error_reversion' }));

      expect(unreconcile.retry).toHaveBeenCalledExactlyOnceWith('3');
      expect(message.info).toHaveBeenCalledWith('Se reintenta la reversión de CON-0003.');
    });
  });
});

describe('ReconciliationDashboard · tabla', () => {
  let fixture: ComponentFixture<ReconciliationDashboard>;
  let api: { list: ReturnType<typeof vi.fn>; create: ReturnType<typeof vi.fn> };
  let listResponse: () => Observable<ReconciliationListPage>;

  async function settle(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  beforeEach(async () => {
    listResponse = () => of(PAGE);
    api = { list: vi.fn(() => listResponse()), create: vi.fn() };

    await TestBed.configureTestingModule({
      imports: [ReconciliationDashboard],
      providers: [
        provideRouter([]),
        provideCountry(ACTIVE_COUNTRY),
        provideNzI18n(es_ES),
        provideNzDateFnsAdapter(),
        { provide: CatalogService, useValue: { subsidiarias: signal(COMPANIES), ubicaciones: signal(SESSION_STORES) } },
        {
          provide: OrganizationCatalogService,
          useValue: organizationDouble(signal([]), signal(false), signal(false), vi.fn()),
        },
        { provide: AccessControlService, useValue: { hasPermission: () => true } },
        { provide: ReconciliationApiService, useValue: api },
        { provide: SalesCatalogService, useValue: { reconciliationStatuses: signal([]), ensureLoaded: vi.fn() } },
        { provide: NzMessageService, useValue: { success: vi.fn(), info: vi.fn(), create: vi.fn() } },
        { provide: UnreconcileService, useValue: { request: vi.fn(), retry: vi.fn() } },
        { provide: BankCatalogService, useValue: { banks: signal(BANKS), loading: signal(false), ensureLoaded: vi.fn() } },
      ],
    }).compileComponents();
  });

  async function render(): Promise<HTMLElement> {
    fixture = TestBed.createComponent(ReconciliationDashboard);
    await settle();
    return fixture.nativeElement as HTMLElement;
  }

  const headers = (el: HTMLElement) => Array.from(el.querySelectorAll('thead th')).map((th) => th.textContent!.trim());
  const rows = (el: HTMLElement) => Array.from(el.querySelectorAll<HTMLTableRowElement>('tbody tr.clickable-row'));
  const reintentar = (el: HTMLElement) =>
    Array.from(el.querySelectorAll('button')).find((b) => b.textContent?.includes('Reintentar'));

  it('pide la primera página de 10 al abrir', async () => {
    await render();

    expect(api.list).toHaveBeenCalledWith({ page: 1, pageSize: 10 });
  });

  it('pinta una fila por conciliación con la columna "Ventas"', async () => {
    const el = await render();

    expect(headers(el)).toContain('Ventas');
    expect(rows(el)).toHaveLength(2);
    const ventasIndex = headers(el).indexOf('Ventas');
    const ventas = rows(el).map((tr) => tr.querySelectorAll('td')[ventasIndex].textContent!.trim());
    expect(ventas).toEqual([formatCount(1234), '0']);
  });

  it('muestra los comentarios o un guion si no hay', async () => {
    const el = await render();

    expect(rows(el)[0].textContent).toContain('En espera del extracto bancario.');
    const comentariosIndex = headers(el).indexOf('Comentarios');
    expect(rows(el)[1].querySelectorAll('td')[comentariosIndex].textContent!.trim()).toBe('—');
  });

  it('si la carga va bien no ofrece "Reintentar"', async () => {
    const el = await render();

    expect(reintentar(el)).toBeUndefined();
  });

  it('si la carga falla ofrece "Reintentar", que vuelve a pedir la lista', async () => {
    listResponse = () => throwError(() => new HttpErrorResponse({ status: 500 }));
    const el = await render();

    expect(el.textContent).toContain('No se pudieron cargar las conciliaciones.');
    expect(reintentar(el)).toBeDefined();

    listResponse = () => of(PAGE);
    reintentar(el)!.click();
    await settle();

    expect(api.list).toHaveBeenCalledTimes(2);
    expect(reintentar(el)).toBeUndefined();
    expect(rows(el)).toHaveLength(2);
  });

  describe('acciones según el estado de la desconciliación', () => {
    // El store persiste en localStorage: uno en memoria por prueba.
    beforeEach(() => vi.stubGlobal('localStorage', memoryStorage()));
    afterEach(() => vi.unstubAllGlobals());

    const actions = (tr: HTMLElement) =>
      Array.from(tr.querySelectorAll('button[aria-label]')).map((b) => b.getAttribute('aria-label'));

    it('una conciliada ofrece "Desconciliar" y no "Reintentar reversión"', async () => {
      const el = await render();

      expect(actions(rows(el)[1])).toContain('Desconciliar');
      expect(actions(rows(el)[1])).not.toContain('Reintentar reversión');
    });

    it('con error de reversión la fila ofrece "Reintentar reversión" y no "Desconciliar"', async () => {
      const store = TestBed.inject(ReconciliationRunsStore);
      store.requestUnreconcile('3', 'Motivo', 'Ana');
      store.failUnreconcile('3', 'Timeout');
      const el = await render();

      expect(rows(el)[1].textContent).toContain('Error de reversión');
      expect(actions(rows(el)[1])).toContain('Reintentar reversión');
      expect(actions(rows(el)[1])).not.toContain('Desconciliar');
    });
  });
});

// Mismo formato que el pipe `number` con el LOCALE_ID del TestBed.
function formatCount(value: number): string {
  return formatNumber(value, TestBed.inject(LOCALE_ID));
}
