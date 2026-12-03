import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, Router, RouterStateSnapshot, UrlTree, provideRouter } from '@angular/router';
import { PermissionKey } from '../../shared/models/access.model';
import { AccessControlService } from './access-control.service';
import { permissionGuard } from './permission.guard';

describe('permissionGuard', () => {
  let granted: PermissionKey[];

  beforeEach(() => {
    granted = [];
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        {
          provide: AccessControlService,
          useValue: {
            hasPermission: (key: PermissionKey) => granted.includes(key),
            hasRole: () => false,
            homeRoute: () => '/catalogos',
          },
        },
      ],
    });
  });

  function runGuard(data: Record<string, unknown>) {
    return TestBed.runInInjectionContext(() =>
      permissionGuard({ data } as unknown as ActivatedRouteSnapshot, {} as RouterStateSnapshot),
    );
  }

  function serialize(result: unknown): string {
    expect(result).toBeInstanceOf(UrlTree);
    return TestBed.inject(Router).serializeUrl(result as UrlTree);
  }

  it('sin permiso declarado deja pasar', () => {
    expect(runGuard({})).toBe(true);
  });

  it('con un permiso lo exige', () => {
    expect(serialize(runGuard({ permission: 'view_reconciliation' }))).toBe('/catalogos');
    granted = ['view_reconciliation'];
    expect(runGuard({ permission: 'view_reconciliation' })).toBe(true);
  });

  it('con varios permisos exige todos', () => {
    const data = { permission: ['import_settlements', 'match_reconciliation'] };
    granted = ['import_settlements'];
    expect(serialize(runGuard(data))).toBe('/catalogos');
    granted = ['import_settlements', 'match_reconciliation'];
    expect(runGuard(data)).toBe(true);
  });
});
