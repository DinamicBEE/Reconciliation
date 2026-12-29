import { WritableSignal, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { PageHeaderService } from '../../../core/layout/header/page-header.service';
import { NzMessageService } from 'ng-zorro-antd/message';
import { ModalOptions, NzModalService } from 'ng-zorro-antd/modal';
import { Subject, of, throwError } from 'rxjs';
import { AccessCatalogService } from '../../../core/auth/access-catalog.service';
import { TourService } from '../../../core/tour/tour.service';
import { RoleDef } from '../../../shared/models/access.model';
import { RolesApiService } from '../data/roles-api.service';
import { AppUser } from '../data/user-management.model';
import { UserManagementService } from '../data/user-management.service';
import { RolesPermissions } from './roles-permissions';
import { ROLES_TOUR } from './roles-permissions.tour';
import { tourRuleViolations } from '../../../../testing/tour-rule';

const ROLES: RoleDef[] = [
  { id: 'ADMIN', label: 'Administrador', description: 'Acceso total al sistema', defaultPermissions: ['manage_users', 'manage_roles'] },
  { id: 'CONTABILIDAD', label: 'Contabilidad', defaultPermissions: ['view_dashboard'] },
  { id: 'COSTOS', label: 'Costos <Sur>', defaultPermissions: [] },
];

const PERMISSION_LABELS: Record<string, string> = {
  manage_users: 'Administrar usuarios',
  manage_roles: 'Administrar roles',
  view_dashboard: 'Ver dashboard',
};

function user(id: string, firstName: string, lastName: string, roleIds: string[]): AppUser {
  return { id, firstName, lastName, avatarUrl: null, roleIds } as unknown as AppUser;
}

describe('RolesPermissions', () => {
  let fixture: ComponentFixture<RolesPermissions>;
  let el: HTMLElement;
  let roles: WritableSignal<RoleDef[]>;
  let loadFailed: WritableSignal<boolean>;
  let loading: WritableSignal<boolean>;
  let tours: { setActive: ReturnType<typeof vi.fn>; clearActive: ReturnType<typeof vi.fn>; startIfFirstTime: ReturnType<typeof vi.fn> };
  let allUsers: WritableSignal<AppUser[]>;
  let catalog: { load: ReturnType<typeof vi.fn> };
  let users: { syncFromBackend: ReturnType<typeof vi.fn> };
  let rolesApi: { deleteRole: ReturnType<typeof vi.fn> };
  let modal: { confirm: ReturnType<typeof vi.fn> };
  let message: { success: ReturnType<typeof vi.fn> };
  let navigate: ReturnType<typeof vi.spyOn>;
  let navigateByUrl: ReturnType<typeof vi.spyOn>;

  beforeEach(async () => {
    roles = signal(ROLES);
    loadFailed = signal(false);
    loading = signal(false);
    tours = { setActive: vi.fn(), clearActive: vi.fn(), startIfFirstTime: vi.fn(() => Promise.resolve()) };
    allUsers = signal([
      user('u2', 'Zoe', 'Alvarez', ['CONTABILIDAD']),
      user('u1', 'Ana', 'Beltrán', ['ADMIN', 'CONTABILIDAD']),
    ]);
    catalog = { load: vi.fn() };
    users = { syncFromBackend: vi.fn() };
    rolesApi = { deleteRole: vi.fn(() => of(null)) };
    modal = { confirm: vi.fn() };
    message = { success: vi.fn() };

    await TestBed.configureTestingModule({
      imports: [RolesPermissions],
      providers: [
        // Ruta hoja con el título, como `app.routes.ts`: el header lo lee de `data`.
        provideRouter([{ path: 'gestion-de-roles', children: [], data: { title: 'Roles y permisos' } }]),
        {
          provide: AccessCatalogService,
          useValue: {
            roles,
            loading,
            loadFailed,
            load: catalog.load,
            permissionGroups: signal([
              { group: 'Resumen de venta', items: [{ key: 'view_dashboard', label: 'Ver dashboard' }] },
              {
                group: 'Usuarios',
                items: [
                  { key: 'manage_users', label: 'Administrar usuarios' },
                  { key: 'manage_roles', label: 'Administrar roles' },
                ],
              },
            ]),
            permissionLabel: (key: string) => PERMISSION_LABELS[key] ?? key,
          },
        },
        { provide: UserManagementService, useValue: { allUsers, syncFromBackend: users.syncFromBackend } },
        { provide: RolesApiService, useValue: rolesApi },
        { provide: NzMessageService, useValue: message },
        // Doble de las guías: driver.js no se abre en estas pruebas.
        { provide: TourService, useValue: tours },
      ],
    });
    // `NzModalModule` (en `imports` del componente) registra su propio
    // `NzModalService` en el injector standalone: se reemplaza ahí también.
    TestBed.overrideProvider(NzModalService, { useValue: modal });
    await TestBed.compileComponents();

    const router = TestBed.inject(Router);
    await router.navigateByUrl('/gestion-de-roles');
    // Sin navegación real: `navigate` (onEdit) y `navigateByUrl` (routerLink).
    navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    navigateByUrl = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);

    fixture = TestBed.createComponent(RolesPermissions);
    el = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();
  });

  const rowsEl = () => Array.from(el.querySelectorAll<HTMLTableRowElement>('tbody tr.clickable-row'));
  const rowOf = (code: string) => rowsEl().find((r) => r.querySelector('.cell-subtitle')?.textContent?.trim() === code)!;
  const deleteButton = (code: string) => rowOf(code).querySelector<HTMLButtonElement>('button[aria-label="Eliminar rol"]')!;
  const editButton = (code: string) => rowOf(code).querySelector<HTMLButtonElement>('button[aria-label="Editar rol"]')!;
  const lastConfirm = () => modal.confirm.mock.calls.at(-1)![0] as ModalOptions;

  describe('renderizado', () => {
    it('sincroniza los usuarios con el backend al entrar', () => {
      expect(users.syncFromBackend).toHaveBeenCalledTimes(1);
    });

    it('le entrega al header el botón "Nuevo rol" (el título es el de la ruta) y no pinta su propio encabezado', () => {
      const page = TestBed.inject(PageHeaderService).header()!;

      expect(page.title).toBe('Roles y permisos');
      expect(page.actions).not.toBeNull();
      expect(el.querySelector('nz-page-header')).toBeNull();
      expect(Array.from(el.querySelectorAll('button')).some((b) => b.textContent?.includes('Nuevo rol'))).toBe(false);
    });

    it('el botón "Nuevo rol" lleva al alta', () => {
      const view = TestBed.inject(PageHeaderService).header()!.actions!.createEmbeddedView({});
      view.detectChanges();
      const button = view.rootNodes.find((n): n is HTMLButtonElement => n instanceof HTMLButtonElement)!;
      button.click();

      expect(button.textContent).toContain('Nuevo rol');
      expect(String(navigateByUrl.mock.calls.at(-1)![0])).toBe('/gestion-de-roles/nuevo');
      view.destroy();
    });

    it('pinta una fila por rol del catálogo con nombre y código', () => {
      expect(rowsEl()).toHaveLength(3);
      expect(rowOf('ADMIN').querySelector('.cell-title')?.textContent?.trim()).toBe('Administrador');
      expect(rowOf('COSTOS').querySelector('.cell-title')?.textContent?.trim()).toBe('Costos <Sur>');
    });

    it('muestra la descripción del rol bajo su código y nada si no tiene', () => {
      const subtitles = (code: string) =>
        Array.from(rowOf(code).querySelectorAll('.cell-subtitle')).map((s) => s.textContent?.trim());
      expect(subtitles('ADMIN')).toEqual(['ADMIN', 'Acceso total al sistema']);
      expect(rowOf('ADMIN').querySelector('.roles-table__description')?.textContent?.trim()).toBe('Acceso total al sistema');
      expect(subtitles('CONTABILIDAD')).toEqual(['CONTABILIDAD']);
      expect(rowOf('CONTABILIDAD').querySelector('.roles-table__description')).toBeNull();
    });

    const moduleChips = (code: string) => Array.from(rowOf(code).querySelectorAll<HTMLButtonElement>('.module-chip'));
    const chipTexts = (code: string) => moduleChips(code).map((c) => c.textContent?.replace(/\s+/g, ' ').trim());

    it('resume los permisos en un chip por módulo con su conteo', () => {
      expect(chipTexts('ADMIN')).toEqual(['Usuarios 2 permisos']);
      expect(chipTexts('CONTABILIDAD')).toEqual(['Resumen de venta 1 permiso']);
    });

    it('un permiso que no está en el catálogo se muestra en "Otros"', async () => {
      roles.set([{ ...ROLES[1], defaultPermissions: ['view_dashboard', 'permiso_nuevo'] } as unknown as RoleDef]);
      await fixture.whenStable();
      expect(chipTexts('CONTABILIDAD')).toEqual(['Resumen de venta 1 permiso', 'Otros 1 permiso']);
    });

    it('el chip abre el detalle con los permisos del módulo y no dispara la edición del rol', async () => {
      const [chip] = moduleChips('ADMIN');
      expect(chip.getAttribute('aria-expanded')).toBe('false');
      chip.click();
      await vi.waitFor(() => expect(document.querySelector('.module-chip__list')).not.toBeNull());
      await fixture.whenStable();

      const items = Array.from(document.querySelectorAll('.module-chip__list li')).map((li) => li.textContent?.trim());
      expect(items).toEqual(['Administrar usuarios', 'Administrar roles']);
      expect(chip.getAttribute('aria-expanded')).toBe('true');
      expect(navigate).not.toHaveBeenCalled();
    });

    it('muestra "Sin permisos" cuando el rol no trae ninguno', () => {
      expect(rowOf('COSTOS').textContent).toContain('Sin permisos');
    });

    it('lista las personas del rol ordenadas por nombre completo, con el conteo', () => {
      const row = rowOf('CONTABILIDAD');
      const names = Array.from(row.querySelectorAll('.user-item__name')).map((a) => a.textContent?.trim());
      expect(names).toEqual(['Ana Beltrán', 'Zoe Alvarez']);
      expect(row.querySelector('.user-container .chip')?.textContent?.replace(/\s+/g, ' ').trim()).toBe('2 usuarios');
    });

    it('usa el singular con un solo usuario y enlaza a su detalle', () => {
      const row = rowOf('ADMIN');
      expect(row.querySelector('.user-container .chip')?.textContent?.replace(/\s+/g, ' ').trim()).toBe('1 usuario');
      expect(row.querySelector<HTMLAnchorElement>('.user-item__name')?.getAttribute('href')).toBe('/usuarios/u1');
    });

    it('muestra "Sin usuarios asignados" cuando nadie tiene el rol', () => {
      expect(rowOf('COSTOS').textContent).toContain('Sin usuarios asignados');
    });

    it('refleja los cambios del catálogo y de los usuarios', async () => {
      roles.set([ROLES[2]]);
      allUsers.set([user('u3', 'Luis', 'Pérez', ['COSTOS'])]);
      await fixture.whenStable();

      expect(rowsEl()).toHaveLength(1);
      expect(rowOf('COSTOS').querySelector('.user-item__name')?.textContent?.trim()).toBe('Luis Pérez');
    });

    it('sin roles muestra el mensaje de vacío', async () => {
      roles.set([]);
      await fixture.whenStable();
      expect(rowsEl()).toHaveLength(0);
      expect(el.textContent).toContain('No hay roles registrados.');
    });

    it('si falló el catálogo muestra el mensaje de error', async () => {
      roles.set([]);
      loadFailed.set(true);
      await fixture.whenStable();
      expect(el.textContent).toContain('No se pudo cargar el catálogo de roles.');
    });
  });

  describe('edición', () => {
    it('al hacer clic en la fila navega a /gestion-de-roles/:code', () => {
      rowOf('CONTABILIDAD').click();
      expect(navigate).toHaveBeenCalledWith(['/gestion-de-roles', 'CONTABILIDAD']);
    });

    it('el botón de editar navega una sola vez (no propaga el clic a la fila)', () => {
      editButton('ADMIN').click();
      expect(navigate).toHaveBeenCalledTimes(1);
      expect(navigate).toHaveBeenCalledWith(['/gestion-de-roles', 'ADMIN']);
    });

    it('el enlace a un usuario abre su detalle y no dispara la edición del rol', () => {
      rowOf('ADMIN').querySelector<HTMLAnchorElement>('.user-item__name')!.click();
      expect(navigateByUrl).toHaveBeenCalledTimes(1);
      expect(String(navigateByUrl.mock.calls[0][0])).toBe('/usuarios/u1');
      expect(navigate).not.toHaveBeenCalled();
    });
  });

  describe('baja', () => {
    it('el botón eliminar está deshabilitado si el rol tiene usuarios', () => {
      expect(deleteButton('ADMIN').disabled).toBe(true);
      expect(deleteButton('CONTABILIDAD').disabled).toBe(true);
      expect(deleteButton('COSTOS').disabled).toBe(false);
    });

    it('pide confirmación con el nombre escapado y no llama al backend todavía', () => {
      deleteButton('COSTOS').click();

      expect(modal.confirm).toHaveBeenCalledTimes(1);
      const options = lastConfirm();
      expect(options.nzTitle).toBe('¿Eliminar este rol?');
      expect(options.nzContent).toContain('<b>Costos &lt;Sur&gt;</b> (COSTOS)');
      expect(options.nzOkText).toBe('Eliminar');
      expect(options.nzOkDanger).toBe(true);
      expect(rolesApi.deleteRole).not.toHaveBeenCalled();
      expect(navigate).not.toHaveBeenCalled();
    });

    it('al confirmar da de baja, avisa y recarga el catálogo', async () => {
      deleteButton('COSTOS').click();
      await (lastConfirm().nzOnOk as () => Promise<void>)();

      expect(rolesApi.deleteRole).toHaveBeenCalledWith('COSTOS');
      expect(message.success).toHaveBeenCalledWith('Rol "Costos <Sur>" eliminado.');
      expect(catalog.load).toHaveBeenCalledTimes(1);
    });

    it('deshabilita el botón mientras la baja está en curso', async () => {
      const response = new Subject<void>();
      rolesApi.deleteRole.mockReturnValue(response);
      deleteButton('COSTOS').click();

      const pending = (lastConfirm().nzOnOk as () => Promise<void>)();
      await fixture.whenStable();
      expect(deleteButton('COSTOS').disabled).toBe(true);

      response.next();
      response.complete();
      await pending;
      await fixture.whenStable();
      expect(deleteButton('COSTOS').disabled).toBe(false);
    });

    it('si el backend falla no avisa éxito ni recarga, y rehabilita el botón', async () => {
      rolesApi.deleteRole.mockReturnValue(throwError(() => new Error('409')));
      deleteButton('COSTOS').click();

      await expect((lastConfirm().nzOnOk as () => Promise<void>)()).resolves.toBeUndefined();
      await fixture.whenStable();

      expect(message.success).not.toHaveBeenCalled();
      expect(catalog.load).not.toHaveBeenCalled();
      expect(deleteButton('COSTOS').disabled).toBe(false);
    });
  });

  describe('guía', () => {
    it('cumple la regla de guías: intro, 6 a 8 pasos de funcionamiento y "Ver guía" (máx. 10)', () => {
      expect(tourRuleViolations(ROLES_TOUR)).toEqual([]);
    });

    const tourMarks = (row: HTMLElement) =>
      Array.from(row.querySelectorAll('[data-tour]')).map((n) => n.getAttribute('data-tour'));

    it('registra ROLES_TOUR y la abre (si es la primera vez) con el catálogo cargado', () => {
      expect(tours.setActive).toHaveBeenCalledExactlyOnceWith(ROLES_TOUR);
      expect(tours.startIfFirstTime).toHaveBeenCalledExactlyOnceWith(ROLES_TOUR);
    });

    it('espera a que termine de cargar el catálogo para abrirla', async () => {
      fixture.destroy();
      tours.startIfFirstTime.mockClear();
      loading.set(true);
      fixture = TestBed.createComponent(RolesPermissions);
      await fixture.whenStable();
      expect(tours.startIfFirstTime).not.toHaveBeenCalled();

      loading.set(false);
      await fixture.whenStable();
      expect(tours.startIfFirstTime).toHaveBeenCalledExactlyOnceWith(ROLES_TOUR);
    });

    it('al salir de la pantalla quita su guía', () => {
      fixture.destroy();

      expect(tours.clearActive).toHaveBeenCalledExactlyOnceWith(ROLES_TOUR.id);
    });

    it('marca la tabla y, solo en la primera fila, nombre, permisos, usuarios y acciones', () => {
      const [first, ...rest] = rowsEl();

      expect(el.querySelector('nz-card[data-tour="roles-table"]')).not.toBeNull();
      expect(tourMarks(first)).toEqual(['roles-name', 'roles-permissions', 'roles-users', 'roles-actions']);
      expect(rest.flatMap(tourMarks)).toEqual([]);
      expect(el.querySelectorAll('[data-tour="roles-permissions"]')).toHaveLength(1);
    });

    it('el botón "Nuevo rol" del header lleva la marca de su paso', () => {
      const view = TestBed.inject(PageHeaderService).header()!.actions!.createEmbeddedView({});
      view.detectChanges();
      const button = view.rootNodes.find((n): n is HTMLButtonElement => n instanceof HTMLButtonElement)!;

      expect(button.getAttribute('data-tour')).toBe('roles-new');
      view.destroy();
    });
  });
});
