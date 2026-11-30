import { Injectable, inject, signal } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { ToastService } from 'omm-ui';

/** Chromium's `beforeinstallprompt` event; not in TypeScript's DOM lib. */
interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

/** `navigator.install()` (Web Install API); not in TypeScript's DOM lib. */
type NavigatorWithInstall = Navigator & { install?: () => Promise<void> };

const DISMISSED_KEY = 'install-banner-dismissed';

/* Captured at module load, not in the service constructor: Chrome can fire
   beforeinstallprompt very early, and this module is imported by the app
   shell, so it is evaluated before bootstrapApplication() runs. An event that
   fires before the service exists would otherwise be lost. */
let earlyPrompt: BeforeInstallPromptEvent | null = null;
let onPrompt: ((e: BeforeInstallPromptEvent) => void) | null = null;
let onInstalled: (() => void) | null = null;

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (event) => {
    // Suppress the browser's own mini-infobar; pod offers its own button.
    event.preventDefault();
    const e = event as BeforeInstallPromptEvent;
    if (onPrompt) onPrompt(e);
    else earlyPrompt = e;
  });
  window.addEventListener('appinstalled', () => onInstalled?.());
}

/**
 * Offers "Install app" from inside pod rather than relying on the browser's
 * own (easily missed) affordance.
 *
 * Two mechanisms, in order of preference:
 *  - `navigator.install()`, the Web Install API, where available;
 *  - the captured `beforeinstallprompt` event (Chrome/Edge today).
 *
 * Safari and Firefox support neither, so `canInstall` stays false there and
 * no button is shown: a button that does nothing is worse than none, and
 * those browsers keep their own "Add to Home Screen" menu entries.
 */
@Injectable({ providedIn: 'root' })
export class InstallService {
  private toast = inject(ToastService);
  private translate = inject(TranslateService);
  private deferredPrompt: BeforeInstallPromptEvent | null = null;
  private readonly supportsWebInstall =
    typeof (navigator as NavigatorWithInstall).install === 'function';

  /** Running as the installed app (its own window, not a browser tab). */
  readonly installed = signal(
    typeof matchMedia === 'function' &&
      (matchMedia('(display-mode: standalone)').matches ||
        matchMedia('(display-mode: window-controls-overlay)').matches),
  );

  /** The browser has confirmed it can show an install dialog right now. */
  readonly canInstall = signal(false);

  /** The user closed the banner; Settings still offers the install. */
  readonly bannerDismissed = signal(readDismissed());

  readonly installing = signal(false);

  constructor() {
    if (this.installed()) return;

    if (this.supportsWebInstall) this.canInstall.set(true);

    onPrompt = (e) => this.capture(e);
    if (earlyPrompt) {
      this.capture(earlyPrompt);
      earlyPrompt = null;
    }

    onInstalled = () => {
      this.deferredPrompt = null;
      this.canInstall.set(false);
      this.installed.set(true);
    };
  }

  /** Must be called directly from a click handler: both mechanisms need
   *  the user's click (transient activation) and fail once it has expired. */
  async install(): Promise<void> {
    if (this.installing()) return;
    this.installing.set(true);
    try {
      if (this.supportsWebInstall) {
        await (navigator as NavigatorWithInstall).install!();
        this.canInstall.set(false);
      } else if (this.deferredPrompt) {
        // The event is single-use: drop it before awaiting the choice. If the
        // user dismisses, Chrome fires a fresh beforeinstallprompt later,
        // which re-enables the button.
        const prompt = this.deferredPrompt;
        this.deferredPrompt = null;
        this.canInstall.set(false);
        await prompt.prompt();
        await prompt.userChoice;
      }
    } catch (err) {
      // AbortError is the user cancelling — an expected choice, not a fault.
      if ((err as Error)?.name !== 'AbortError') {
        this.toast.toast(this.translate.instant('install.failed'), 'error');
      }
    } finally {
      this.installing.set(false);
    }
  }

  dismissBanner(): void {
    this.bannerDismissed.set(true);
    try {
      localStorage.setItem(DISMISSED_KEY, '1');
    } catch {
      // Storage blocked (private mode etc.): the banner just returns next visit.
    }
  }

  private capture(e: BeforeInstallPromptEvent): void {
    this.deferredPrompt = e;
    this.canInstall.set(true);
  }
}

function readDismissed(): boolean {
  try {
    return localStorage.getItem(DISMISSED_KEY) === '1';
  } catch {
    return false;
  }
}
