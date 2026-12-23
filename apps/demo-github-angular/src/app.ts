import { withInterceptors } from '@angular/common/http';
import { provideZonelessChangeDetection } from '@angular/core';
import {
  bootstrapApplication,
  provideNativeScriptHttpClient,
  provideNativeScriptRouter,
  runNativeScriptAngularApp,
} from '@nativescript/angular';
import { AppComponent } from './app/app.component';
import { routes } from './app/app.routes';
import {
  githubAuthInterceptor,
  githubEtagCacheInterceptor,
  githubRateLimitInterceptor,
} from './app/interceptors/github.interceptors';

export const appProviders = [
  provideNativeScriptHttpClient(
    withInterceptors([
      githubAuthInterceptor,
      githubRateLimitInterceptor,
      githubEtagCacheInterceptor,
    ]),
  ),
  provideNativeScriptRouter(routes),
  provideZonelessChangeDetection(),
];

runNativeScriptAngularApp({
  appModuleBootstrap: () =>
    bootstrapApplication(AppComponent, {
      providers: appProviders,
    }),
});
