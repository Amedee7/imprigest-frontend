// src/app/app.config.ts

import { ApplicationConfig, provideZoneChangeDetection } from '@angular/core';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import { providePrimeNG } from 'primeng/config';
import { provideRouter, withViewTransitions } from '@angular/router';
import {
  provideHttpClient,
  withInterceptors,
  withFetch,
} from '@angular/common/http';

import Aura from '@primeuix/themes/aura';


import { routes } from './app.routes';
import { authInterceptor } from './core/interceptors/auth.interceptor';

export const appConfig: ApplicationConfig = {
  providers: [
    provideZoneChangeDetection({ eventCoalescing: true }),

    // Router avec animations de transitions de pages
    provideRouter(routes, withViewTransitions()),

    // HTTP client avec l'intercepteur d'authentification
    provideHttpClient(
      withFetch(),
      withInterceptors([authInterceptor])
    ),

    // PrimeNG — thème Aura (léger, customisable)
    provideAnimationsAsync(),
    providePrimeNG({
      theme: {
        preset: Aura,
        options: {
          prefix: 'p',
          darkModeSelector: '.dark-mode', // désactivé par défaut
          cssLayer: false,
        },
      },
    }),
  ],
};
