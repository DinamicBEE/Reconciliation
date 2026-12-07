import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive } from '@angular/router';
import { filter, map } from 'rxjs';
import { NzTooltipModule } from 'ng-zorro-antd/tooltip';
import { MenuService } from '../../services/menu.service';
import { AccessControlService } from '../../auth/access-control.service';
import { AuthService } from '../../auth/auth.service';
import { TourService } from '../../tour/tour.service';
import { PermissionKey } from '../../../shared/models/access.model';

/** Una bitácora del submenú: ruta, etiqueta y permiso que la muestra. */
interface LogLink {
  path: string;
  label: string;
  permission: PermissionKey;
}

// Orden del submenú "Bitácoras" (DED §5 y 7.16); cada ruta exige el mismo permiso.
const LOG_LINKS: readonly LogLink[] = [
  { path: '/bitacoras/captura', label: 'Captura', permission: 'view_logs' },
  { path: '/bitacoras/contabilizacion', label: 'Contabilización', permission: 'view_logs' },
  { path: '/bitacoras/intentos', label: 'Historial de intentos', permission: 'view_logs' },
  { path: '/bitacoras/replica-articulos', label: 'Réplica de artículos', permission: 'retry_item_replication' },
  { path: '/bitacoras/administracion', label: 'Administración', permission: 'view_audit_log' },
];

/**
 * Menú lateral: navegación entre módulos, submenú "Bitácoras"; "Ver guía" y "Cerrar sesión" al pie.
 *
 * @remarks Contraído muestra solo iconos; expandido agrega la etiqueta. Estado en {@link MenuService}.
 * @see docs/codigo/layout-y-tema.md#menu-lateral
 */
@Component({
  selector: 'app-menu',
  imports: [RouterLink, RouterLinkActive, NzTooltipModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './menu.html',
  styleUrl: './menu.scss',
})
export class Menu {
  protected readonly menu = inject(MenuService);
  protected readonly access = inject(AccessControlService);
  protected readonly tours = inject(TourService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  private readonly url = toSignal(
    this.router.events.pipe(
      filter((event): event is NavigationEnd => event instanceof NavigationEnd),
      map((event) => event.urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );

  protected readonly logLinks = computed(() => LOG_LINKS.filter((link) => this.access.hasPermission(link.permission)));
  protected readonly onLogsRoute = computed(() => this.url().startsWith('/bitacoras'));
  private readonly logsOpenState = signal(false);
  /** El submenú solo se despliega con el menú expandido; contraído, el grupo se marca activo. */
  protected readonly logsShown = computed(() => this.menu.expanded() && this.logsOpenState());

  constructor() {
    // Entrar a una bitácora abre su grupo.
    effect(() => {
      if (this.onLogsRoute()) untracked(() => this.logsOpenState.set(true));
    });
  }

  protected toggleLogs(): void {
    if (!this.menu.expanded()) {
      this.menu.toggle();
      this.logsOpenState.set(true);
      return;
    }
    this.logsOpenState.update((open) => !open);
  }

  // Expandido el label ya dice "Ver guía": el tooltip solo aparece para explicar por qué no hay guía.
  protected readonly tourTooltip = computed(() => {
    if (!this.tours.hasActive()) return 'Esta pantalla aún no tiene guía';
    return this.menu.expanded() ? null : `Ver guía: ${this.tours.active()!.label}`;
  });

  protected onReplayTour(): void {
    void this.tours.start();
  }

  protected onLogout(): void {
    this.auth.logout();
    this.router.navigateByUrl('/login');
  }
}
