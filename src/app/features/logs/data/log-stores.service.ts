import { Injectable, computed, inject } from '@angular/core';
import { CatalogService } from '../../../core/services/catalog.service';
import { OrganizationCatalogService } from '../../../core/services/organization-catalog.service';

/**
 * Tiendas de las bitácoras: las de la sesión para el filtro y el catálogo completo para nombrar las filas.
 *
 * @remarks `GET /sales/captures/summary` solo trae `ubicacionId`; el nombre sale de `GET /catalogs/ubicaciones`.
 */
@Injectable({ providedIn: 'root' })
export class LogStoresService {
  private readonly session = inject(CatalogService);
  private readonly organization = inject(OrganizationCatalogService);

  readonly options = computed(() => this.session.ubicaciones().map((u) => ({ value: u.id, label: u.nombre })));
  private readonly names = computed(
    () => new Map([...this.organization.ubicaciones(), ...this.session.ubicaciones()].map((u) => [u.id, u.nombre] as const)),
  );

  constructor() {
    this.organization.ensureLoaded();
  }

  /** Nombre de la tienda; si el catálogo no la trae, su id. */
  nameOf(id: number | null, fallback?: string | null): string {
    if (id === null) return fallback || 'Sin tienda';
    return this.names().get(id) ?? fallback ?? `Tienda ${id}`;
  }
}
