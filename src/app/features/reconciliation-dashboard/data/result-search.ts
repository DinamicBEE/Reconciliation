import { Signal, computed, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { map } from 'rxjs';
import { BankReportApiService } from './bank-report-api.service';

/** Búsqueda de la tabla del cruce en el servidor (`GET .../results?search=`). */
export interface ResultSearch {
  /** Texto aplicado ('' = sin búsqueda). */
  readonly term: Signal<string>;
  /** Ids de las filas que encontró el back; `null` sin búsqueda o mientras llega. */
  readonly ids: Signal<ReadonlySet<string> | null>;
  readonly loading: Signal<boolean>;
  readonly failed: Signal<boolean>;
  set(term: string): void;
}

/**
 * Crea la búsqueda por referencia (folio o autorización) del resultado de una conciliación.
 *
 * @remarks La tabla sigue teniendo todas las filas (KPI, marcas, orden); la búsqueda solo decide cuáles se ven.
 * @see docs/codigo/conciliacion.md#reportes-del-banco
 */
export function createResultSearch(reconciliationId: Signal<string | null | undefined>): ResultSearch {
  const api = inject(BankReportApiService);
  const term = signal('');
  const resource = rxResource({
    params: () => {
      const id = reconciliationId();
      const search = term().trim();
      return id && search ? { id, search } : undefined;
    },
    stream: ({ params }) =>
      api.allResults(params.id, { search: params.search }).pipe(map((res) => new Set(res.items.map((i) => String(i.id))))),
  });
  return {
    term: term.asReadonly(),
    ids: computed(() => (term().trim() && resource.hasValue() ? (resource.value() ?? null) : null)),
    loading: resource.isLoading,
    failed: computed(() => !!resource.error()),
    set: (value: string) => term.set(value.trim()),
  };
}
