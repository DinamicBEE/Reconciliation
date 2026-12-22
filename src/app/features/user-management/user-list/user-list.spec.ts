import { Component, WritableSignal, model, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { Router, provideRouter } from '@angular/router';
import { NzMessageService } from 'ng-zorro-antd/message';
import { NzModalService } from 'ng-zorro-antd/modal';
import { AccessCatalogService } from '../../../core/auth/access-catalog.service';
import { AccessControlService } from '../../../core/auth/access-control.service';
import { PageHeaderService } from '../../../core/layout/header/page-header.service';
import { TourDefinition } from '../../../core/tour/tour.model';
import { TourService } from '../../../core/tour/tour.service';
import { AppUser } from '../data/user-management.model';
import { UserManagementService } from '../data/user-management.service';
import { StatusChip } from '../status-chip/status-chip';
import { UserCreateModal } from '../user-create-modal/user-create-modal';
import { UserList } from './user-list';
import { userListTour } from './user-list.tour';
import { tourRuleViolations } from '../../../../testing/tour-rule';

// El modal de alta tiene su propia spec: aquí basta un doble con el mismo selector.
@Component({ selector: 'app-user-create-modal', template: '' })
class UserCreateModalStub {
  readonly open = model(false);
}

function user(id: string, firstName: string): AppUser {
  return {
    id,
    firstName,
    lastName: 'Pérez',
    email: `${id}@example.com`,
    phone: '3001234567',
    avatarUrl: null,
    status: 'active',
    lastAccessAt: null,
    roleIds: ['ADMIN'],
  } as unknown as AppUser;
}

describe('userListTour', () => {
  const noop = { onEnter: () => undefined, onLeave: () => undefined };
  const tour = userListTour({ filters: noop, status: noop, roles: noop });

  it('define la guía "usuarios" con sus 9 pasos en orden', () => {
    expect(tour.id).toBe('usuarios');
    expect(tour.steps[0]).toMatchObject({ title: 'Administración de usuarios' });
    expect(tour.steps.map((step) => step.element)).toEqual([
      undefined,
      '[data-tour="users-new"]',
      '[data-tour="users-history"]',
      '[data-tour="users-filters"]',
      '[data-tour="users-user"]',
      '[data-tour="users-status"]',
      '[data-tour="users-roles"]',
      '[data-tour="users-row-actions"]',
      '[data-tour="tour-replay"]',
    ]);
  });

  it('cumple la regla de guías: intro, 6 a 8 pasos de funcionamiento y "Ver guía" (máx. 10)', () => {
    expect(tourRuleViolations(tour)).toEqual([]);
  });

  it('cada paso con desplegable usa sus propios hooks', () => {
    const hooks = () => ({ onEnter: () => undefined, onLeave: () => undefined });
    const filters = hooks();
    const status = hooks();
    const roles = hooks();
    const steps = userListTour({ filters, status, roles }).steps;
    const at = (name: string) => steps.find((s) => s.element === `[data-tour="${name}"]`)!;

    expect(at('users-filters')).toMatchObject({ side: 'bottom', align: 'end', ...filters });
    expect(at('users-status')).toMatchObject(status);
    expect(at('users-roles')).toMatchObject(roles);
    expect(steps.filter((s) => s.onEnter || s.onLeave)).toHaveLength(3);
  });
});

describe('UserList · guía', () => {
  let fixture: ComponentFixture<UserList>;
  let el: HTMLElement;
  let users: WritableSignal<AppUser[]>;
  let rolesLoading: WritableSignal<boolean>;
  let tours: {
    setActive: ReturnType<typeof vi.fn>;
    clearActive: ReturnType<typeof vi.fn>;
    startIfFirstTime: ReturnType<typeof vi.fn>;
  };

  async function mount(options: { users?: AppUser[]; loading?: boolean } = {}) {
    users = signal(options.users ?? [user('u1', 'Ana'), user('u2', 'Beto')]);
    rolesLoading = signal(options.loading ?? false);
    tours = { setActive: vi.fn(), clearActive: vi.fn(), startIfFirstTime: vi.fn(() => Promise.resolve()) };

    TestBed.configureTestingModule({
      imports: [UserList],
      providers: [
        // Ruta con título, como `app.routes.ts`: el header solo existe dentro de una ruta.
        provideRouter([{ path: 'usuarios', children: [], data: { title: 'Usuarios' } }]),
        {
          provide: UserManagementService,
          useValue: {
            syncFromBackend: vi.fn(),
            filteredUsers: users,
            search: signal(''),
            roleFilter: signal('all'),
            statusFilter: signal('all'),
            currentAppUser: signal(null),
            leavesNoActiveAdmin: () => false,
          },
        },
        {
          provide: AccessCatalogService,
          useValue: { roleOptions: signal([{ value: 'ADMIN', label: 'Administrador' }]), loading: rolesLoading },
        },
        { provide: AccessControlService, useValue: { hasPermission: () => true } },
        { provide: NzMessageService, useValue: { success: vi.fn(), error: vi.fn() } },
        // Doble de las guías: driver.js no se abre en estas pruebas.
        { provide: TourService, useValue: tours },
      ],
    });
    TestBed.overrideComponent(UserList, {
      remove: { imports: [UserCreateModal] },
      add: { imports: [UserCreateModalStub] },
    });
    TestBed.overrideProvider(NzModalService, { useValue: { confirm: vi.fn() } });
    await TestBed.compileComponents();
    await TestBed.inject(Router).navigateByUrl('/usuarios');

    fixture = TestBed.createComponent(UserList);
    el = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();
  }

  const registered = () => tours.setActive.mock.calls[0][0] as TourDefinition;
  const toolbarSelects = () => Array.from(el.querySelectorAll<HTMLElement>('[data-tour="users-filters"] nz-select'));

  it('registra la guía "usuarios" y la abre con roles cargados y al menos una fila', async () => {
    await mount();

    expect(registered().id).toBe('usuarios');
    expect(tours.startIfFirstTime).toHaveBeenCalledExactlyOnceWith(registered());
  });

  it('espera a que terminen de cargar los roles', async () => {
    await mount({ loading: true });
    expect(tours.startIfFirstTime).not.toHaveBeenCalled();

    rolesLoading.set(false);
    await fixture.whenStable();
    expect(tours.startIfFirstTime).toHaveBeenCalledTimes(1);
  });

  it('sin usuarios filtrados no la abre hasta que haya alguno', async () => {
    await mount({ users: [] });
    expect(tours.startIfFirstTime).not.toHaveBeenCalled();

    users.set([user('u1', 'Ana')]);
    await fixture.whenStable();
    expect(tours.startIfFirstTime).toHaveBeenCalledTimes(1);
  });

  it('al salir de la pantalla quita su guía', async () => {
    await mount();
    fixture.destroy();

    expect(tours.clearActive).toHaveBeenCalledExactlyOnceWith('usuarios');
  });

  it('marca la barra de filtros y las celdas solo de la primera fila', async () => {
    await mount();
    const rows = Array.from(el.querySelectorAll<HTMLElement>('tbody tr.clickable-row'));
    const marks = (row: HTMLElement) => Array.from(row.querySelectorAll('[data-tour]')).map((n) => n.getAttribute('data-tour'));

    expect(el.querySelectorAll('[data-tour="users-filters"]')).toHaveLength(1);
    expect(toolbarSelects()).toHaveLength(2);
    expect(rows).toHaveLength(2);
    expect(rows[0].hasAttribute('data-tour')).toBe(false);
    expect(marks(rows[0])).toEqual(['users-user', 'users-status', 'users-roles', 'users-row-actions']);
    expect(rows[0].querySelector('[data-tour="users-row-actions"]')!.classList).toContain('row-actions');
    expect(marks(rows[1])).toEqual([]);
  });

  it('cada paso con elemento propio de la pantalla lo encuentra en el DOM', async () => {
    await mount();
    // Los botones viven en el header y "Ver guía" en el menú: fuera de este componente.
    const outside = ['[data-tour="users-new"]', '[data-tour="users-history"]', '[data-tour="tour-replay"]'];
    const missing = registered()
      .steps.filter((s) => s.element && !outside.includes(s.element))
      .filter((s) => el.querySelectorAll(s.element!).length !== 1)
      .map((s) => s.element);

    expect(missing).toEqual([]);
  });

  it('un usuario sin roles muestra "Sin rol" resaltado; con roles, no', async () => {
    await mount({ users: [{ ...user('u1', 'Ana'), roleIds: [] }, user('u2', 'Beto')] });
    const selects = Array.from(el.querySelectorAll<HTMLElement>('tbody nz-select.role-select'));

    expect(selects[0].classList).toContain('role-select--empty');
    expect(selects[0].textContent).toContain('Sin rol');
    expect(selects[1].classList).not.toContain('role-select--empty');
    expect(selects[1].textContent).not.toContain('Sin rol');
  });

  it('un teléfono vacío se muestra como "—"', async () => {
    await mount({ users: [{ ...user('u1', 'Ana'), phone: '' }, user('u2', 'Beto')] });
    const phones = Array.from(el.querySelectorAll('tbody tr.clickable-row')).map((r) => r.children[3].textContent!.trim());

    expect(phones).toEqual(['—', '3001234567']);
  });

  it('los botones del header llevan la marca de su paso', async () => {
    await mount();
    const view = TestBed.inject(PageHeaderService).header()!.actions!.createEmbeddedView({});
    view.detectChanges();
    const actions = view.rootNodes.find((n): n is HTMLElement => n instanceof HTMLElement)!;
    const marked = (name: string) => actions.querySelectorAll<HTMLElement>(`[data-tour="${name}"]`);

    expect(marked('users-new')).toHaveLength(1);
    expect(marked('users-new')[0].textContent).toContain('Nuevo usuario');
    expect(marked('users-history')).toHaveLength(1);
    expect(marked('users-history')[0].textContent).toContain('Historial');
    expect(actions.querySelectorAll('[data-tour="users-actions"]')).toHaveLength(0);
    view.destroy();
  });

  it('el paso de filtros despliega y cierra solo los selectores de rol y estado', async () => {
    await mount();
    const filters = registered().steps.find((s) => s.element === '[data-tour="users-filters"]')!;
    const openSelects = () => Array.from(el.querySelectorAll('nz-select.ant-select-open'));

    filters.onEnter!();
    await fixture.whenStable();
    expect(openSelects()).toEqual(toolbarSelects());

    filters.onLeave!();
    await fixture.whenStable();
    expect(openSelects()).toEqual([]);
  });

  it('el paso de roles despliega solo el selector de roles de la primera fila', async () => {
    await mount();
    const roles = registered().steps.find((s) => s.element === '[data-tour="users-roles"]')!;
    const rowSelects = () => Array.from(el.querySelectorAll('tbody nz-select.role-select'));
    const openRowSelects = () => rowSelects().filter((n) => n.classList.contains('ant-select-open'));

    roles.onEnter!();
    await fixture.whenStable();
    expect(rowSelects()).toHaveLength(2);
    expect(openRowSelects()).toEqual([rowSelects()[0]]);
    expect(toolbarSelects().some((n) => n.classList.contains('ant-select-open'))).toBe(false);

    roles.onLeave!();
    await fixture.whenStable();
    expect(openRowSelects()).toEqual([]);
  });

  it('el paso de estado abre solo el menú de estado de la primera fila', async () => {
    await mount();
    const status = registered().steps.find((s) => s.element === '[data-tour="users-status"]')!;
    const menusOpen = () =>
      fixture.debugElement.queryAll(By.directive(StatusChip)).map((d) => (d.componentInstance as StatusChip).open());

    expect(menusOpen()).toEqual([false, false]);
    status.onEnter!();
    await fixture.whenStable();
    expect(menusOpen()).toEqual([true, false]);

    status.onLeave!();
    await fixture.whenStable();
    expect(menusOpen()).toEqual([false, false]);
  });
});
