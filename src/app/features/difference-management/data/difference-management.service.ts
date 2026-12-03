import { Injectable, Signal, computed, inject, linkedSignal, signal, untracked } from '@angular/core';
import { SettlementTransaction, TenderMedia } from '../../../shared/models/reconciliation-item.model';
import { ResolvedMatchesStore } from '../../../shared/data/resolved-matches.store';
import { MatchCandidate, MatchOrigin } from './difference-management.model';

/** Payload que se enviaría al backend al confirmar el match de una orden. */
export interface SaveResult {
  orderId: string;
  matchedSettlementIds: string[];
  settledAmount: number;
  note: string;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Estado de la resolución manual de una línea: candidatos, selección, nota y guardado.
 *
 * @remarks Se provee en el componente; los candidatos salen del back (`bindSeed`) y del CSV importado.
 * @see docs/codigo/diferencias.md#pantalla
 */
@Injectable()
export class DifferenceManagementService {
  private readonly resolvedMatches = inject(ResolvedMatchesStore);

  // Signals de la línea entregados una vez por `bindOrder`; todo se deriva de ellos (ADR-0002, punto 6).
  private readonly source = signal<{ tenderMedia: Signal<TenderMedia | null>; orderId: Signal<string | null> } | null>(null);
  private readonly tenderMediaSignal = computed(() => this.source()?.tenderMedia() ?? null);
  private readonly orderIdSignal = computed(() => this.source()?.orderId() ?? null);
  // Cambia solo al pasar a otra orden: reinicia la sesión de resolución.
  private readonly orderKey = computed(() => `${this.tenderMediaSignal() ?? ''}|${this.orderIdSignal() ?? ''}`);

  // Movimientos que el back trae ya vinculados (`selected`) y los sugeridos aparte (`suggested`).
  private readonly seed = signal<{ selected: Signal<SettlementTransaction[]>; suggested: Signal<SettlementTransaction[]> } | null>(null);
  private readonly seeded = computed(() => this.seed()?.selected() ?? []);
  private readonly selectionKey = computed(() => `${this.orderKey()}|${this.seeded().map((s) => s.id).join(',')}`);

  private readonly importedSettlements = linkedSignal<string, SettlementTransaction[]>({
    source: this.orderKey,
    computation: () => [],
  });

  // settlement.id -> origen; solo guarda las seleccionadas. Arranca con lo que el back ya vinculó.
  private readonly selection = linkedSignal<string, Map<string, MatchOrigin>>({
    source: this.selectionKey,
    computation: () => new Map(untracked(() => this.seeded()).map((s) => [s.id, 'backend' as MatchOrigin])),
  });

  private readonly noteState = linkedSignal<string, string>({ source: this.orderKey, computation: () => '' });
  readonly note = this.noteState.asReadonly();

  private readonly importErrorsState = linkedSignal<string, string[]>({ source: this.orderKey, computation: () => [] });
  /** Errores por línea de la última importación de CSV. */
  readonly importErrors = this.importErrorsState.asReadonly();
  /** Liquidaciones importadas por CSV en esta sesión. */
  readonly importedCount = computed(() => this.importedSettlements().length);

  /** Vinculadas por el back primero, luego las sugeridas y al final las importadas por CSV, sin repetir. */
  readonly candidates = computed<MatchCandidate[]>(() => {
    const seen = new Set<string>();
    const result: MatchCandidate[] = [];
    const push = (settlement: SettlementTransaction, suggestedByBackend: boolean) => {
      if (seen.has(settlement.id)) return;
      seen.add(settlement.id);
      result.push({ settlement, suggestedByBackend });
    };
    this.seeded().forEach((s) => push(s, true));
    (this.seed()?.suggested() ?? []).forEach((s) => push(s, false));
    this.importedSettlements().forEach((s) => push(s, false));
    return result;
  });

  readonly selectedCount = computed(() => this.selection().size);
  readonly canSave = computed(() => this.selectedCount() > 0 && this.note().trim().length > 0);

  /** Suma en vivo de las liquidaciones seleccionadas. */
  readonly selectedSettledAmount = computed(() => {
    const selectedIds = this.selection();
    let sum = 0;
    for (const candidate of this.candidates()) {
      if (selectedIds.has(candidate.settlement.id)) sum += candidate.settlement.amount;
    }
    return round2(sum);
  });

  /**
   * Conecta el servicio a los signals de la línea; el componente lo llama una vez en su constructor.
   *
   * @remarks Al cambiar de orden, importados, nota y selección se reinician (`linkedSignal` sobre la orden).
   */
  bindOrder(tenderMedia: Signal<TenderMedia | null>, orderId: Signal<string | null>): void {
    this.source.set({ tenderMedia, orderId });
  }

  /** Siembra la lista: `selected` arrancan seleccionadas y `suggested` van detrás sin seleccionar. */
  bindSeed(selected: Signal<SettlementTransaction[]>, suggested: Signal<SettlementTransaction[]>): void {
    this.seed.set({ selected, suggested });
  }

  setImportErrors(errors: string[]): void {
    this.importErrorsState.set(errors);
  }

  importSettlements(rows: SettlementTransaction[]): void {
    this.importedSettlements.update((current) => [...current, ...rows]);
  }

  /** Selecciona o deselecciona una liquidación; toda selección hecha aquí queda como `manual`. */
  toggleCandidate(settlementId: string): void {
    this.selection.update((current) => {
      const next = new Map(current);
      if (next.has(settlementId)) {
        next.delete(settlementId);
      } else {
        next.set(settlementId, 'manual');
      }
      return next;
    });
  }

  isSelected(settlementId: string): boolean {
    return this.selection().has(settlementId);
  }

  originOf(settlementId: string): MatchOrigin | null {
    return this.selection().get(settlementId) ?? null;
  }

  setNote(value: string): void {
    this.noteState.set(value);
  }

  /**
   * Arma el payload del match y lo registra en {@link ResolvedMatchesStore}; no llama al backend.
   *
   * @returns El payload, o `null` si falta la orden o `canSave` es falso.
   * @see docs/codigo/diferencias.md#guardado
   */
  save(): SaveResult | null {
    const orderId = this.orderIdSignal();
    const tenderMedia = this.tenderMediaSignal();
    if (!orderId || !tenderMedia || !this.canSave()) return null;

    const result: SaveResult = {
      orderId,
      matchedSettlementIds: [...this.selection().keys()],
      settledAmount: this.selectedSettledAmount(),
      note: this.note().trim(),
    };

    this.resolvedMatches.resolve(tenderMedia, orderId, {
      settledAmount: result.settledAmount,
      matchedSettlementIds: result.matchedSettlementIds,
      note: result.note,
      resolvedAt: new Date().toISOString(),
    });

    return result;
  }
}
