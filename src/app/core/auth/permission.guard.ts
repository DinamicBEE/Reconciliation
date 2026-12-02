import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { PermissionKey, RoleId } from '../../shared/models/access.model';
import { AccessControlService } from './access-control.service';

/**
 * Exige `route.data['permission']` (uno o varios, todos obligatorios) y, si se declara, `route.data['role']`.
 *
 * @remarks Sin ellos la ruta queda abierta.
 *
 * @returns `true` o un `UrlTree` a `AccessControlService.homeRoute()`, nunca `false`.
 * @see docs/codigo/sesion-y-acceso.md#guards
 */
export const permissionGuard: CanActivateFn = (route) => {
  const access = inject(AccessControlService);
  const router = inject(Router);

  const permission = route.data['permission'] as PermissionKey | readonly PermissionKey[] | undefined;
  const required: readonly PermissionKey[] = permission === undefined ? [] : typeof permission === 'string' ? [permission] : permission;
  const role = route.data['role'] as RoleId | undefined;
  if (required.every((key) => access.hasPermission(key)) && (!role || access.hasRole(role))) {
    return true;
  }
  return router.parseUrl(access.homeRoute());
};
