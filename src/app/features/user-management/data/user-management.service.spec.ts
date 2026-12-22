import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { AuthService } from '../../../core/auth/auth.service';
import { MOCK_USERS } from '../../../../testing/fixtures/users.fixture';
import { AppUser, LAST_ADMIN_MESSAGE, MANAGER_PERMISSION, RoleId } from './user-management.model';
import { CreateUserInput, UserManagementService, localUserId } from './user-management.service';
import { NewUserResult, UsersApiService } from './users-api.service';

function newUserResult(id: number, roles: RoleId[], permissions: string[]): NewUserResult {
  return {
    id,
    email: `persona${id}@conciliacion.mx`,
    displayName: `Persona ${id}`,
    roles,
    permissions,
    subsidiarias: [],
    ubicaciones: [],
    mustChangePassword: true,
    temporaryPassword: 'Temporal-123',
  };
}

function input(roleIds: RoleId[]): CreateUserInput {
  return {
    firstName: 'Persona',
    lastName: 'Nueva',
    email: 'persona@conciliacion.mx',
    phone: '',
    roleIds,
    status: 'active',
    subsidiariaIds: [],
    ubicacionIds: [],
    managerId: null,
  };
}

describe('UserManagementService · candidatos a responsable', () => {
  let service: UserManagementService;
  let usersApi: { createUser: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    usersApi = { createUser: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthService, useValue: { currentUser: signal(null), renewSession: vi.fn(() => of(null)) } },
        { provide: UsersApiService, useValue: usersApi },
      ],
    });
    service = TestBed.inject(UserManagementService);
    // El servicio arranca vacío: se siembra el registro con los usuarios de prueba.
    service['usersSignal'].set([...MOCK_USERS]);
  });

  const ids = (users: readonly AppUser[]) => users.map((u) => u.id);

  it('el permiso que habilita a un responsable es manage_users', () => {
    expect(MANAGER_PERMISSION).toBe('manage_users');
  });

  it('son exactamente los usuarios con el permiso manage_users, en el orden del registro', () => {
    const expected = MOCK_USERS.filter((u) => u.permissions.includes('manage_users'));

    expect(expected.length).toBeGreaterThan(0);
    expect(ids(service.managerCandidates())).toEqual(ids(expected));
  });

  it('incluye a quien tiene manage_users sin el rol ADMIN', () => {
    const withoutAdmin = service.managerCandidates().filter((u) => !u.roleIds.includes('ADMIN'));

    expect(withoutAdmin.length).toBeGreaterThan(0);
    for (const user of withoutAdmin) expect(user.permissions).toContain('manage_users');
  });

  it('excluye a quien no tiene manage_users, aunque tenga otros permisos', () => {
    const others = MOCK_USERS.filter((u) => !u.permissions.includes('manage_users'));

    expect(others.length).toBeGreaterThan(0);
    for (const user of others) expect(ids(service.managerCandidates())).not.toContain(user.id);
  });

  it('un rol con nombre de administrador no basta: decide el permiso que asigna el backend', () => {
    usersApi.createUser.mockReturnValue(of(newUserResult(900, ['ADMIN'], ['view_dashboard'])));

    let created: AppUser | undefined;
    service.createUser(input(['ADMIN'])).subscribe((u) => (created = u));

    expect(created!.roleIds).toEqual(['ADMIN']);
    expect(service.managerCandidates()).not.toContain(created);
  });

  it('un usuario nuevo con manage_users y un rol cualquiera se vuelve candidato', () => {
    usersApi.createUser.mockReturnValue(of(newUserResult(901, ['TESORERIA'], ['view_reconciliation', 'manage_users'])));

    let created: AppUser | undefined;
    service.createUser(input(['TESORERIA'])).subscribe((u) => (created = u));

    expect(service.managerCandidates()[0]).toBe(created);
  });
});

describe('UserManagementService · último administrador y sincronización', () => {
  let service: UserManagementService;
  let usersApi: Record<string, ReturnType<typeof vi.fn>>;

  const admin = (id: string, over: Partial<AppUser> = {}): AppUser => ({
    ...MOCK_USERS[0],
    id,
    backendUserId: Number(id.slice(1)),
    status: 'active',
    permissions: ['manage_users', 'manage_roles', 'view_audit_log'],
    ...over,
  });

  beforeEach(() => {
    usersApi = {
      listAllUsers: vi.fn(() => of([])),
      updateUserRoles: vi.fn(),
      changeStatus: vi.fn(),
      deleteUser: vi.fn(),
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthService, useValue: { currentUser: signal(null), renewSession: vi.fn(() => of(null)) } },
        { provide: UsersApiService, useValue: usersApi },
      ],
    });
    service = TestBed.inject(UserManagementService);
  });

  // Siembra la lista como si ya hubiera terminado la sincronización.
  function seed(users: AppUser[]): void {
    service['usersSignal'].set(users);
    service['listSynced'].set(true);
  }

  it('el id de ruta se deriva del id del backend', () => {
    expect(localUserId(7)).toBe('u0007');
    expect(localUserId(12345)).toBe('u12345');
  });

  it('loaded es false hasta que responde GET /users', () => {
    expect(service.loaded()).toBe(false);
    service.syncFromBackend();
    expect(service.loaded()).toBe(true);
  });

  it('con un solo administrador activo, quitarle permisos, inactivarlo o darlo de baja deja al portal sin administrador', () => {
    seed([admin('u0001'), admin('u0002', { status: 'inactive' })]);

    expect(service.leavesNoActiveAdmin('u0001', { permissions: ['view_audit_log'] })).toBe(true);
    expect(service.leavesNoActiveAdmin('u0001', { status: 'blocked' })).toBe(true);
    expect(service.leavesNoActiveAdmin('u0001', null)).toBe(true);
    expect(service.leavesNoActiveAdmin('u0001', { permissions: ['manage_users', 'manage_roles'] })).toBe(false);
  });

  it('con otro administrador activo el cambio se permite', () => {
    seed([admin('u0001'), admin('u0002')]);

    expect(service.leavesNoActiveAdmin('u0001', null)).toBe(false);
  });

  it('quitar el último rol no llama al backend y devuelve el selector a los roles guardados', () => {
    seed([admin('u0001')]);
    const before = service.findUser('u0001')!.roleIds;

    let error: unknown;
    service.changeRoles('u0001', [], []).subscribe({ error: (e) => (error = e) });

    const after = service.findUser('u0001')!.roleIds;
    expect(usersApi['updateUserRoles']).not.toHaveBeenCalled();
    expect((error as Error).message).toBe('Selecciona al menos un rol.');
    expect(after).toEqual(before);
    // Arreglo nuevo: sin él, ngModel no detecta el cambio y el selector se queda vacío.
    expect(after).not.toBe(before);
  });

  it('la lista sale por nombre sin importar el orden de llegada ni los acentos', () => {
    const named = (id: string, firstName: string) => admin(id, { firstName, lastName: 'Pérez' });
    seed([named('u0003', 'Zoe'), named('u0001', 'Óscar'), named('u0002', 'Pablo'), named('u0004', 'ana')]);

    expect(service.filteredUsers().map((u) => u.firstName)).toEqual(['ana', 'Óscar', 'Pablo', 'Zoe']);
  });

  it('changeRoles no llama al backend si dejaría al portal sin administrador', () => {
    seed([admin('u0001')]);

    let error: unknown;
    service.changeRoles('u0001', ['AUXILIAR' as RoleId], ['view_dashboard']).subscribe({ error: (e) => (error = e) });

    expect(usersApi['updateUserRoles']).not.toHaveBeenCalled();
    expect((error as Error).message).toBe(LAST_ADMIN_MESSAGE);
  });

  it('setStatus y deleteUser tampoco llaman al backend con el último administrador', () => {
    seed([admin('u0001')]);

    service.setStatus('u0001', 'inactive').subscribe({ error: () => {} });
    service.deleteUser('u0001').subscribe({ error: () => {} });

    expect(usersApi['changeStatus']).not.toHaveBeenCalled();
    expect(usersApi['deleteUser']).not.toHaveBeenCalled();
  });
});
