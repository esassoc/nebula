import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { AuthService } from '@auth0/auth0-angular';
import { of, Subject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthenticationService } from 'src/app/services/authentication.service';
import { CustomPageService, UserDto, UserService } from 'src/app/shared/generated';
import { RoleEnum } from 'src/app/shared/generated/enum/role-enum';
import { AcknowledgedDisclaimerGuard } from 'src/app/shared/guards/acknowledged-disclaimer-guard';
import { CustomPageAccessGuard } from 'src/app/shared/guards/custom-page-access-guard';
import { DataExplorerGuard } from 'src/app/shared/guards/unauthenticated-access/data-explorer-guard';
import { ManagerOnlyGuard } from 'src/app/shared/guards/unauthenticated-access/manager-only-guard';
import { AlertService } from 'src/app/shared/services/alert.service';

@Component({ template: '' })
class PageComponent {}

function user(roleID: RoleEnum, acknowledged = true): UserDto {
  return { UserID: 1, Role: { RoleID: roleID }, DisclaimerAcknowledgedDate: acknowledged ? '2026-01-01' : null } as UserDto;
}

/**
 * The guards on a page that is opened directly: by its address, a bookmark or a refresh. The router asks
 * them before the user has come back from the API, so each has to wait for the user and not read the
 * "no user yet" the service starts with.
 */
describe('route guards on a page opened directly', () => {
  /** What Auth0 says about the session, and the API's answer to "who is this?". */
  let claims: Subject<unknown>;
  let account: Subject<UserDto>;
  let router: Router;
  let alerts: AlertService;

  beforeEach(() => {
    claims = new Subject();
    account = new Subject();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'explorer', component: PageComponent, canActivate: [DataExplorerGuard, AcknowledgedDisclaimerGuard] },
          { path: 'manage', component: PageComponent, canActivate: [ManagerOnlyGuard, AcknowledgedDisclaimerGuard] },
          { path: 'custom-pages/:vanity-url', component: PageComponent, canActivate: [CustomPageAccessGuard, AcknowledgedDisclaimerGuard] },
          { path: 'disclaimer/:forced', component: PageComponent },
          { path: 'help', component: PageComponent },
          { path: '', component: PageComponent },
        ]),
        { provide: AuthService, useValue: { idTokenClaims$: claims, error$: new Subject() } },
        { provide: UserService, useValue: { userClaimsPost: () => account } },
        // The custom page in these tests is for data explorers.
        { provide: CustomPageService, useValue: { customPagesGetByURLCustomPageVanityURLRolesGet: () => of([{ RoleID: RoleEnum.DataExplorer }]) } },
      ],
    });
    router = TestBed.inject(Router);
    alerts = TestBed.inject(AlertService);
    // The service is made when the application starts, before any navigation.
    TestBed.inject(AuthenticationService);
  });

  afterEach(() => vi.restoreAllMocks());

  /**
   * Lets the guards start, and lets the application settle with nobody known yet, as it does in a browser
   * while the API is answering. That is when the service's "no user yet" reaches anything listening to
   * getCurrentUser(), and a guard that reads it instead of waiting fails here.
   */
  async function settle(): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve));
    TestBed.tick();
    await new Promise((resolve) => setTimeout(resolve));
  }

  function userArrives(arrives: UserDto | 'fails'): void {
    claims.next({ sub: 'someone' });
    if (arrives === 'fails') {
      account.error(new Error('500'));
    } else {
      account.next(arrives);
    }
  }

  /** Opens the address, and only then lets the user arrive, as a browser does on a fresh load. */
  async function open(url: string, arrives: UserDto | 'fails'): Promise<string> {
    const navigation = router.navigateByUrl(url);
    await settle();
    userArrives(arrives);
    await navigation;
    // A guard that turns the visitor away navigates home itself; let that finish.
    await new Promise((resolve) => setTimeout(resolve));
    return router.url;
  }

  it('waits for the user and lets a data explorer onto an explorer page', async () => {
    expect(await open('/explorer', user(RoleEnum.DataExplorer))).toBe('/explorer');
    expect(alerts.alerts()).toEqual([]);
  });

  it('lets an administrator onto explorer and manager pages', async () => {
    expect(await open('/explorer', user(RoleEnum.Admin))).toBe('/explorer');
    expect(await router.navigateByUrl('/manage')).toBe(true);
  });

  it('sends a user without the role home, with the message', async () => {
    expect(await open('/manage', user(RoleEnum.DataExplorer))).toBe('/');
    expect(alerts.alerts().map((alert) => alert.uniqueCode)).toEqual([AlertService.NOT_FOUND_UNAUTHORIZED]);
  });

  it('sends an unassigned user home from an explorer page', async () => {
    expect(await open('/explorer', user(RoleEnum.Unassigned))).toBe('/');
  });

  it('sends a user who has not acknowledged the disclaimer to it', async () => {
    expect(await open('/explorer', user(RoleEnum.DataExplorer, false))).toBe('/disclaimer/true?route=explorer&queryParams=%7B%7D');
  });

  it('goes home when the account cannot be loaded, with only that message', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});

    expect(await open('/explorer', 'fails')).toBe('/');
    expect(alerts.alerts()).toHaveLength(1);
    expect(alerts.alerts()[0].message).toContain('could not load your account');
  });

  it('lets a user with one of a custom page\'s roles onto it', async () => {
    expect(await open('/custom-pages/about', user(RoleEnum.DataExplorer))).toBe('/custom-pages/about');
  });

  it('sends a user without a custom page\'s roles home, with the message', async () => {
    expect(await open('/custom-pages/about', user(RoleEnum.Unassigned))).toBe('/');
    expect(alerts.alerts().map((alert) => alert.uniqueCode)).toEqual([AlertService.NOT_FOUND_UNAUTHORIZED]);
  });

  it('goes home from a custom page when the account cannot be loaded, with only that message', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});

    expect(await open('/custom-pages/about', 'fails')).toBe('/');
    expect(alerts.alerts()).toHaveLength(1);
    expect(alerts.alerts()[0].message).toContain('could not load your account');
  });

  it('leaves a visitor where they went when they left a custom page before its answer came', async () => {
    const abandoned = router.navigateByUrl('/custom-pages/about');
    await settle();
    // They do not wait: they go somewhere else, and only then does a user without the page's roles arrive.
    expect(await router.navigateByUrl('/help')).toBe(true);
    userArrives(user(RoleEnum.Unassigned));
    await abandoned;
    await new Promise((resolve) => setTimeout(resolve));

    expect(router.url).toBe('/help');
    expect(alerts.alerts()).toEqual([]);
  });
});
