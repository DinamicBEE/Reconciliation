import { TestBed } from '@angular/core/testing';
import { AccessCatalogService } from '../../../core/auth/access-catalog.service';
import { AuditLogEntry } from '../data/user-management.model';
import { AuditDetail } from './audit-detail';

const ENTRY: AuditLogEntry = {
  id: 1,
  timestamp: '2026-10-01T10:00:00',
  actorName: 'Ana Admin',
  bySelf: false,
  targetBackendUserId: 9,
  targetUserName: 'Beto Usuario',
  action: 'permissions_changed',
  detail: 'Agregados: []; quitados: []',
  previousValue: null,
  newValue: null,
};

describe('AuditDetail', () => {
  async function render(entry: Partial<AuditLogEntry>) {
    await TestBed.configureTestingModule({
      imports: [AuditDetail],
      providers: [
        {
          provide: AccessCatalogService,
          useValue: { permissionLabel: (c: string) => `Permiso ${c}`, roleLabel: (c: string) => `Nombre ${c}` },
        },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(AuditDetail);
    fixture.componentRef.setInput('entry', { ...ENTRY, ...entry });
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const texts = (selector: string) => Array.from(el.querySelectorAll(selector)).map((n) => n.textContent!.trim());
    return { el, lines: texts('.audit-detail__line'), context: texts('.audit-detail__context'), items: texts('li') };
  }

  it('resume los permisos agregados con sus nombres, sin la lista vacía de quitados', async () => {
    const { lines, items } = await render({ previousValue: ['a'], newValue: ['a', 'b', 'c', 'd', 'e'] });

    expect(lines).toEqual(['Se agregaron 4 permisos: Permiso b, Permiso c, Permiso d y 1 más']);
    expect(items).toEqual([
      'Permiso a',
      'Permiso a',
      'Permiso b (agregado)',
      'Permiso c (agregado)',
      'Permiso d (agregado)',
      'Permiso e (agregado)',
    ]);
  });

  it('separa lo agregado de lo quitado, en singular', async () => {
    const { lines } = await render({ previousValue: ['a'], newValue: ['b'] });

    expect(lines).toEqual(['Se agregó 1 permiso: Permiso b', 'Se quitó 1 permiso: Permiso a']);
  });

  it('un cambio de rol usa los nombres de los roles y marca "Ninguno"', async () => {
    const { lines, items } = await render({ action: 'role_changed', previousValue: [], newValue: ['AUX'] });

    expect(lines).toEqual(['Rol asignado: Nombre AUX']);
    expect(items).toEqual(['Ninguno', 'Nombre AUX (agregado)']);
  });

  it.each([
    ['role_permissions_changed', 'Permisos del rol AUX. Agregados: [a]; quitados: []', 'Rol: Nombre AUX'],
    ['permissions_changed', 'Por edicion del rol AUX. Agregados: [a]; quitados: []', 'Por edición del rol Nombre AUX'],
  ])('%s conserva el rol editado', async (action, detail, expected) => {
    const { context } = await render({ action, detail, previousValue: [], newValue: ['a'] });

    expect(context).toEqual([expected]);
  });

  it('sin valores anterior y nuevo muestra el texto del back, sin desplegable', async () => {
    const { el } = await render({ action: 'updated', detail: 'Correo actualizado' });

    expect(el.querySelector('details')).toBeNull();
    expect(el.textContent!.trim()).toBe('Correo actualizado');
  });
});
