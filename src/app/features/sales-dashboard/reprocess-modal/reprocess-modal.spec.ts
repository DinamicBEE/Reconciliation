import { HttpErrorResponse } from '@angular/common/http';
import { WritableSignal, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNzDateFnsAdapter } from 'ng-zorro-antd/core/time';
import { es_ES, provideNzI18n } from 'ng-zorro-antd/i18n';
import { NzMessageService } from 'ng-zorro-antd/message';
import { Observable, Subject, of, throwError } from 'rxjs';
import { ACTIVE_COUNTRY, provideCountry } from '../../../core/country/active-country';
import { CatalogService } from '../../../core/services/catalog.service';
import { OrganizationCatalogService, UbicacionCatalogEntry } from '../../../core/services/organization-catalog.service';
import { CaptureJobService } from '../data/capture-job.service';
import { CaptureJob, CaptureRequest } from '../data/sales-api.service';
import { ReprocessModal } from './reprocess-modal';

const COMPANIES = [
  { id: 1, nombre: 'Coctel del Mar SA' },
  { id: 2, nombre: 'Otra Empresa' },
];

const SESSION_STORES = [
  { id: 10, nombre: 'Chapinero' },
  { id: 11, nombre: 'Usaquén' },
  { id: 12, nombre: 'Centro' },
];

const RELATION: UbicacionCatalogEntry[] = [
  { id: 10, nombre: 'Chapinero', subsidiariaId: 1 },
  { id: 11, nombre: 'Usaquén', subsidiariaId: 2 },
  { id: 12, nombre: 'Centro', subsidiariaId: 1 },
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

// Miembros protegidos que la plantilla usa; se leen para verificar el estado del formulario.
interface Internals {
  range(): [Date, Date] | null;
  companyId(): number | null;
  storeId: WritableSignal<number | 'all'>;
  starting(): boolean;
  storeOptions(): { value: number | 'all'; label: string }[];
  ubicacionIds(): number[];
  days(): number;
  captures(): number;
  canStart(): boolean;
  onRangeChange(value: [Date, Date] | null): void;
  onCompanyChange(id: number | null): void;
  close(): void;
  start(): void;
}

describe('ReprocessModal', () => {
  let fixture: ComponentFixture<ReprocessModal>;
  let cmp: Internals;
  let companies: WritableSignal<{ id: number; nombre: string }[]>;
  let relation: WritableSignal<readonly UbicacionCatalogEntry[]>;
  let relationReady: WritableSignal<boolean>;
  let relationLoading: WritableSignal<boolean>;
  let ensureLoaded: ReturnType<typeof vi.fn>;
  let jobs: {
    running: WritableSignal<boolean>;
    start: ReturnType<typeof vi.fn<(request: CaptureRequest, scope: string) => Observable<CaptureJob>>>;
  };
  let message: { info: ReturnType<typeof vi.fn>; create: ReturnType<typeof vi.fn> };

  const RANGE: [Date, Date] = [new Date(2026, 9, 19), new Date(2026, 9, 21)];

  async function mount(): Promise<void> {
    TestBed.configureTestingModule({
      imports: [ReprocessModal],
      providers: [
        provideCountry(ACTIVE_COUNTRY),
        provideNzI18n(es_ES),
        provideNzDateFnsAdapter(),
        {
          provide: CatalogService,
          useValue: {
            subsidiarias: companies,
            ubicaciones: signal(SESSION_STORES),
            findUbicacion: (id: number | null) => SESSION_STORES.find((s) => s.id === id) ?? null,
          },
        },
        {
          provide: OrganizationCatalogService,
          useValue: organizationDouble(relation, relationReady, relationLoading, ensureLoaded),
        },
        { provide: CaptureJobService, useValue: jobs },
        { provide: NzMessageService, useValue: message },
      ],
    });
    fixture = TestBed.createComponent(ReprocessModal);
    cmp = fixture.componentInstance as unknown as Internals;
    await fixture.whenStable();
  }

  async function open(initialRange: [Date, Date] | null = RANGE, initialStoreId: number | null = null): Promise<void> {
    fixture.componentRef.setInput('initialRange', initialRange);
    fixture.componentRef.setInput('initialStoreId', initialStoreId);
    fixture.componentRef.setInput('open', true);
    await fixture.whenStable();
  }

  beforeEach(async () => {
    companies = signal(COMPANIES);
    relation = signal<readonly UbicacionCatalogEntry[]>(RELATION);
    relationReady = signal(true);
    relationLoading = signal(false);
    ensureLoaded = vi.fn();
    jobs = { running: signal(false), start: vi.fn(() => of({ jobId: 'job-1' } as CaptureJob)) };
    message = { info: vi.fn(), create: vi.fn() };
    await mount();
  });

  afterEach(async () => {
    fixture.componentRef.setInput('open', false);
    await fixture.whenStable();
  });

  const body = () => document.body;
  const norm = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, ' ').trim();
  const footerButton = (label: string) =>
    Array.from(body().querySelectorAll<HTMLButtonElement>('.ant-modal-footer button')).find((b) => norm(b.textContent) === label);
  const hint = () => body().querySelector<HTMLElement>('.reprocess__hint');
  const storeSelect = () => body().querySelector<HTMLElement>('#reprocess-store')!;

  // Relación tienda → empresa aún en camino.
  function relationPending(): void {
    relation.set([]);
    relationReady.set(false);
    relationLoading.set(true);
  }

  async function relationArrives(): Promise<void> {
    relation.set(RELATION);
    relationReady.set(true);
    relationLoading.set(false);
    await fixture.whenStable();
  }

  describe('apertura', () => {
    it('cerrado no pinta el modal ni pide catálogos', () => {
      expect(body().querySelector('.ant-modal')).toBeNull();
      expect(ensureLoaded).not.toHaveBeenCalled();
    });

    it('al abrir pinta el título, los tres campos y los botones con icono + label', async () => {
      await open();

      expect(norm(body().querySelector('.ant-modal-title')?.textContent)).toBe('Reprocesar ventas');
      const labels = Array.from(body().querySelectorAll('.reprocess__label')).map((l) => norm(l.textContent));
      expect(labels).toEqual(['Rango de fechas', 'Empresa', ACTIVE_COUNTRY.vocabulary.location]);
      for (const label of ['Cancelar', 'Reprocesar']) {
        expect(footerButton(label)?.firstElementChild?.tagName.toLowerCase()).toBe('svg');
      }
    });

    it('pide la relación de ubicaciones y precarga el rango y la ubicación de la pantalla con su empresa', async () => {
      await open(RANGE, 12);

      expect(ensureLoaded).toHaveBeenCalledTimes(1);
      expect(cmp.range()).toEqual(RANGE);
      expect(cmp.companyId()).toBe(1);
      expect(cmp.storeId()).toBe(12);
    });

    it('sin ubicación en la pantalla y varias empresas deja la empresa sin elegir y "Todas"', async () => {
      await open(RANGE, null);

      expect(cmp.companyId()).toBeNull();
      expect(cmp.storeId()).toBe('all');
      expect(cmp.ubicacionIds()).toEqual([]);
      expect(cmp.canStart()).toBe(false);
    });

    it('con una sola empresa en la sesión la preelige', async () => {
      companies.set([COMPANIES[0]]);
      await open(RANGE, null);

      expect(cmp.companyId()).toBe(1);
      expect(cmp.storeId()).toBe('all');
    });

    it('una ubicación fuera de la relación con varias empresas no se preelige', async () => {
      await open(RANGE, 99);

      expect(cmp.companyId()).toBeNull();
      expect(cmp.storeId()).toBe('all');
    });

    it('al reabrir vuelve a tomar los filtros de la pantalla', async () => {
      await open(RANGE, 12);
      cmp.onCompanyChange(2);
      fixture.componentRef.setInput('open', false);
      await fixture.whenStable();

      await open([new Date(2026, 9, 1), new Date(2026, 9, 1)], 11);

      expect(cmp.companyId()).toBe(2);
      expect(cmp.storeId()).toBe(11);
      expect(cmp.days()).toBe(1);
    });
  });

  describe('precarga con la relación en camino', () => {
    beforeEach(() => relationPending());

    it('al llegar la relación fija la empresa y la ubicación de la pantalla', async () => {
      await open(RANGE, 12);
      expect(cmp.companyId()).toBeNull();
      expect(cmp.storeId()).toBe('all');
      expect(cmp.ubicacionIds()).toEqual([]);

      await relationArrives();

      expect(cmp.companyId()).toBe(1);
      expect(cmp.storeId()).toBe(12);
      expect(cmp.ubicacionIds()).toEqual([12]);
    });

    it('si el usuario eligió empresa antes, respeta su elección', async () => {
      await open(RANGE, 12);
      cmp.onCompanyChange(2);

      await relationArrives();

      expect(cmp.companyId()).toBe(2);
      expect(cmp.storeId()).toBe('all');
      expect(cmp.ubicacionIds()).toEqual([11]);
    });

    it('una ubicación que la relación no conoce no fija empresa', async () => {
      await open(RANGE, 99);

      await relationArrives();

      expect(cmp.companyId()).toBeNull();
      expect(cmp.storeId()).toBe('all');
    });

    it('al reabrir sin ubicación olvida la precarga pendiente anterior', async () => {
      await open(RANGE, 12);
      fixture.componentRef.setInput('open', false);
      await fixture.whenStable();
      await open(RANGE, null);

      await relationArrives();

      expect(cmp.companyId()).toBeNull();
      expect(cmp.storeId()).toBe('all');
    });
  });

  describe('empresa y ubicación', () => {
    beforeEach(() => open());

    it('"Todas" va primero y luego las ubicaciones de la sesión en la empresa elegida', () => {
      cmp.onCompanyChange(1);

      expect(cmp.storeOptions()).toEqual([
        { value: 'all', label: ACTIVE_COUNTRY.vocabulary.allLocations },
        { value: 10, label: 'Chapinero' },
        { value: 12, label: 'Centro' },
      ]);
    });

    it('"Todas" manda las ubicaciones de la empresa; una ubicación, solo esa', () => {
      cmp.onCompanyChange(1);
      expect(cmp.ubicacionIds()).toEqual([10, 12]);

      cmp.storeId.set(12);
      expect(cmp.ubicacionIds()).toEqual([12]);
    });

    it('cambiar de empresa vuelve a "Todas"', () => {
      cmp.onCompanyChange(1);
      cmp.storeId.set(12);

      cmp.onCompanyChange(2);

      expect(cmp.storeId()).toBe('all');
      expect(cmp.ubicacionIds()).toEqual([11]);
    });

    it('mientras la relación carga solo ofrece "Todas", sin ubicaciones ni de otras empresas', async () => {
      relationPending();
      cmp.onCompanyChange(2);
      await fixture.whenStable();

      expect(cmp.storeOptions()).toEqual([{ value: 'all', label: ACTIVE_COUNTRY.vocabulary.allLocations }]);
      expect(cmp.ubicacionIds()).toEqual([]);
      expect(cmp.canStart()).toBe(false);
      expect(storeSelect().querySelector('.anticon-loading')).not.toBeNull();

      cmp.start();
      expect(jobs.start).not.toHaveBeenCalled();
    });

    it('al llegar la relación ofrece solo las ubicaciones de la empresa elegida', async () => {
      relationPending();
      cmp.onCompanyChange(2);

      await relationArrives();

      expect(cmp.storeOptions().map((o) => o.value)).toEqual(['all', 11]);
      expect(storeSelect().querySelector('.anticon-loading')).toBeNull();
    });

    it('sin empresa no muestra el indicador de carga aunque la relación cargue', async () => {
      relationLoading.set(true);
      await fixture.whenStable();

      expect(storeSelect().querySelector('.anticon-loading')).toBeNull();
    });

    it('el select de ubicación está deshabilitado sin empresa', async () => {
      expect(storeSelect().classList).toContain('ant-select-disabled');

      cmp.onCompanyChange(1);
      await fixture.whenStable();

      expect(storeSelect().classList).not.toContain('ant-select-disabled');

      cmp.onCompanyChange(null);
      await fixture.whenStable();

      expect(storeSelect().classList).toContain('ant-select-disabled');
      expect(cmp.storeOptions()).toEqual([{ value: 'all', label: ACTIVE_COUNTRY.vocabulary.allLocations }]);
    });
  });

  describe('capturas', () => {
    beforeEach(() => open());

    it('cuenta los días del rango, inclusive, sin importar la hora', () => {
      expect(cmp.days()).toBe(3);

      cmp.onRangeChange([new Date(2026, 9, 20, 23, 59), new Date(2026, 9, 20, 0, 0)]);
      expect(cmp.days()).toBe(1);
    });

    it('cuenta bien un rango que cruza el cambio de horario', () => {
      cmp.onRangeChange([new Date(2026, 2, 1), new Date(2026, 3, 30)]);
      expect(cmp.days()).toBe(61);
    });

    it('calcula ubicaciones × días y lo muestra', async () => {
      cmp.onCompanyChange(1);
      await fixture.whenStable();

      expect(cmp.captures()).toBe(6);
      expect(norm(hint()?.textContent)).toBe('Se consultarán 2 ubicaciones × 3 días = 6 consultas.');
    });

    it('usa el singular para una ubicación y un día', async () => {
      cmp.onCompanyChange(1);
      cmp.storeId.set(12);
      cmp.onRangeChange([new Date(2026, 9, 20), new Date(2026, 9, 20)]);
      await fixture.whenStable();

      expect(norm(hint()?.textContent)).toBe('Se consultará 1 ubicación.');
    });

    it('con un solo día cuenta ubicaciones y con una sola ubicación cuenta días', async () => {
      cmp.onCompanyChange(1);
      cmp.onRangeChange([new Date(2026, 9, 20), new Date(2026, 9, 20)]);
      await fixture.whenStable();
      expect(norm(hint()?.textContent)).toBe('Se consultarán 2 ubicaciones.');

      cmp.storeId.set(12);
      cmp.onRangeChange([new Date(2026, 9, 19), new Date(2026, 9, 21)]);
      await fixture.whenStable();
      expect(norm(hint()?.textContent)).toBe('Se consultarán 3 días.');
    });

    it('explica qué hace el reproceso', () => {
      const intro = document.querySelector('.reprocess__intro');
      expect(norm(intro?.textContent)).toContain('No duplica las que ya existen; si les faltan datos, los completa.');
    });

    it('sin rango no hay capturas ni aviso; la "x" del range-picker (huecos) borra el rango', async () => {
      cmp.onCompanyChange(1);
      cmp.onRangeChange([undefined, undefined] as unknown as [Date, Date]);
      await fixture.whenStable();

      expect(cmp.range()).toBeNull();
      expect(cmp.captures()).toBe(0);
      expect(hint()).toBeNull();
    });
  });

  describe('canStart', () => {
    beforeEach(() => open());

    it('requiere rango y al menos una ubicación', async () => {
      expect(cmp.canStart()).toBe(false);
      cmp.onCompanyChange(1);
      expect(cmp.canStart()).toBe(true);

      cmp.onRangeChange(null);
      expect(cmp.canStart()).toBe(false);
      await fixture.whenStable();
      expect(footerButton('Reprocesar')!.disabled).toBe(true);
    });

    it('con un reproceso en curso no se puede iniciar y lo avisa', async () => {
      cmp.onCompanyChange(1);
      jobs.running.set(true);
      await fixture.whenStable();

      expect(cmp.canStart()).toBe(false);
      expect(footerButton('Reprocesar')!.disabled).toBe(true);
      expect(hint()!.classList).toContain('reprocess__hint--warning');
      expect(norm(hint()!.textContent)).toBe('Ya hay un reproceso en curso; espera a que termine.');
    });
  });

  describe('start', () => {
    beforeEach(() => open());

    it('sin poder iniciar no llama al servicio', () => {
      cmp.start();
      expect(jobs.start).not.toHaveBeenCalled();
    });

    it('"Reprocesar" inicia la carga con las ubicaciones, el rango y el scope; luego cierra y avisa', async () => {
      cmp.onCompanyChange(1);
      await fixture.whenStable();

      footerButton('Reprocesar')!.click();

      expect(jobs.start).toHaveBeenCalledExactlyOnceWith(
        { ubicacionIds: [10, 12], dateFrom: '2026-10-19', dateTo: '2026-10-21' },
        '19/10/2026 – 21/10/2026 · Coctel del Mar SA · 2 ubicaciones',
      );
      expect(fixture.componentInstance.open()).toBe(false);
      expect(cmp.starting()).toBe(false);
      expect(message.info).toHaveBeenCalledExactlyOnceWith('Reproceso iniciado. Puedes seguir trabajando mientras avanza.');
    });

    it('con un solo día y una ubicación el scope lleva la fecha y el nombre', () => {
      cmp.onCompanyChange(1);
      cmp.storeId.set(12);
      cmp.onRangeChange([new Date(2026, 9, 20), new Date(2026, 9, 20)]);

      cmp.start();

      expect(jobs.start).toHaveBeenCalledWith(
        { ubicacionIds: [12], dateFrom: '2026-10-20', dateTo: '2026-10-20' },
        '20/10/2026 · Coctel del Mar SA · Centro',
      );
    });

    it('"Todas" con una sola ubicación usa el singular en el scope', () => {
      cmp.onCompanyChange(2);
      cmp.start();
      expect(jobs.start.mock.calls[0][1]).toBe('19/10/2026 – 21/10/2026 · Otra Empresa · 1 ubicación');
    });

    it('"Todas" nunca manda ubicaciones de otra empresa', () => {
      cmp.onCompanyChange(2);

      cmp.start();

      expect(jobs.start.mock.calls[0][0].ubicacionIds).toEqual([11]);
    });

    it('mientras espera no inicia otra vez ni deja cerrar', () => {
      const response = new Subject<CaptureJob>();
      jobs.start.mockReturnValue(response);
      cmp.onCompanyChange(1);

      cmp.start();
      cmp.start();
      cmp.close();

      expect(jobs.start).toHaveBeenCalledTimes(1);
      expect(cmp.starting()).toBe(true);
      expect(fixture.componentInstance.open()).toBe(true);

      response.next({ jobId: 'job-1' } as CaptureJob);
      expect(fixture.componentInstance.open()).toBe(false);
    });

    it('si falla avisa con el error traducido y deja el modal abierto', () => {
      jobs.start.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 409, error: { detail: 'Otra carga en curso' } })));
      cmp.onCompanyChange(1);

      cmp.start();

      expect(message.create).toHaveBeenCalledExactlyOnceWith('warning', 'Otra carga en curso', { nzDuration: 8000 });
      expect(message.info).not.toHaveBeenCalled();
      expect(cmp.starting()).toBe(false);
      expect(fixture.componentInstance.open()).toBe(true);
    });
  });

  it('"Cancelar" cierra el modal', async () => {
    await open();
    footerButton('Cancelar')!.click();
    expect(fixture.componentInstance.open()).toBe(false);
  });
});
