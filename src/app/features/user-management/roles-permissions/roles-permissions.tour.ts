import { TourDefinition } from '../../../core/tour/tour.model';

/**
 * Guía de "Roles y permisos": primera etapa de las guías por módulo.
 *
 * @remarks Los pasos apuntan a `data-tour` de `roles-permissions.html` y del menú lateral.
 * @see docs/codigo/guias.md#guia-de-roles
 */
export const ROLES_TOUR: TourDefinition = {
  id: 'roles-permisos',
  label: 'Roles y permisos',
  steps: [
    {
      title: 'Roles y permisos',
      description:
        'Un rol agrupa los permisos que necesita un puesto (por ejemplo, Contabilidad o Tesorería). A cada persona le asignas uno o más roles y obtiene sus permisos.',
    },
    {
      element: '[data-tour="roles-new"]',
      title: 'Crear un rol',
      description: 'Con "Nuevo rol" defines el nombre, la descripción y los permisos de un rol nuevo.',
      side: 'bottom',
    },
    {
      element: '[data-tour="roles-table"]',
      title: 'Catálogo de roles',
      description: 'Cada fila es un rol con sus permisos y las personas que lo tienen. Haz clic en una fila para editar el rol.',
      side: 'top',
    },
    {
      element: '[data-tour="roles-name"]',
      title: 'Nombre y código',
      description:
        'El nombre con el que lo eliges al asignar roles, su código (lo genera el sistema a partir del nombre) y, si la tiene, una descripción.',
      side: 'right',
    },
    {
      element: '[data-tour="roles-permissions"]',
      title: 'Permisos del rol',
      description: 'Lista de lo que puede hacer quien tenga este rol: ver la conciliación, reprocesar, administrar usuarios, entre otros.',
      side: 'bottom',
    },
    {
      element: '[data-tour="roles-users"]',
      title: 'Personas con el rol',
      description: 'Cuántas personas tienen el rol y quiénes son. Haz clic en un nombre para abrir su ficha de usuario.',
      side: 'left',
    },
    {
      element: '[data-tour="roles-actions"]',
      title: 'Editar o eliminar',
      description: 'Edita el rol o elimínalo. Un rol solo se puede eliminar cuando nadie lo tiene asignado.',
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
