import { TourStepHooks } from '../../../core/tour/show-options';
import { TourDefinition } from '../../../core/tour/tour.model';

/** Pasos que despliegan selectores en la guía de "Administración de usuarios". */
export interface UserListTourHooks {
  filters: TourStepHooks;
  status: TourStepHooks;
  roles: TourStepHooks;
}

/**
 * Guía de "Administración de usuarios": introducción, 7 pasos y "Ver guía" del menú.
 *
 * @remarks Los selectores de filtros, estado y rol se despliegan; los pasos apuntan a `data-tour` de `user-list.html`.
 * @see docs/codigo/guias.md#guia-de-usuarios
 */
export function userListTour(hooks: UserListTourHooks): TourDefinition {
  return {
    id: 'usuarios',
    label: 'Administración de usuarios',
    steps: [
      {
        title: 'Administración de usuarios',
        description:
          'Aquí están todas las cuentas que entran a la aplicación. Das de alta personas, les asignas roles y controlas si pueden iniciar sesión.',
      },
      {
        element: '[data-tour="users-new"]',
        title: 'Nuevo usuario',
        description: 'Abre el formulario para dar de alta una cuenta; el formulario tiene su propia guía.',
        side: 'bottom',
        align: 'end',
      },
      {
        element: '[data-tour="users-history"]',
        title: 'Historial',
        description: 'Muestra quién cambió qué en las cuentas de usuario y cuándo.',
        side: 'bottom',
        align: 'end',
      },
      {
        element: '[data-tour="users-filters"]',
        title: 'Buscar y filtrar',
        description:
          'Busca por nombre o correo y filtra por rol y por estado; los filtros se combinan. Aquí ves las opciones de cada selector.',
        // Abajo a la derecha: los desplegables abren abajo a la izquierda y taparían el globo.
        side: 'bottom',
        align: 'end',
        ...hooks.filters,
      },
      {
        element: '[data-tour="users-user"]',
        title: 'La persona',
        description: 'Nombre y correo, que es su usuario. Haz clic en cualquier parte de la fila para abrir su ficha completa.',
        side: 'bottom',
      },
      {
        element: '[data-tour="users-status"]',
        title: 'Estado de la cuenta',
        description:
          'Haz clic en el estado para cambiarlo sin abrir la ficha; estas son sus opciones. Antes de aplicarlo te pide confirmación.',
        side: 'right',
        ...hooks.status,
      },
      {
        element: '[data-tour="users-roles"]',
        title: 'Roles',
        description:
          'Agrega o quita roles desde aquí; se guarda al momento, sin confirmación, y debe quedar al menos uno. Si tiene varios, "+N" indica cuántos más tiene.',
        side: 'right',
        ...hooks.roles,
      },
      {
        element: '[data-tour="users-row-actions"]',
        title: 'Acciones',
        description:
          'Ver el detalle, restablecer la contraseña (genera una temporal y cierra sus sesiones) o eliminar la cuenta. No puedes eliminar la tuya.',
        side: 'left',
      },
      {
        element: '[data-tour="tour-replay"]',
        title: 'Ver esta guía otra vez',
        description: 'Cuando la necesites, abre de nuevo la guía de la pantalla en la que estás desde este botón del menú.',
        side: 'right',
      },
    ],
  };
}
