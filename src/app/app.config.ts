import { ApplicationConfig, inject, provideAppInitializer, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { routes } from './app.routes';
import { NzI18nInterface, es_ES, provideNzI18n } from 'ng-zorro-antd/i18n';
import { provideNzDateFnsAdapter } from 'ng-zorro-antd/core/time';
import { provideCountry } from './core/country/active-country';
import { httpErrorAlertInterceptor } from './core/interceptors/http-error-alert.interceptor';
import { authTokenInterceptor } from './core/interceptors/auth-token.interceptor';
import { PaletteService } from './core/services/palette.service';

// `provideCountry()` fija locale, moneda y perfil fiscal; ng-zorro queda en es_ES.
// Ver docs/codigo/configuracion-y-pais.md#arranque-y-providers

/** es_ES de ng-zorro con el selector de tamaño de página como "10 líneas" (en vez de "10 / página"). */
export const NZ_LOCALE: NzI18nInterface = {
  ...es_ES,
  Pagination: { ...es_ES.Pagination, items_per_page: 'líneas' },
};

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideHttpClient(withInterceptors([authTokenInterceptor, httpErrorAlertInterceptor])),
    provideRouter(routes, withComponentInputBinding()),
    provideCountry(),
    provideNzI18n(NZ_LOCALE),
    provideNzDateFnsAdapter(),
    // La paleta (Azul por defecto) aplica desde el arranque, también en el login.
    provideAppInitializer(() => void inject(PaletteService)),
  ],
};
