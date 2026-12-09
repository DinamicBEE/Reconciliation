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
import { userCreateTour } from './user-create-modal.tour';
import { TourDefinition } from '../../../core/tour/tour.model';
import { tourRuleViolations } from '../../../../testing/tour-rule';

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
    start: vi.fn((_tour?: TourDefinition | null) => Promise.resolve()),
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
  const noop = { onEnter: () => undefined, onLeave: () => undefined };
  const definition = userCreateTour({ roles: noop, subsidiarias: noop, ubicaciones: noop, manager: noop });

  // En un modal, "Ver guía" es su botón propio, no el del menú.
  it('cumple la regla de guías: intro, 6 a 8 pasos de funcionamiento y "Ver guía" (máx. 10)', () => {
    expect(tourRuleViolations(definition, '[data-tour="user-create-replay"]')).toEqual([]);
  });

  it('los pasos con selector se abren arriba y usan sus propios hooks', () => {
    const hooks = () => ({ onEnter: () => undefined, onLeave: () => undefined });
    const given = { roles: hooks(), subsidiarias: hooks(), ubicaciones: hooks(), manager: hooks() };
    const steps = userCreateTour(given).steps;
    const at = (name: string) => steps.find((s) => s.element === `[data-tour="user-${name}"]`)!;

    for (const name of ['roles', 'subsidiarias', 'ubicaciones', 'manager'] as const) {
      expect(at(name), name).toMatchObject({ side: 'top', ...given[name] });
    }
    expect(steps.filter((s) => s.onEnter || s.onLeave)).toHaveLength(4);
  });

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
  // La guía que el modal entrega al pulsar su "Ver guía".
  const replayTour = () => {
    document.body.querySelector<HTMLButtonElement>('button[data-tour="user-create-replay"]')!.click();
    return tours.start.mock.calls.at(-1)![0]!;
  };
  const step = (name: string) => replayTour().steps.find((s) => s.element === `[data-tour="user-${name}"]`)!;
  const selectOf = (control: string) => document.body.querySelector<HTMLElement>(`nz-select[formcontrolname="${control}"]`)!;
  const isOpen = (control: string) => selectOf(control).classList.contains('ant-select-open');
  const internals = () => fixture.componentInstance as unknown as Internals & { form: { controls: { roleIds: FormControl<string[]> } } };
  const roleError = () => document.body.querySelector('[data-tour="user-roles"] .new-user__error')?.textContent?.trim() ?? '';
  async function run(hook: (() => void) | undefined) {
    hook!();
    await fixture.whenStable();
  }
  const pressEscape = async () => {
    modal().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27, bubbles: true } as KeyboardEventInit));
    await fixture.whenStable();
  };

  it('cerrado no registra la guía', () => {
    expect(tours.setActive).not.toHaveBeenCalled();
  });

  it('al abrirse registra la guía y la arranca si es la primera vez', async () => {
    await setOpen(true);
    await vi.waitFor(() => expect(tours.setActive).toHaveBeenCalled());
    await fixture.whenStable();
    const registered = tours.setActive.mock.calls[0][0] as TourDefinition;

    expect(registered.id).toBe('nuevo-usuario');
    expect(tours.startIfFirstTime).toHaveBeenCalledExactlyOnceWith(registered);
  });

  it('al cerrarse quita la guía', async () => {
    await setOpen(true);
    await vi.waitFor(() => expect(tours.setActive).toHaveBeenCalled());
    tours.clearActive.mockClear();
    await setOpen(false);

    await vi.waitFor(() => expect(tours.clearActive).toHaveBeenCalledWith('nuevo-usuario'));
  });

  it('"Ver guía" abre la guía del modal', async () => {
    await setOpen(true);
    const tour = replayTour();

    expect(tours.start).toHaveBeenCalledTimes(1);
    expect(tour.id).toBe('nuevo-usuario');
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
    const tour = replayTour();
    const missing = tour.steps
      .filter((step) => step.element && document.body.querySelectorAll(step.element).length !== 1)
      .map((step) => step.element);

    expect(tour.steps).toHaveLength(9);
    expect(missing).toEqual([]);
  });

  describe('pasos que despliegan selectores', () => {
    // jsdom no implementa `scrollTo`, que la lista virtual de nz-select usa al abrirse.
    const hadScrollTo = 'scrollTo' in Element.prototype;
    beforeEach(async () => {
      if (!hadScrollTo) Element.prototype.scrollTo = () => undefined;
      await setOpen(true);
    });
    afterEach(() => {
      if (!hadScrollTo) delete (Element.prototype as Partial<Element>).scrollTo;
    });

    it('roles, subsidiarias y responsable se abren al entrar y se cierran al salir', async () => {
      for (const [name, control] of [
        ['roles', 'roleIds'],
        ['subsidiarias', 'subsidiariaIds'],
        ['manager', 'managerId'],
      ]) {
        await run(step(name).onEnter);
        expect(isOpen(control), name).toBe(true);
        await run(step(name).onLeave);
        expect(isOpen(control), name).toBe(false);
      }
    });

    it('ubicaciones no se abre mientras está bloqueado (sin subsidiaria)', async () => {
      await run(step('ubicaciones').onEnter);
      expect(isOpen('ubicacionIds')).toBe(false);

      internals().form.controls.subsidiariaIds.setValue([1]);
      await fixture.whenStable();
      await run(step('ubicaciones').onEnter);
      expect(isOpen('ubicacionIds')).toBe(true);
      await run(step('ubicaciones').onLeave);
    });

    it('al salir del paso de roles no deja el campo tocado ni muestra su error', async () => {
      const roles = internals().form.controls.roleIds;
      await run(step('roles').onEnter);
      roles.markAsTouched(); // lo que haría el selector al cerrarse
      await run(step('roles').onLeave);

      expect(roles.touched).toBe(false);
      expect(roleError()).toBe('');
    });

    it('si el campo ya estaba tocado antes de la guía, lo conserva', async () => {
      const roles = internals().form.controls.roleIds;
      roles.markAsTouched();
      await run(step('roles').onEnter);
      await run(step('roles').onLeave);

      expect(roles.touched).toBe(true);
      expect(roleError()).toBe('Selecciona al menos un rol.');
    });
  });
});
