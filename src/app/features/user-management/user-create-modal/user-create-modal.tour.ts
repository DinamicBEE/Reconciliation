import { TourStepHooks } from '../../../core/tour/show-options';
import { TourDefinition } from '../../../core/tour/tour.model';

/** Selectores que la guía del modal despliega para mostrar sus opciones. */
export interface UserCreateTourHooks {
  roles: TourStepHooks;
  subsidiarias: TourStepHooks;
  ubicaciones: TourStepHooks;
  manager: TourStepHooks;
}

/**
 * Guía del modal "Nuevo usuario": datos, roles, alcance, supervisor, estado y alta.
 *
 * @remarks Despliega roles, subsidiarias, ubicaciones (si no están bloqueadas) y supervisor; los pasos
 * apuntan a `data-tour` de `user-create-modal.html`.
 * @see docs/codigo/guias.md#guia-de-nuevo-usuario
 */
export function userCreateTour(hooks: UserCreateTourHooks): TourDefinition {
  return {
    id: 'nuevo-usuario',
    label: 'Nuevo usuario',
    steps: [
      {
        title: 'Nuevo usuario',
        description:
          'Aquí das de alta la cuenta de una persona y defines qué puede hacer (roles) y qué datos ve (subsidiarias y ubicaciones).',
      },
      {
        element: '[data-tour="user-personal"]',
        title: 'Datos de la persona',
        description:
          'Nombre(s), apellidos, correo y teléfono son obligatorios. El correo es el usuario con el que la persona inicia sesión y no puede repetirse.',
        side: 'bottom',
      },
      {
        element: '[data-tour="user-roles"]',
        title: 'Roles asignados',
        description:
          'Elige al menos un rol; la persona recibe los permisos de todos sus roles. Los roles y sus permisos se administran en "Roles y permisos".',
        side: 'top',
        ...hooks.roles,
      },
      {
        element: '[data-tour="user-subsidiarias"]',
        title: 'Subsidiarias',
        description: 'Las subsidiarias a las que tendrá acceso. Son opcionales, pero sin al menos una no se pueden elegir ubicaciones.',
        side: 'top',
        ...hooks.subsidiarias,
      },
      {
        element: '[data-tour="user-ubicaciones"]',
        title: 'Ubicaciones',
        description:
          'Solo muestra las ubicaciones de las subsidiarias elegidas. Sin subsidiaria queda bloqueado; si quitas una, también se quitan sus ubicaciones.',
        side: 'top',
        ...hooks.ubicaciones,
      },
      {
        element: '[data-tour="user-manager"]',
        title: 'Supervisor',
        description: 'Opcional: la persona responsable de este usuario.',
        side: 'top',
        ...hooks.manager,
      },
      {
        element: '[data-tour="user-status"]',
        title: 'Estado inicial',
        description:
          'Activo por defecto. Si la creas inactiva, la cuenta queda registrada pero la persona no podrá iniciar sesión hasta que la actives.',
        side: 'top',
      },
      {
        element: '[data-tour="user-submit"]',
        title: 'Crear usuario',
        description:
          'Al crearla se abre su ficha; en la pestaña "Organización" verás la contraseña temporal. El sistema no envía correos: tú se la entregas. Ahí mismo completas departamento, área y puesto.',
        side: 'top',
      },
      {
        element: '[data-tour="user-create-replay"]',
        title: 'Ver esta guía otra vez',
        description: 'Mientras este formulario esté abierto, vuelve a ver la guía desde este botón.',
        side: 'bottom',
      },
    ],
  };
}
