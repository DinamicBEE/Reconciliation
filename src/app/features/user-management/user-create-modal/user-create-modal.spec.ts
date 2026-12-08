import { WritableSignal, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormControl, FormGroup } from '@angular/forms';
import { provideRouter } from '@angular/router';
import { es_ES, provideNzI18n } from 'ng-zorro-antd/i18n';
import { NzMessageService } from 'ng-zorro-antd/message';
import { AccessCatalogService } from '../../../core/auth/access-catalog.service';
import { ACTIVE_COUNTRY, provideCountry } from '../../../core/country/active-country';
import { OrganizationCatalogService, UbicacionCatalogEntry } from '../../../core/services/organization-catalog.service';
import { TourService } from '../../../core/tour/tour.service';
import { UserManagementService } from '../data/user-management.service';
import { UserCreateModal } from './user-create-modal';
import { USER_CREATE_TOUR } from './user-create-modal.tour';

const SUBSIDIARIAS = [
  { id: 1, nombre: 'Coctel del Mar SA' },
  { id: 2, nombre: 'Otra Empresa' },
];

const UBICACIONES: UbicacionCatalogEntry[] = [
  { id: 100, nombre: 'Chapinero', subsidiariaId: 1 },
  { id: 101, nombre: 'Centro', subsidiariaId: 1 },
  { id: 200, nombre: 'Usaquén', subsidiariaId: 2 },
];

// Doble con el mismo contrato que `OrganizationCatalogService` para subsidiarias y ubicaciones.
function organizationDouble(ubicaciones: () => readonly UbicacionCatalogEntry[]) {
  return {
    subsidiarias: signal(SUBSIDIARIAS),
    ubicaciones,
    loading: signal(false),
    ensureLoaded: vi.fn(),
    ubicacionesFor: (ids: readonly number[]) => (ids.length ? ubicaciones().filter((u) => ids.includes(u.subsidiariaId)) : []),
    pruneUbicaciones: (ubicacionIds: readonly number[], ids: readonly number[]) => {
      if (!ubicaciones().length) return [...ubicacionIds];
      if (!ids.length) return [];
      return ubicacionIds.filter((id) => {
        const ubicacion = ubicaciones().find((u) => u.id === id);
        return !ubicacion || ids.includes(ubicacion.subsidiariaId);
      });
    },
  };
}

// Doble de las guías: driver.js no se abre en estas pruebas.
function fakeTours() {
  return {
    running: signal(false),
    setActive: vi.fn(),
    clearActive: vi.fn(),
    startIfFirstTime: vi.fn(() => Promise.resolve()),
    start: vi.fn(() => Promise.resolve()),
  };
}

interface Internals {
  form: FormGroup<{
    subsidiariaIds: FormControl<number[]>;
    ubicacionIds: FormControl<number[]>;
  }>;
  ubicacionOptions(): readonly UbicacionCatalogEntry[];
}

describe('UserCreateModal · subsidiarias y ubicaciones', () => {
  let fixture: ComponentFixture<UserCreateModal>;
  let cmp: Internals;
  let ubicaciones: WritableSignal<readonly UbicacionCatalogEntry[]>;

  beforeEach(async () => {
    ubicaciones = signal<readonly UbicacionCatalogEntry[]>(UBICACIONES);
    TestBed.configureTestingModule({
      imports: [UserCreateModal],
      providers: [
        provideRouter([]),
        provideCountry(ACTIVE_COUNTRY),
        provideNzI18n(es_ES),
        { provide: OrganizationCatalogService, useValue: organizationDouble(ubicaciones) },
        { provide: AccessCatalogService, useValue: { roleOptions: signal([]), loading: signal(false) } },
        {
          provide: UserManagementService,
          useValue: { managerCandidates: signal([]), allUsers: signal([]), createUser: vi.fn() },
        },
        { provide: NzMessageService, useValue: { success: vi.fn(), error: vi.fn() } },
        { provide: TourService, useValue: fakeTours() },
      ],
    });
    fixture = TestBed.createComponent(UserCreateModal);
    cmp = fixture.componentInstance as unknown as Internals;
    await fixture.whenStable();
  });

  afterEach(async () => {
    fixture.componentRef.setInput('open', false);
    await fixture.whenStable();
  });

  const ubicacionesControl = () => cmp.form.controls.ubicacionIds;
  const setSubsidiarias = (ids: number[]) => cmp.form.controls.subsidiariaIds.setValue(ids);
  const ubicacionesSelect = () => document.body.querySelector<HTMLElement>('nz-select[formcontrolname="ubicacionIds"]');

  it('Ubicaciones nace bloqueado y sin opciones', () => {
    expect(ubicacionesControl().disabled).toBe(true);
    expect(ubicacionesControl().value).toEqual([]);
    expect(cmp.ubicacionOptions()).toEqual([]);
  });

  it('en el modal el select de ubicaciones se ve bloqueado hasta elegir subsidiaria', async () => {
    fixture.componentRef.setInput('open', true);
    await fixture.whenStable();
    expect(ubicacionesSelect()!.classList).toContain('ant-select-disabled');

    setSubsidiarias([1]);
    await fixture.whenStable();

    expect(ubicacionesSelect()!.classList).not.toContain('ant-select-disabled');
  });

  it('al elegir subsidiaria se habilita y solo ofrece sus ubicaciones', () => {
    setSubsidiarias([2]);

    expect(ubicacionesControl().enabled).toBe(true);
    expect(cmp.ubicacionOptions().map((u) => u.id)).toEqual([200]);
  });

  it('quitar una subsidiaria poda sus ubicaciones elegidas', () => {
    setSubsidiarias([1, 2]);
    ubicacionesControl().setValue([100, 200]);

    setSubsidiarias([2]);

    expect(ubicacionesControl().value).toEqual([200]);
    expect(ubicacionesControl().enabled).toBe(true);
  });

  it('quitar todas las subsidiarias vacía y bloquea Ubicaciones', () => {
    setSubsidiarias([1]);
    ubicacionesControl().setValue([100, 101]);

    setSubsidiarias([]);

    expect(ubicacionesControl().value).toEqual([]);
    expect(ubicacionesControl().disabled).toBe(true);
    expect(cmp.ubicacionOptions()).toEqual([]);
  });

  it('al cerrar el modal el formulario vuelve con Ubicaciones bloqueado', async () => {
    fixture.componentRef.setInput('open', true);
    await fixture.whenStable();
    setSubsidiarias([1]);
    ubicacionesControl().setValue([100]);

    fixture.componentRef.setInput('open', false);
    await fixture.whenStable();

    expect(ubicacionesControl().disabled).toBe(true);
    expect(ubicacionesControl().value).toEqual([]);
  });
});

describe('UserCreateModal · guía', () => {
  let fixture: ComponentFixture<UserCreateModal>;
  let tours: ReturnType<typeof fakeTours>;

  beforeEach(async () => {
    tours = fakeTours();
    TestBed.configureTestingModule({
      imports: [UserCreateModal],
      providers: [
        provideRouter([]),
        provideCountry(ACTIVE_COUNTRY),
        provideNzI18n(es_ES),
        { provide: OrganizationCatalogService, useValue: organizationDouble(() => UBICACIONES) },
        { provide: AccessCatalogService, useValue: { roleOptions: signal([]), loading: signal(false) } },
        {
          provide: UserManagementService,
          useValue: { managerCandidates: signal([]), allUsers: signal([]), createUser: vi.fn() },
        },
        { provide: NzMessageService, useValue: { success: vi.fn(), error: vi.fn() } },
        { provide: TourService, useValue: tours },
      ],
    });
    fixture = TestBed.createComponent(UserCreateModal);
    await fixture.whenStable();
  });

  afterEach(async () => {
    await setOpen(false);
  });

  // El modal registra su guía en `nzAfterOpen`, al terminar la animación de apertura.
  async function setOpen(open: boolean) {
    fixture.componentRef.setInput('open', open);
    await fixture.whenStable();
    await vi.waitFor(() => expect(Boolean(document.body.querySelector('.ant-modal-wrap:not([style*="none"])'))).toBe(open));
    await fixture.whenStable();
  }

  const modal = () => document.body.querySelector<HTMLElement>('.ant-modal-wrap')!;
  const pressEscape = async () => {
    modal().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27, bubbles: true } as KeyboardEventInit));
    await fixture.whenStable();
  };

  it('cerrado no registra la guía', () => {
    expect(tours.setActive).not.toHaveBeenCalled();
  });

  it('al abrirse registra la guía y la arranca si es la primera vez', async () => {
    await setOpen(true);
    await vi.waitFor(() => expect(tours.setActive).toHaveBeenCalledWith(USER_CREATE_TOUR));
    await fixture.whenStable();

    expect(tours.startIfFirstTime).toHaveBeenCalledExactlyOnceWith(USER_CREATE_TOUR);
  });

  it('al cerrarse quita la guía', async () => {
    await setOpen(true);
    await vi.waitFor(() => expect(tours.setActive).toHaveBeenCalled());
    tours.clearActive.mockClear();
    await setOpen(false);

    await vi.waitFor(() => expect(tours.clearActive).toHaveBeenCalledWith(USER_CREATE_TOUR.id));
  });

  it('"Ver guía" abre la guía del modal', async () => {
    await setOpen(true);
    document.body.querySelector<HTMLButtonElement>('button[data-tour="user-create-replay"]')!.click();

    expect(tours.start).toHaveBeenCalledExactlyOnceWith(USER_CREATE_TOUR);
  });

  it('con la guía corriendo, Esc no cierra el modal', async () => {
    await setOpen(true);
    tours.running.set(true);
    await fixture.whenStable();
    await pressEscape();

    expect(fixture.componentInstance.open()).toBe(true);
    tours.running.set(false);
  });

  it('sin guía corriendo, Esc cierra el modal', async () => {
    await setOpen(true);
    await pressEscape();

    expect(fixture.componentInstance.open()).toBe(false);
  });

  it('con el modal abierto existe el elemento de cada paso', async () => {
    await setOpen(true);
    const missing = USER_CREATE_TOUR.steps
      .filter((step) => step.element && document.body.querySelectorAll(step.element).length !== 1)
      .map((step) => step.element);

    expect(USER_CREATE_TOUR.id).toBe('nuevo-usuario');
    expect(USER_CREATE_TOUR.steps).toHaveLength(9);
    expect(missing).toEqual([]);
  });
});
