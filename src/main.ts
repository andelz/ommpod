import { isDevMode } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { App } from './app/app';

bootstrapApplication(App, appConfig)
  .catch((err) => console.error(err));

// Many podcast hosts only allow downloads through the worker, so development
// needs it too. In production provideServiceWorker() registers it instead.
if (isDevMode() && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js?dev').catch((err) => console.error(err));
}
