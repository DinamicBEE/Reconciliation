import { Component, computed, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { PermissionKey } from '../../../shared/models/access.model';
import { AccessControlService } from '../../auth/access-control.service';
import { AuthService } from '../../auth/auth.service';
import { MenuService } from '../../services/menu.service';
import { TourDefinition } from '../../tour/tour.model';
import { TourService } from '../../tour/tour.service';
import { Menu } from './menu';

@Component({ template: '' })
class Stub {}

const ALL_PERMISSIONS: PermissionKey[] = [
  'view_dashboard',
  'view_reconciliation',
  'manage_users',
  'manage_roles',
];

interface MountOptions {
  expanded?: boolean;
  permissions?: PermissionKey[];
  hasRole?: ReturnType<typeof vi.fn>;
  tour?: TourDefinition | null;
}

describe('Menu', () => {
  let fixture: ComponentFixture<Menu>;
  let logout: ReturnType<typeof vi.fn>;
  let toggle: ReturnType<typeof vi.fn>;
  let startTour: ReturnType<typeof vi.fn>;

  async function mount({
    expanded = true,
    permissions = ALL_PERMISSIONS,
    hasRole = vi.fn(() => false),
    tour = null,
  }: MountOptions = {}) {
    logout = vi.fn();
    startTour = vi.fn(() => Promise.resolve());
    const activeTour = signal(tour);
    const expandedState = signal(expanded);
    toggle = vi.fn(() => expandedState.update((open) => !open));
    await TestBed.configureTestingModule({
      imports: [Menu],
      providers: [
        provideRouter([
          { path: 'dashboard', component: Stub },
          { path: 'bitacoras/captura', component: Stub },
        ]),
        // Doble del estado del menú: evita `localStorage` en las pruebas.
        { provide: MenuService, useValue: { expanded: expandedState, toggle } },
        { provide: AuthService, useValue: { logout } },
        // Doble de las guías: driver.js no se carga en estas pruebas.
        {
          provide: TourService,
          useValue: { active: activeTour, hasActive: computed(() => activeTour() !== null), start: startTour },
        },
        {
          provide: AccessControlService,
          useValue: { hasPermission: (key: PermissionKey) => permissions.includes(key), hasRole },
        },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(Menu);
    fixture.detectChanges();
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  async function hover(target: HTMLElement): Promise<string> {
    target.dispatchEvent(new MouseEvent('mouseenter'));
    await new Promise((resolve) => setTimeout(resolve, 400)); // retardo de apertura de nz-tooltip
    fixture.detectChanges();
    return document.querySelector('.ant-tooltip')?.textContent?.trim() ?? '';
  }

  describe('enlace "Roles y permisos"', () => {
    const rolesLink = (el: HTMLElement) =>
      el.querySelector<HTMLAnchorElement>('a[href="/gestion-de-roles"]');

    it('con manage_roles y sin el rol ADMIN muestra el enlace', async () => {
      const hasRole = vi.fn(() => false);
      const el = await mount({ permissions: ['manage_roles'], hasRole });

      expect(rolesLink(el)).not.toBeNull();
      expect(rolesLink(el)!.textContent).toContain('Roles y permisos');
      expect(hasRole).not.toHaveBeenCalled();
    });

    it('sin manage_roles no muestra el enlace aunque pueda administrar usuarios', async () => {
      const el = await mount({ permissions: ['manage_users'] });

      expect(rolesLink(el)).toBeNull();
    });

    it('sin permisos no muestra el enlace', async () => {
      const el = await mount({ permissions: [], hasRole: vi.fn(() => true) }); // aunque tuviera cualquier rol

      expect(rolesLink(el)).toBeNull();
    });
  });

  describe('tooltips de navegación', () => {
    const NAMES = [
      'Dashboard',
      'Conciliación',
      'Catálogos',
      'Usuarios',
      'Roles y permisos',
      'Cerrar sesión',
    ];

    const items = (el: HTMLElement) =>
      Array.from(el.querySelectorAll<HTMLElement>('.app-menu__link')).filter((e) =>
        NAMES.includes(e.getAttribute('aria-label') ?? ''),
      );

    it('no usa el atributo title nativo', async () => {
      const el = await mount({ expanded: false });

      expect(el.querySelectorAll('[title]').length).toBe(0);
    });

    it('cada enlace y el pie conservan su nombre accesible con aria-label', async () => {
      const el = await mount({ expanded: false });

      expect(items(el).map((e) => e.getAttribute('aria-label'))).toEqual(NAMES);
    });

    it('contraído muestra el nombre de la pantalla en el tooltip al pasar el mouse', async () => {
      const el = await mount({ expanded: false });

      expect(await hover(items(el)[0])).toBe('Dashboard');
    });

    it('expandido no muestra tooltip', async () => {
      const el = await mount({ expanded: true });

      expect(await hover(items(el)[0])).toBe('');
    });
  });

  describe('accesibilidad', () => {
    it('la navegación es un landmark con nombre y sus enlaces son una lista', async () => {
      const el = await mount();
      const nav = el.querySelector('nav');

      expect(nav?.getAttribute('aria-label')).toBe('Principal');
      expect(nav!.querySelectorAll('ul > li > a').length).toBe(5);
    });

    it('"Cerrar sesión" es una acción fuera del <nav>', async () => {
      const el = await mount();
      const button = el.querySelector<HTMLButtonElement>('button[aria-label="Cerrar sesión"]');

      expect(button).not.toBeNull();
      expect(el.querySelector('nav')!.contains(button)).toBe(false);
    });

    it('marca con aria-current="page" solo el enlace de la pantalla actual', async () => {
      const el = await mount();
      await TestBed.inject(Router).navigateByUrl('/dashboard');
      fixture.detectChanges();

      const current = el.querySelectorAll('[aria-current="page"]');
      expect(current.length).toBe(1);
      expect(current[0].getAttribute('href')).toBe('/dashboard');
      expect(current[0].classList).toContain('app-menu__link--active');
    });

    it('los iconos decorativos se ocultan a las tecnologías de apoyo', async () => {
      const el = await mount();
      const svgs = Array.from(el.querySelectorAll('svg'));

      expect(svgs.length).toBeGreaterThan(0);
      expect(svgs.every((svg) => svg.getAttribute('aria-hidden') === 'true')).toBe(true);
    });
  });

  describe('botón de expandir/contraer', () => {
    const toggleButton = (el: HTMLElement) =>
      el.querySelector<HTMLButtonElement>('.app-menu__toggle')!;

    it('mantiene un nombre fijo y expone el estado con aria-expanded', async () => {
      const collapsed = await mount({ expanded: false });
      expect(toggleButton(collapsed).getAttribute('aria-label')).toBe('Menú lateral');
      expect(toggleButton(collapsed).getAttribute('aria-expanded')).toBe('false');
      expect(toggleButton(collapsed).getAttribute('aria-controls')).toBe('app-menu-nav');
      expect(collapsed.querySelector('#app-menu-nav')).not.toBeNull();
    });

    it('con el menú expandido aria-expanded es true', async () => {
      const el = await mount({ expanded: true });

      expect(toggleButton(el).getAttribute('aria-expanded')).toBe('true');
    });

    it('al hacer clic alterna el estado del menú y la flecha del icono', async () => {
      const el = await mount({ expanded: true });
      const arrow = () => toggleButton(el).querySelector('svg path')!.getAttribute('d');
      const expandedArrow = arrow();
      toggleButton(el).click();
      await fixture.whenStable();

      expect(toggle).toHaveBeenCalledTimes(1);
      expect(arrow()).not.toBe(expandedArrow);
    });
  });

  describe('grupo "Bitácoras"', () => {
    const LOG_PERMISSIONS: PermissionKey[] = ['view_logs', 'retry_item_replication', 'view_audit_log'];
    const groupButton = (el: HTMLElement) => el.querySelector<HTMLButtonElement>('button[aria-controls="app-menu-logs"]');
    const sublist = (el: HTMLElement) => el.querySelector<HTMLUListElement>('ul#app-menu-logs')!;
    const sublinks = (el: HTMLElement) =>
      Array.from(sublist(el).querySelectorAll<HTMLAnchorElement>('li > a')).map((a) => ({
        label: a.textContent?.trim(),
        href: a.getAttribute('href'),
      }));

    async function click(button: HTMLButtonElement) {
      button.click();
      await fixture.whenStable();
    }

    it('es un disclosure: el botón controla la lista que le sigue', async () => {
      const el = await mount({ permissions: LOG_PERMISSIONS });
      const button = groupButton(el)!;

      expect(button.getAttribute('aria-label')).toBe('Bitácoras');
      expect(button.getAttribute('aria-expanded')).toBe('false');
      expect(button.nextElementSibling).toBe(sublist(el));
      expect(sublist(el).hidden).toBe(true);
    });

    it('con todos los permisos lista las cinco bitácoras en orden', async () => {
      const el = await mount({ permissions: LOG_PERMISSIONS });

      expect(sublinks(el)).toEqual([
        { label: 'Captura', href: '/bitacoras/captura' },
        { label: 'Contabilización', href: '/bitacoras/contabilizacion' },
        { label: 'Historial de intentos', href: '/bitacoras/intentos' },
        { label: 'Réplica de artículos', href: '/bitacoras/replica-articulos' },
        { label: 'Administración', href: '/bitacoras/administracion' },
      ]);
    });

    it.each([
      ['view_logs', ['Captura', 'Contabilización', 'Historial de intentos']],
      ['retry_item_replication', ['Réplica de artículos']],
      ['view_audit_log', ['Administración']],
    ] as [PermissionKey, string[]][])('con solo %s muestra únicamente sus entradas', async (permission, labels) => {
      const el = await mount({ permissions: [permission] });

      expect(groupButton(el)).not.toBeNull();
      expect(sublinks(el).map((link) => link.label)).toEqual(labels);
    });

    it('sin permisos de bitácoras no muestra el grupo', async () => {
      const el = await mount({ permissions: ALL_PERMISSIONS });

      expect(groupButton(el)).toBeNull();
      expect(el.querySelector('#app-menu-logs')).toBeNull();
    });

    it('expandido, el clic alterna entre abierto y cerrado sin tocar el menú', async () => {
      const el = await mount({ expanded: true, permissions: LOG_PERMISSIONS });
      const button = groupButton(el)!;

      await click(button);
      expect(button.getAttribute('aria-expanded')).toBe('true');
      expect(sublist(el).hidden).toBe(false);

      await click(button);
      expect(button.getAttribute('aria-expanded')).toBe('false');
      expect(sublist(el).hidden).toBe(true);
      expect(toggle).not.toHaveBeenCalled();
    });

    it('contraído, el clic expande el menú y abre el grupo', async () => {
      const el = await mount({ expanded: false, permissions: LOG_PERMISSIONS });
      const button = groupButton(el)!;
      expect(sublist(el).hidden).toBe(true);

      await click(button);

      expect(toggle).toHaveBeenCalledTimes(1);
      expect(button.getAttribute('aria-expanded')).toBe('true');
      expect(sublist(el).hidden).toBe(false);
    });

    it('en una ruta /bitacoras abre el grupo y marca la entrada actual', async () => {
      const el = await mount({ permissions: LOG_PERMISSIONS });
      await TestBed.inject(Router).navigateByUrl('/bitacoras/captura');
      await fixture.whenStable();

      const button = groupButton(el)!;
      expect(button.getAttribute('aria-expanded')).toBe('true');
      expect(button.classList).not.toContain('app-menu__link--active');
      const current = el.querySelector('[aria-current="page"]');
      expect(current?.getAttribute('href')).toBe('/bitacoras/captura');
    });

    it('en una ruta /bitacoras con el grupo cerrado el botón se marca activo', async () => {
      const el = await mount({ permissions: LOG_PERMISSIONS });
      await TestBed.inject(Router).navigateByUrl('/bitacoras/captura');
      await fixture.whenStable();
      const button = groupButton(el)!;

      await click(button);

      expect(button.getAttribute('aria-expanded')).toBe('false');
      expect(button.classList).toContain('app-menu__link--active');
    });

    it('fuera de /bitacoras el botón no se marca activo', async () => {
      const el = await mount({ permissions: LOG_PERMISSIONS });
      await TestBed.inject(Router).navigateByUrl('/dashboard');
      await fixture.whenStable();

      expect(groupButton(el)!.classList).not.toContain('app-menu__link--active');
    });
  });

  describe('"Ver guía"', () => {
    const TOUR: TourDefinition = { id: 'demo', label: 'Roles y permisos', steps: [] };
    const replay = (el: HTMLElement) => el.querySelector<HTMLButtonElement>('button[data-tour="tour-replay"]')!;

    it('es una acción del pie, fuera del <nav>, con nombre accesible', async () => {
      const el = await mount({ tour: TOUR });

      expect(replay(el).getAttribute('aria-label')).toBe('Ver guía');
      expect(el.querySelector('nav')!.contains(replay(el))).toBe(false);
      expect(el.querySelector('.app-menu__footer')!.contains(replay(el))).toBe(true);
    });

    it('con guía en la pantalla está habilitado y al hacer clic la abre', async () => {
      const el = await mount({ tour: TOUR });
      replay(el).click();

      expect(replay(el).hasAttribute('aria-disabled')).toBe(false);
      expect(replay(el).hasAttribute('aria-describedby')).toBe(false);
      expect(replay(el).classList).not.toContain('app-menu__link--disabled');
      expect(startTour).toHaveBeenCalledTimes(1);
    });

    it('sin guía se marca deshabilitado y explica el motivo', async () => {
      const el = await mount({ tour: null });

      expect(replay(el).getAttribute('aria-disabled')).toBe('true');
      expect(replay(el).classList).toContain('app-menu__link--disabled');
      const hintId = replay(el).getAttribute('aria-describedby')!;
      expect(el.querySelector(`#${hintId}`)?.textContent?.trim()).toBe('Esta pantalla aún no tiene guía');
    });

    it('sin guía el tooltip explica el motivo, aun expandido', async () => {
      const el = await mount({ tour: null, expanded: true });

      expect(await hover(replay(el))).toBe('Esta pantalla aún no tiene guía');
    });

    it('contraído y con guía, el tooltip nombra la guía de la pantalla', async () => {
      const el = await mount({ tour: TOUR, expanded: false });

      expect(await hover(replay(el))).toBe('Ver guía: Roles y permisos');
    });

    it('expandido y con guía no muestra tooltip', async () => {
      const el = await mount({ tour: TOUR, expanded: true });

      expect(await hover(replay(el))).toBe('');
    });
  });

  describe('cerrar sesión', () => {
    it('cierra la sesión y navega al login', async () => {
      const el = await mount();
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
      el.querySelector<HTMLButtonElement>('button[aria-label="Cerrar sesión"]')!.click();

      expect(logout).toHaveBeenCalledTimes(1);
      expect(navigate).toHaveBeenCalledWith('/login');
    });
  });
});
