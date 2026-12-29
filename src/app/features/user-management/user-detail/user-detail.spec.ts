import { WritableSignal, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormControl, FormGroup } from '@angular/forms';
import { provideRouter } from '@angular/router';
import { provideNzDateFnsAdapter } from 'ng-zorro-antd/core/time';
import { es_ES, provideNzI18n } from 'ng-zorro-antd/i18n';
import { NzMessageService } from 'ng-zorro-antd/message';
import { NzModalService } from 'ng-zorro-antd/modal';
import { of } from 'rxjs';
import { AccessCatalogService } from '../../../core/auth/access-catalog.service';
import { AccessControlService } from '../../../core/auth/access-control.service';
import { ACTIVE_COUNTRY, provideCountry } from '../../../core/country/active-country';
import { PageHeaderService } from '../../../core/layout/header/page-header.service';
import {
  OrganizationCatalogKind,
  OrganizationCatalogService,
  UbicacionCatalogEntry,
} from '../../../core/services/organization-catalog.service';
import { CatalogEntry } from '../../../shared/models/catalog-entry.model';
import { AuditLogService } from '../data/audit-log.service';
import { MOCK_USERS } from '../../../../testing/fixtures/users.fixture';
import { AppUser } from '../data/user-management.model';
import { UserManagementService } from '../data/user-management.service';
import { UsersApiService } from '../data/users-api.service';
import { UserDetail } from './user-detail';

const SUBSIDIARIAS: CatalogEntry[] = [
  { id: 1, nombre: 'Coctel del Mar SA' },
  { id: 2, nombre: 'Otra Empresa' },
];

const UBICACIONES: UbicacionCatalogEntry[] = [
  { id: 100, nombre: 'Chapinero', subsidiariaId: 1 },
  { id: 101, nombre: 'Centro', subsidiariaId: 1 },
  { id: 200, nombre: 'Usaquén', subsidiariaId: 2 },
];

// Doble con el mismo contrato que `OrganizationCatalogService` para subsidiarias y ubicaciones.
function organizationDouble() {
  const options = (kind: OrganizationCatalogKind): readonly CatalogEntry[] =>
    kind === 'subsidiarias' ? SUBSIDIARIAS : kind === 'ubicaciones' ? UBICACIONES : [];
  return {
    subsidiarias: signal(SUBSIDIARIAS),
    ubicaciones: signal(UBICACIONES),
    loading: signal(false),
    ensureLoaded: vi.fn(),
    options,
    find: (kind: OrganizationCatalogKind, id: number) => options(kind).find((e) => e.id === id) ?? null,
    ubicacionesFor: (ids: readonly number[]) => (ids.length ? UBICACIONES.filter((u) => ids.includes(u.subsidiariaId)) : []),
    pruneUbicaciones: (ubicacionIds: readonly number[], ids: readonly number[]) => {
      if (!ids.length) return [];
      return ubicacionIds.filter((id) => {
        const ubicacion = UBICACIONES.find((u) => u.id === id);
        return !ubicacion || ids.includes(ubicacion.subsidiariaId);
      });
    },
  };
}

interface Internals {
  infoForm: FormGroup<{ phone: FormControl<string> }>;
  orgForm: FormGroup<{ ubicacionIds: FormControl<number[]>; subsidiariaIds: FormControl<number[]> }>;
  editUbicacionOptions(): CatalogEntry[];
  onEditClick(): void;
  onCancelEditClick(): void;
  onEditSubsidiariasChange(ids: number[]): void;
}

// Cuenta sin `backendUserId`: no pide `GET /users/{id}` ni historial.
function user(overrides: Partial<AppUser> = {}): AppUser {
  return { ...MOCK_USERS[0], id: 'u-test', backendUserId: null, subsidiariaIds: [], ubicacionIds: [], ...overrides };
}

describe('UserDetail · subsidiarias y ubicaciones', () => {
  let fixture: ComponentFixture<UserDetail>;
  let cmp: Internals;
  let users: WritableSignal<AppUser[]>;

  async function mount(initial: AppUser): Promise<void> {
    users = signal([initial]);
    TestBed.configureTestingModule({
      imports: [UserDetail],
      providers: [
        provideRouter([]),
        provideCountry(ACTIVE_COUNTRY),
        provideNzI18n(es_ES),
        provideNzDateFnsAdapter(),
        { provide: OrganizationCatalogService, useValue: organizationDouble() },
        {
          provide: UserManagementService,
          useValue: {
            allUsers: users,
            findUser: (id: string) => users().find((u) => u.id === id) ?? null,
            findByBackendUserId: () => null,
            managerCandidates: signal([]),
            currentAppUser: signal(null),
            syncFromBackend: vi.fn(),
            loaded: signal(true),
            leavesNoActiveAdmin: () => false,
          },
        },
        { provide: UsersApiService, useValue: { getUserDetail: vi.fn() } },
        {
          provide: AccessCatalogService,
          useValue: {
            roleOptions: signal([]),
            permissionGroups: signal([]),
            loading: signal(false),
            permissionLabel: (key: string) => key,
            defaultPermissionsForRoles: () => [],
          },
        },
        { provide: AccessControlService, useValue: { hasPermission: () => false } },
        { provide: AuditLogService, useValue: { listForUser: vi.fn(() => of({ entries: [], totalElements: 0 })) } },
        { provide: PageHeaderService, useValue: { bind: vi.fn() } },
        { provide: NzMessageService, useValue: { success: vi.fn(), error: vi.fn(), info: vi.fn() } },
        { provide: NzModalService, useValue: { confirm: vi.fn() } },
      ],
    });
    fixture = TestBed.createComponent(UserDetail);
    fixture.componentRef.setInput('userId', initial.id);
    cmp = fixture.componentInstance as unknown as Internals;
    await fixture.whenStable();
  }

  const ubicaciones = () => cmp.orgForm.controls.ubicacionIds;
  const ubicacionesSelect = () =>
    (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('nz-select[formcontrolname="ubicacionIds"]');

  it('sin subsidiarias asignadas Ubicaciones queda bloqueado y sin opciones', async () => {
    await mount(user());

    expect(ubicaciones().disabled).toBe(true);
    expect(cmp.editUbicacionOptions()).toEqual([]);
  });

  it('con subsidiaria asignada Ubicaciones está habilitado y solo ofrece las suyas', async () => {
    await mount(user({ subsidiariaIds: [1], ubicacionIds: [100] }));

    expect(ubicaciones().enabled).toBe(true);
    expect(ubicaciones().value).toEqual([100]);
    expect(cmp.editUbicacionOptions().map((u) => u.id)).toEqual([100, 101]);
  });

  it('en edición el select de ubicaciones se ve bloqueado sin subsidiaria y se habilita al elegirla', async () => {
    await mount(user());
    cmp.onEditClick();
    await fixture.whenStable();
    expect(ubicacionesSelect()!.classList).toContain('ant-select-disabled');

    cmp.onEditSubsidiariasChange([2]);
    await fixture.whenStable();

    expect(ubicacionesSelect()!.classList).not.toContain('ant-select-disabled');
    expect(cmp.editUbicacionOptions().map((u) => u.id)).toEqual([200]);
  });

  it('quitar todas las subsidiarias vacía y bloquea Ubicaciones', async () => {
    await mount(user({ subsidiariaIds: [1], ubicacionIds: [100, 101] }));
    cmp.onEditClick();

    cmp.onEditSubsidiariasChange([]);
    await fixture.whenStable();

    expect(ubicaciones().value).toEqual([]);
    expect(ubicaciones().disabled).toBe(true);
  });

  it('cancelar la edición restaura lo guardado y vuelve a habilitar Ubicaciones', async () => {
    await mount(user({ subsidiariaIds: [1], ubicacionIds: [100] }));
    cmp.onEditClick();
    cmp.onEditSubsidiariasChange([]);
    await fixture.whenStable();

    cmp.onCancelEditClick();
    await fixture.whenStable();

    expect(ubicaciones().enabled).toBe(true);
    expect(ubicaciones().value).toEqual([100]);
  });

  it('el estado es de solo lectura y solo se puede cambiar en edición', async () => {
    await mount(user());
    const chip = () => (fixture.nativeElement as HTMLElement).querySelector('app-status-chip');
    expect(chip()).toBeNull();

    cmp.onEditClick();
    await fixture.whenStable();

    expect(chip()).not.toBeNull();
  });

  it('cambiar el estado en edición no pisa lo escrito sin guardar', async () => {
    await mount(user({ status: 'active', subsidiariaIds: [1], ubicacionIds: [100] }));
    cmp.onEditClick();
    cmp.infoForm.controls.phone.setValue('3001234567');
    cmp.infoForm.controls.phone.markAsDirty();
    cmp.onEditSubsidiariasChange([2]);
    await fixture.whenStable();

    users.update(([u]) => [{ ...u, status: 'inactive' }]);
    await fixture.whenStable();

    expect(cmp.infoForm.controls.phone.value).toBe('3001234567');
    expect(cmp.editUbicacionOptions().map((u) => u.id)).toEqual([200]);
  });
});
