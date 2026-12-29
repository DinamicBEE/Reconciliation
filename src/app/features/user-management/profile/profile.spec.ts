import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNzDateFnsAdapter } from 'ng-zorro-antd/core/time';
import { es_ES, provideNzI18n } from 'ng-zorro-antd/i18n';
import { MOCK_USERS } from '../../../../testing/fixtures/users.fixture';
import { AccessCatalogService } from '../../../core/auth/access-catalog.service';
import { AccessControlService } from '../../../core/auth/access-control.service';
import { AuthService } from '../../../core/auth/auth.service';
import { ACTIVE_COUNTRY, provideCountry } from '../../../core/country/active-country';
import { AppUser } from '../data/user-management.model';
import { UserManagementService } from '../data/user-management.service';
import { Profile } from './profile';

describe('Profile', () => {
  const appUser = signal<AppUser | null>(null);
  const syncFromBackend = vi.fn();
  let fixture: ComponentFixture<Profile>;

  async function mount(canManageUsers: boolean): Promise<void> {
    appUser.set(null);
    syncFromBackend.mockClear();
    TestBed.configureTestingModule({
      imports: [Profile],
      providers: [
        provideCountry(ACTIVE_COUNTRY),
        provideNzI18n(es_ES),
        provideNzDateFnsAdapter(),
        {
          provide: AuthService,
          useValue: {
            currentUser: signal({
              username: 'ana@conciliacion.mx',
              displayName: 'Ana Ruiz',
              roles: ['TESORERIA'],
              subsidiarias: [],
              ubicaciones: [{ id: 1, nombre: 'Chapinero' }],
            }),
          },
        },
        { provide: AccessControlService, useValue: { hasPermission: () => canManageUsers } },
        { provide: AccessCatalogService, useValue: { roleLabel: (id: string) => id } },
        { provide: UserManagementService, useValue: { currentAppUser: appUser, syncFromBackend } },
      ],
    });
    fixture = TestBed.createComponent(Profile);
    await fixture.whenStable();
  }

  const text = () => (fixture.nativeElement as HTMLElement).textContent ?? '';

  it('sin manage_users muestra los datos de la sesión y no pide la lista', async () => {
    await mount(false);

    expect(syncFromBackend).not.toHaveBeenCalled();
    expect(text()).toContain('Ana Ruiz');
    expect(text()).toContain('ana@conciliacion.mx');
    expect(text()).toContain('Chapinero');
  });

  it('con manage_users pide la lista y muestra el registro completo cuando llega, sin "Editar"', async () => {
    await mount(true);
    expect(syncFromBackend).toHaveBeenCalledOnce();

    appUser.set(MOCK_USERS[0]);
    await fixture.whenStable();

    expect(text()).toContain('Dirección');
    expect(text()).not.toContain('Editar');
  });
});
