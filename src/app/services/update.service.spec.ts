import { TestBed } from '@angular/core/testing';
import { SwUpdate } from '@angular/service-worker';
import { NEVER } from 'rxjs';
import { provideTesting } from '../testing';
import { UpdateService } from './update.service';

describe('UpdateService manual check', () => {
  let checkForUpdate: jasmine.Spy;

  function setup(online: boolean, isEnabled = true): UpdateService {
    checkForUpdate = jasmine.createSpy('checkForUpdate').and.resolveTo(false);
    spyOnProperty(navigator, 'onLine').and.returnValue(online);
    TestBed.configureTestingModule({
      providers: [...provideTesting(), {
        provide: SwUpdate,
        useValue: { isEnabled, checkForUpdate, versionUpdates: NEVER, unrecoverable: NEVER },
      }],
    });
    return TestBed.inject(UpdateService);
  }

  it('fails while offline', async () => {
    const update = setup(false);
    await update.checkNow();
    expect(update.checkFailed()).toBeTrue();
  });

  it('finds the app up to date while online, and clears an earlier failure', async () => {
    const update = setup(true);
    update.checkFailed.set(true);
    await update.checkNow();
    expect(checkForUpdate).toHaveBeenCalled();
    expect(update.checkFailed()).toBeFalse();
  });

  it('fails when the worker cannot be asked', async () => {
    const update = setup(true);
    checkForUpdate.and.rejectWith(new Error('no'));
    spyOn(console, 'warn');
    await update.checkNow();
    expect(update.checkFailed()).toBeTrue();
  });

  it('is up to date without a worker while online', async () => {
    const update = setup(true, false);
    await update.checkNow();
    expect(update.checkFailed()).toBeFalse();
  });
});
