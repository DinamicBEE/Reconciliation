import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { ApplicationRef, WritableSignal, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AccessControlService } from '../../../core/auth/access-control.service';
import { AuthService } from '../../../core/auth/auth.service';
import { IntegrationStatus } from './sales-api.service';
import { ReconciliationStatusOption, SalesCatalogService, TenderMediaOption } from './sales-catalog.service';

const TENDER_MEDIA_URL = '/sales/catalogs/tender-media';
const STATUSES_URL = '/sales/catalogs/reconciliation-statuses';
const INTEGRATION_URL = '/sales/catalogs/integration-statuses';

const TENDER_MEDIA: TenderMediaOption[] = [
  { id: 1, code: 'EF', description: 'Efectivo', pendingReview: false },
  { id: 2, code: 'RAPPI', description: 'Rappi', pendingReview: true },
];

const STATUSES: ReconciliationStatusOption[] = [
  { id: 10, code: 'PENDING', description: 'Pendiente' },
  { id: 11, code: 'RECONCILED', description: 'Conciliado' },
];

const INTEGRATION: IntegrationStatus[] = [
  { code: 'POSTED', description: 'Contabilizada' },
  { code: 'EXCLUDED', description: 'Excluida' },
];

describe('SalesCatalogService', () => {
  let httpMock: HttpTestingController;
  let authenticated: WritableSignal<boolean>;
  let permissions: WritableSignal<string[]>;

  function setup(options: { authenticated?: boolean; permissions?: string[] } = {}): SalesCatalogService {
    authenticated = signal(options.authenticated ?? true);
    permissions = signal(options.permissions ?? ['view_dashboard']);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: { isAuthenticated: authenticated, currentUser: signal(null) } },
        {
          provide: AccessControlService,
          useValue: { hasPermission: (key: string) => authenticated() && permissions().includes(key) },
        },
      ],
    });
    httpMock = TestBed.inject(HttpTestingController);
    const service = TestBed.inject(SalesCatalogService);
    TestBed.tick();
    return service;
  }

  // El resource publica la respuesta en una microtarea: tras `flush` hay que
  // esperar a que la app quede estable (ya sin peticiones en vuelo).
  async function settle(): Promise<void> {
    TestBed.tick();
    await TestBed.inject(ApplicationRef).whenStable();
  }

  function ensureLoaded(service: SalesCatalogService): void {
    service.ensureLoaded();
    TestBed.tick();
  }

  function expectGet(url: string): TestRequest {
    const req = httpMock.expectOne(url);
    expect(req.request.method).toBe('GET');
    return req;
  }

  async function loadAll(service: SalesCatalogService): Promise<void> {
    ensureLoaded(service);
    expectGet(TENDER_MEDIA_URL).flush(TENDER_MEDIA);
    expectGet(STATUSES_URL).flush(STATUSES);
    expectGet(INTEGRATION_URL).flush(INTEGRATION);
    await settle();
  }

  afterEach(() => {
    httpMock.verify();
  });

  describe('antes de ensureLoaded', () => {
    it('no pide nada y expone listas vacías', () => {
      const service = setup();
      httpMock.expectNone(TENDER_MEDIA_URL);
      httpMock.expectNone(STATUSES_URL);
      httpMock.expectNone(INTEGRATION_URL);
      expect(service.tenderMedia()).toEqual([]);
      expect(service.reconciliationStatuses()).toEqual([]);
      expect(service.loading()).toBe(false);
      expect(service.loadFailed()).toBe(false);
    });
  });

  describe('ensureLoaded', () => {
    it('pide los tres catálogos y los expone', async () => {
      const service = setup();
      await loadAll(service);

      expect(service.tenderMedia()).toEqual(TENDER_MEDIA);
      expect(service.reconciliationStatuses()).toEqual(STATUSES);
      expect(service.integrationStatuses()).toEqual(INTEGRATION);
      expect(service.integrationLoading()).toBe(false);
      expect(service.loading()).toBe(false);
      expect(service.loadFailed()).toBe(false);
    });

    it('está cargando mientras quede algún catálogo en vuelo', async () => {
      const service = setup();
      ensureLoaded(service);
      const tenderMedia = expectGet(TENDER_MEDIA_URL);
      const statuses = expectGet(STATUSES_URL);
      const integration = expectGet(INTEGRATION_URL);
      expect(service.loading()).toBe(true);
      expect(service.integrationLoading()).toBe(true);

      tenderMedia.flush(TENDER_MEDIA);
      TestBed.tick();
      await Promise.resolve();
      expect(service.tenderMedia()).toEqual(TENDER_MEDIA);
      expect(service.loading()).toBe(true);

      statuses.flush(STATUSES);
      TestBed.tick();
      await Promise.resolve();
      // El catálogo de NetSuite tiene su propio indicador.
      expect(service.loading()).toBe(false);
      expect(service.integrationLoading()).toBe(true);

      integration.flush(INTEGRATION);
      await settle();
      expect(service.integrationLoading()).toBe(false);
    });

    it('sin sesión no pide nada', () => {
      const service = setup({ authenticated: false });
      ensureLoaded(service);
      httpMock.expectNone(TENDER_MEDIA_URL);
      httpMock.expectNone(STATUSES_URL);
      httpMock.expectNone(INTEGRATION_URL);
      expect(service.tenderMedia()).toEqual([]);
    });

    it('sin view_dashboard no pide nada', () => {
      const service = setup({ permissions: ['manage_users'] });
      ensureLoaded(service);
      httpMock.expectNone(TENDER_MEDIA_URL);
      httpMock.expectNone(STATUSES_URL);
      httpMock.expectNone(INTEGRATION_URL);
      expect(service.reconciliationStatuses()).toEqual([]);
    });

    it('una segunda llamada sin fallos no vuelve a pedir', async () => {
      const service = setup();
      await loadAll(service);

      ensureLoaded(service);
      httpMock.expectNone(TENDER_MEDIA_URL);
      httpMock.expectNone(STATUSES_URL);
      httpMock.expectNone(INTEGRATION_URL);
      expect(service.tenderMedia()).toEqual(TENDER_MEDIA);
    });
  });

  describe('errores', () => {
    it('la falla de un catálogo marca loadFailed y no vacía el otro', async () => {
      const service = setup();
      ensureLoaded(service);
      expectGet(TENDER_MEDIA_URL).flush({ error: 'x' }, { status: 500, statusText: 'Server Error' });
      expectGet(STATUSES_URL).flush(STATUSES);
      expectGet(INTEGRATION_URL).flush(INTEGRATION);
      await settle();

      expect(service.loadFailed()).toBe(true);
      expect(service.loading()).toBe(false);
      expect(() => service.tenderMedia()).not.toThrow();
      expect(service.tenderMedia()).toEqual([]);
      expect(service.reconciliationStatuses()).toEqual(STATUSES);
      expect(service.findTenderMedia(1)).toBeNull();
    });

    it('ensureLoaded posterior solo reintenta el que falló', async () => {
      const service = setup();
      ensureLoaded(service);
      expectGet(TENDER_MEDIA_URL).flush(TENDER_MEDIA);
      expectGet(STATUSES_URL).flush({}, { status: 0, statusText: 'Unknown Error' });
      expectGet(INTEGRATION_URL).flush(INTEGRATION);
      await settle();
      expect(service.loadFailed()).toBe(true);

      ensureLoaded(service);
      httpMock.expectNone(TENDER_MEDIA_URL);
      httpMock.expectNone(INTEGRATION_URL);
      expectGet(STATUSES_URL).flush(STATUSES);
      await settle();

      expect(service.loadFailed()).toBe(false);
      expect(service.tenderMedia()).toEqual(TENDER_MEDIA);
      expect(service.reconciliationStatuses()).toEqual(STATUSES);
    });
  });

  describe('catálogo de NetSuite', () => {
    it('si falla queda vacío sin marcar loadFailed y ensureLoaded lo reintenta', async () => {
      const service = setup();
      ensureLoaded(service);
      expectGet(TENDER_MEDIA_URL).flush(TENDER_MEDIA);
      expectGet(STATUSES_URL).flush(STATUSES);
      expectGet(INTEGRATION_URL).flush({}, { status: 500, statusText: 'Server Error' });
      await settle();

      expect(service.integrationStatuses()).toEqual([]);
      expect(service.loadFailed()).toBe(false);

      ensureLoaded(service);
      httpMock.expectNone(TENDER_MEDIA_URL);
      httpMock.expectNone(STATUSES_URL);
      expectGet(INTEGRATION_URL).flush(INTEGRATION);
      await settle();
      expect(service.integrationStatuses()).toEqual(INTEGRATION);
    });
  });

  describe('búsquedas', () => {
    it('findTenderMedia y findReconciliationStatus buscan por id', async () => {
      const service = setup();
      await loadAll(service);

      expect(service.findTenderMedia(2)).toEqual(TENDER_MEDIA[1]);
      expect(service.findTenderMedia(99)).toBeNull();
      expect(service.findReconciliationStatus(11)).toEqual(STATUSES[1]);
      expect(service.findReconciliationStatus(99)).toBeNull();
    });

    it('sin catálogo cargado devuelven null', () => {
      const service = setup();
      expect(service.findTenderMedia(1)).toBeNull();
      expect(service.findReconciliationStatus(10)).toBeNull();
    });
  });

  describe('cambios de sesión', () => {
    it('al cerrar sesión vuelve a vacío sin pedir nada', async () => {
      const service = setup();
      await loadAll(service);

      authenticated.set(false);
      TestBed.tick();

      httpMock.expectNone(TENDER_MEDIA_URL);
      httpMock.expectNone(STATUSES_URL);
      httpMock.expectNone(INTEGRATION_URL);
      expect(service.tenderMedia()).toEqual([]);
      expect(service.reconciliationStatuses()).toEqual([]);
      expect(service.loading()).toBe(false);
      expect(service.loadFailed()).toBe(false);
    });

    it('al cerrar sesión con la carga en vuelo cancela las peticiones y queda vacío', async () => {
      const service = setup();
      ensureLoaded(service);
      const tenderMedia = expectGet(TENDER_MEDIA_URL);
      const statuses = expectGet(STATUSES_URL);
      const integration = expectGet(INTEGRATION_URL);

      authenticated.set(false);
      TestBed.tick();
      expect(service.loading()).toBe(false);

      // Desde Angular 22.3 el recurso aborta la carga en curso al quedar sin `params`.
      expect(tenderMedia.cancelled).toBe(true);
      expect(statuses.cancelled).toBe(true);
      expect(integration.cancelled).toBe(true);
      await settle();
      expect(service.tenderMedia()).toEqual([]);
      expect(service.reconciliationStatuses()).toEqual([]);
    });

    it('al volver a iniciar sesión pide de nuevo los catálogos ya solicitados', async () => {
      const service = setup();
      await loadAll(service);
      authenticated.set(false);
      TestBed.tick();

      authenticated.set(true);
      TestBed.tick();
      expectGet(TENDER_MEDIA_URL).flush([TENDER_MEDIA[0]]);
      expectGet(STATUSES_URL).flush([]);
      expectGet(INTEGRATION_URL).flush(INTEGRATION);
      await settle();

      expect(service.tenderMedia()).toEqual([TENDER_MEDIA[0]]);
      expect(service.reconciliationStatuses()).toEqual([]);
    });
  });
});
