import { computed, inject, Injectable, NgZone, signal } from '@angular/core';
import { SwUpdate } from '@angular/service-worker';
import { PlayerService } from './player.service';

@Injectable({ providedIn: 'root' })
export class UpdateService {
  private swUpdate = inject(SwUpdate, { optional: true });
  private ngZone = inject(NgZone);
  private player = inject(PlayerService);

  updateAvailable = signal(false);
  checking = signal(false);
  /** The last manual check failed — usually because the device is offline. */
  checkFailed = signal(false);

  /** The prompt waits while an episode is playing: reloading would cut the
   *  audio mid-sentence. It appears as soon as playback pauses or ends. The
   *  Settings page still offers the update regardless, since going there is
   *  a deliberate choice. */
  showPrompt = computed(() => this.updateAvailable() && !this.player.isPlaying());

  constructor() {
    if (!this.swUpdate?.isEnabled) return;

    this.swUpdate.versionUpdates.subscribe((event) => {
      if (event.type === 'VERSION_READY') {
        this.updateAvailable.set(true);
      }
    });

    // The worker can no longer serve this version — typically because the
    // browser evicted part of its cache. The page is already broken in ways
    // the user can't fix, so reload straight away to get a working copy from
    // the network instead of waiting for them to notice.
    this.swUpdate.unrecoverable.subscribe((event) => {
      console.error('Service worker is in an unrecoverable state:', event.reason);
      window.location.reload();
    });

    this.ngZone.runOutsideAngular(() => {
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
          // Background check: a failure (e.g. offline) is expected and not
          // worth surfacing, but it must not become an unhandled rejection.
          this.checkForUpdate().catch(() => undefined);
        }
      });
    });
  }

  /** Rejects if the check fails; see checkNow() for the UI-facing variant. */
  async checkForUpdate(): Promise<boolean> {
    if (!this.swUpdate?.isEnabled) return false;
    this.checking.set(true);
    try {
      return await this.swUpdate.checkForUpdate();
    } finally {
      this.checking.set(false);
    }
  }

  /** Manual check from Settings: records a failure instead of throwing, so
   *  the page can tell the user rather than silently doing nothing. */
  async checkNow(): Promise<void> {
    this.checkFailed.set(false);
    // Angular's worker answers "no update" when it cannot reach the server.
    if (!navigator.onLine) {
      this.checkFailed.set(true);
      return;
    }
    try {
      await this.checkForUpdate();
    } catch (err) {
      console.warn('Update check failed:', err);
      this.checkFailed.set(true);
    }
  }

  reload() {
    window.location.reload();
  }
}
