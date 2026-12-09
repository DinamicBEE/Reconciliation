import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { CatalogService } from '../../../core/services/catalog.service';
import { OrganizationCatalogService } from '../../../core/services/organization-catalog.service';
import { CatalogEntry } from '../../../shared/models/catalog-entry.model';
import { LogStoresService } from './log-stores.service';

describe('LogStoresService', () => {
  let session: ReturnType<typeof signal<readonly CatalogEntry[]>>;
  let organization: ReturnType<typeof signal<readonly CatalogEntry[]>>;
  let ensureLoaded: ReturnType<typeof vi.fn>;
  let service: LogStoresService;

  beforeEach(() => {
    session = signal<readonly CatalogEntry[]>([{ id: 7, nombre: 'Centro' }]);
    organization = signal<readonly CatalogEntry[]>([
      { id: 7, nombre: 'Centro (catálogo)' },
      { id: 9, nombre: 'Norte' },
    ]);
    ensureLoaded = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        { provide: CatalogService, useValue: { ubicaciones: session.asReadonly() } },
        { provide: OrganizationCatalogService, useValue: { ubicaciones: organization.asReadonly(), ensureLoaded } },
      ],
    });
    service = TestBed.inject(LogStoresService);
  });

  it('pide el catálogo completo de ubicaciones al crearse', () => {
    expect(ensureLoaded).toHaveBeenCalledTimes(1);
  });

  it('las opciones del filtro son las tiendas de la sesión', () => {
    expect(service.options()).toEqual([{ value: 7, label: 'Centro' }]);

    session.set([...session(), { id: 8, nombre: 'Polanco' }]);

    expect(service.options()).toEqual([
      { value: 7, label: 'Centro' },
      { value: 8, label: 'Polanco' },
    ]);
  });

  it('nombra la tienda con la sesión antes que con el catálogo, y con el catálogo si no es de la sesión', () => {
    expect(service.nameOf(7)).toBe('Centro');
    expect(service.nameOf(9)).toBe('Norte');
  });

  it('una tienda desconocida usa el nombre de respaldo o su id', () => {
    expect(service.nameOf(99, 'Tienda del back')).toBe('Tienda del back');
    expect(service.nameOf(99)).toBe('Tienda 99');
  });

  it('sin id usa el respaldo o "Sin tienda"', () => {
    expect(service.nameOf(null, 'Matriz')).toBe('Matriz');
    expect(service.nameOf(null)).toBe('Sin tienda');
    expect(service.nameOf(null, '')).toBe('Sin tienda');
  });
});
