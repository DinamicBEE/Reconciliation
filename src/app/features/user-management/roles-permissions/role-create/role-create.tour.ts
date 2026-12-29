import { TourDefinition } from '../../../../core/tour/tour.model';

/**
 * Guía de "Nuevo rol": nombre, descripción, permisos por módulo y creación.
 *
 * @remarks Solo en el alta (`/gestion-de-roles/nuevo`); los pasos apuntan a `data-tour` de `role-create.html`.
 * @see docs/codigo/guias.md#guia-de-nuevo-rol
 */
export const ROLE_CREATE_TOUR: TourDefinition = {
  id: 'nuevo-rol',
  label: 'Nuevo rol',
  steps: [
    {
      title: 'Nuevo rol',
      description:
        'Aquí creas un rol: le das un nombre, una descripción opcional y eliges sus permisos. Después podrás asignarlo a las personas desde Usuarios.',
    },
    {
      element: '[data-tour="role-name"]',
      title: 'Nombre del rol',
      description:
        'Escribe un nombre que no exista ya. Debajo verás el código que tendrá el rol; si ese código ya está en uso, el sistema le agrega un número.',
      side: 'bottom',
    },
    {
      element: '[data-tour="role-description"]',
      title: 'Descripción',
      description: 'Opcional: explica para qué sirve el rol y a quién se asigna, para que otros administradores lo identifiquen.',
      side: 'bottom',
    },
    {
      element: '[data-tour="role-search"]',
      title: 'Buscar y marcar permisos',
      description:
        'Busca un permiso por su código o su descripción. La casilla marca o desmarca todos; con una búsqueda escrita, solo los encontrados.',
      side: 'bottom',
    },
    {
      element: '[data-tour="role-modules"]',
      title: 'Permisos por módulo',
      description:
        'Los permisos se agrupan por módulo. Abre un módulo para ver sus permisos; a la derecha de cada uno ves cuántos llevas marcados de su total.',
      side: 'top',
    },
    {
      element: '[data-tour="role-module-all"]',
      title: 'Marcar todo un módulo',
      description:
        'Esta casilla marca o desmarca los permisos del módulo. También puedes marcarlos uno por uno con un clic en cualquier parte de su fila.',
      side: 'right',
    },
    {
      element: '[data-tour="role-counter"]',
      title: 'Permisos asignados',
      description:
        'Cuántos permisos lleva el rol: en amarillo si no tiene ninguno y en verde con al menos uno. Un rol necesita al menos un permiso.',
      side: 'bottom',
    },
    {
      element: '[data-tour="role-save"]',
      title: 'Crear el rol',
      description:
        'Se habilita con un nombre válido y al menos un permiso. Antes de guardar verás un resumen con los permisos por módulo para confirmar.',
      side: 'bottom',
    },
    {
      element: '[data-tour="tour-replay"]',
      title: 'Ver esta guía otra vez',
      description: 'Cuando la necesites, abre de nuevo la guía de la pantalla en la que estás desde este botón del menú.',
      side: 'right',
    },
  ],
};
