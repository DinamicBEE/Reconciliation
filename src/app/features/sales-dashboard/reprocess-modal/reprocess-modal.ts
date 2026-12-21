import { ChangeDetectionStrategy, Component, LOCALE_ID, computed, effect, inject, input, model, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzDatePickerModule } from 'ng-zorro-antd/date-picker';
import { NzMessageService } from 'ng-zorro-antd/message';
import { NzModalModule } from 'ng-zorro-antd/modal';
import { NzSelectModule } from 'ng-zorro-antd/select';
import { COUNTRY_PROFILE } from '../../../core/country/active-country';
import { CatalogService } from '../../../core/services/catalog.service';
import { OrganizationCatalogService } from '../../../core/services/organization-catalog.service';
import { toIsoDate } from '../../../shared/utils/iso-date.util';
import { CaptureJobService } from '../data/capture-job.service';
import { captureScope, captureUnits, describeCaptureJobError } from '../data/capture-result.util';

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Modal "Reprocesar ventas" (CU14): rango de fechas, empresa y ubicación → carga en segundo plano.
 *
 * @remarks Abre con los filtros de la pantalla; "Todas" manda las ubicaciones de la empresa en la sesión.
 * @see docs/codigo/ventas.md#reprocesar
 */
@Component({
  selector: 'app-reprocess-modal',
  imports: [FormsModule, NzModalModule, NzButtonModule, NzDatePickerModule, NzSelectModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './reprocess-modal.html',
  styleUrl: './reprocess-modal.scss',
})
export class ReprocessModal {
  private readonly catalog = inject(CatalogService);
  private readonly organization = inject(OrganizationCatalogService);
  private readonly jobs = inject(CaptureJobService);
  private readonly message = inject(NzMessageService);
  protected readonly country = inject(COUNTRY_PROFILE);
  private readonly locale = inject(LOCALE_ID);

  readonly open = model(false);
  /** Valores con que abre: los filtros de la pantalla. */
  readonly initialRange = input<[Date, Date] | null>(null);
  readonly initialStoreId = input<number | null>(null);

  protected readonly range = signal<[Date, Date] | null>(null);
  protected readonly companyId = signal<number | null>(null);
  protected readonly storeId = signal<number | 'all'>('all');
  protected readonly starting = signal(false);

  protected readonly companyOptions = computed(() =>
    this.catalog.subsidiarias().map((s) => ({ value: s.id, label: s.nombre })),
  );

  // Ubicaciones de la sesión en la empresa elegida; ninguna mientras llega la relación (nunca las de otra empresa).
  private readonly companyStores = computed(() =>
    this.organization.storesOfCompany(this.companyId(), this.catalog.ubicaciones()),
  );
  protected readonly storesLoading = this.organization.ubicacionesLoading;
  // Ubicación con que abrió y cuya empresa aún no se conocía: se completa al llegar la relación.
  private readonly pendingStoreId = signal<number | null>(null);

  protected readonly storeOptions = computed(() => [
    { value: 'all' as const, label: this.country.vocabulary.allLocations },
    ...this.companyStores().map((u) => ({ value: u.id, label: u.nombre })),
  ]);

  protected readonly ubicacionIds = computed(() => {
    const store = this.storeId();
    return store === 'all' ? this.companyStores().map((u) => u.id) : [store];
  });

  protected readonly days = computed(() => {
    const range = this.range();
    return range ? Math.round((startOfDay(range[1]) - startOfDay(range[0])) / DAY_MS) + 1 : 0;
  });

  /** Ubicaciones × días: cada una es una consulta a Facturiza. */
  protected readonly captures = computed(() => this.ubicacionIds().length * this.days());

  /** Alcance antes de iniciar, en la misma unidad que usa la tarjeta de avance. */
  protected readonly scopeHint = computed(() => {
    const scope = captureScope(this.ubicacionIds().length, this.days());
    const total = captureUnits(this.captures(), this.ubicacionIds().length, this.days(), this.locale);
    return `Se ${this.captures() === 1 ? 'consultará' : 'consultarán'} ${scope ? `${scope} = ` : ''}${total}.`;
  });

  protected readonly canStart = computed(
    () => !this.starting() && !this.jobs.running() && this.range() !== null && this.ubicacionIds().length > 0,
  );

  protected readonly jobRunning = this.jobs.running;

  constructor() {
    // Al abrir: precarga los filtros de la pantalla.
    effect(() => {
      if (!this.open()) return;
      untracked(() => this.prefill());
    });
    effect(() => {
      const storeId = this.pendingStoreId();
      if (storeId === null || !this.organization.ubicacionesReady()) return;
      untracked(() => {
        this.pendingStoreId.set(null);
        const companyId = this.organization.companyOf(storeId);
        // Respeta otra empresa ya puesta; la única de la sesión (puesta en el prefill) sí recibe la tienda.
        if (companyId === null || (this.companyId() !== null && this.companyId() !== companyId)) return;
        this.companyId.set(companyId);
        this.storeId.set(storeId);
      });
    });
  }

  private prefill(): void {
    this.organization.ensureLoaded();
    this.range.set(this.initialRange());
    const storeId = this.initialStoreId();
    const companies = this.companyOptions();
    const known = storeId !== null ? this.organization.companyOf(storeId) : null;
    const companyId = known ?? (companies.length === 1 ? companies[0].value : null);
    this.companyId.set(companyId);
    this.storeId.set(storeId !== null && known !== null ? storeId : 'all');
    // Con la relación aún en camino, la empresa de la ubicación se resuelve cuando llegue.
    this.pendingStoreId.set(storeId !== null && known === null ? storeId : null);
  }

  protected onRangeChange(value: [Date, Date] | null): void {
    // La "x" del range-picker emite un array con huecos, no `null`.
    this.range.set(value && value[0] && value[1] ? value : null);
  }

  protected onCompanyChange(companyId: number | null): void {
    this.pendingStoreId.set(null);
    this.companyId.set(companyId);
    this.storeId.set('all');
  }

  protected close(): void {
    if (this.starting()) return;
    this.open.set(false);
  }

  // `POST /sales/capture/jobs`: responde 202 y el avance se ve en la tarjeta de la pantalla.
  protected start(): void {
    const range = this.range();
    if (!this.canStart() || !range) return;
    this.starting.set(true);
    const request = {
      ubicacionIds: this.ubicacionIds(),
      dateFrom: toIsoDate(range[0]),
      dateTo: toIsoDate(range[1]),
    };
    this.jobs.start(request, this.scopeLabel(range)).subscribe({
      next: () => {
        this.starting.set(false);
        this.open.set(false);
        this.message.info('Reproceso iniciado. Puedes seguir trabajando mientras avanza.');
      },
      error: (err: unknown) => {
        this.starting.set(false);
        const msg = describeCaptureJobError(err);
        this.message.create(msg.level, msg.text, { nzDuration: 8000 });
      },
    });
  }

  private scopeLabel(range: [Date, Date]): string {
    const fmt = (d: Date) => toIsoDate(d).split('-').reverse().join('/');
    const period = this.days() === 1 ? fmt(range[0]) : `${fmt(range[0])} – ${fmt(range[1])}`;
    const company = this.companyOptions().find((c) => c.value === this.companyId())?.label ?? '';
    const store = this.storeId();
    const stores =
      store === 'all'
        ? `${this.ubicacionIds().length} ${this.ubicacionIds().length === 1 ? 'ubicación' : 'ubicaciones'}`
        : (this.catalog.findUbicacion(store)?.nombre ?? `#${store}`);
    return [period, company, stores].filter(Boolean).join(' · ');
  }
}

function startOfDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}
