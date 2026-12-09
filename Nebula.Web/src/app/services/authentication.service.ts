import { inject, Injectable, signal } from '@angular/core';
import { toObservable } from '@angular/core/rxjs-interop';
import { AuthService } from '@auth0/auth0-angular';
import { AlertService } from '../shared/services/alert.service';
import { Alert } from '../shared/models/alert';
import { AlertContext } from '../shared/models/enums/alert-context.enum';
import { Observable, of, ReplaySubject } from 'rxjs';
import { catchError, map, switchMap, take } from 'rxjs/operators';
import { UserDto, UserService } from '../shared/generated';
import { Router } from '@angular/router';
import { RoleEnum } from '../shared/generated/enum/role-enum';
import { HttpErrorResponse } from '@angular/common/http';
import { isAuth0SessionRejected } from '../shared/helpers/auth0-session-helpers';

@Injectable({
  providedIn: 'root',
})
export class AuthenticationService {
  protected auth = inject(AuthService);
  protected userService: UserService = inject(UserService);
  protected alertService: AlertService = inject(AlertService);
  // The signal is the source of truth: templates that read it re-render under
  // zoneless change detection, which a ReplaySubject subscribe-and-assign does
  // not. currentUser$ is derived from it so components still on subscribe()
  // keep working while they are migrated one at a time.
  private readonly currentUserSignal = signal<UserDto | null>(null);
  public readonly currentUser = this.currentUserSignal.asReadonly();
  // Deliberately unfiltered: the service pushes null on logout / no-claims and
  // consumers (e.g. header-nav) rely on receiving it to clear their state.
  public readonly currentUser$: Observable<UserDto | null> = toObservable(this.currentUserSignal);
  // Fires once the first answer about the user is in: an account, or none. Until then the signal's null
  // means "not known yet", which nothing reading the signal or currentUser$ can tell from "no user".
  private readonly userLoaded$ = new ReplaySubject<void>(1);
  private hasClaims: boolean;

  constructor(private router: Router) {
    this.auth.idTokenClaims$
      .pipe(
        switchMap((claims) => {
          if (!claims) {
            this.hasClaims = false;
            return of(null);
          }
          this.hasClaims = true;
          // catchError INSIDE the switchMap: an error here would otherwise
          // terminate the outer idTokenClaims$ subscription for the lifetime of
          // the page, so a single failed /user-claims call left the app with no
          // user and no message -- which is how a 500 on this endpoint presented.
          return this.userService.userClaimsPost().pipe(
            catchError((error) => {
              console.error('Failed to load user claims:', error);
              // Auth0 authenticated us, but without an app account there is no
              // usable session -- so report unauthenticated rather than leave
              // hasClaims true with a null currentUser, which showed the
              // signed-in header (Welcome / Sign Out) with a blank name.
              // The route guards already keyed off currentUser, so access
              // control was never affected; this only realigns the chrome.
              this.hasClaims = false;
              // A rejected session is reported (and cleared) by auth.error$ below; a second alert would repeat it.
              if (!isAuth0SessionRejected(error)) {
                this.alertService.pushAlert(new Alert(
                  'We could not load your account. Please try signing in again, or contact support if this continues.',
                  AlertContext.Danger));
              }
              return of(null);
            }),
          );
        }),
      ).subscribe(
        (user) => {
          this.updateUser(user);
          this.userLoaded$.next();
        },
      );

    this.auth.error$.subscribe((err: HttpErrorResponse) => {
      console.error('Auth0 Error:', err);
      if (isAuth0SessionRejected(err)) {
        // The stored refresh token is dead but the cached ID token still reads as signed in, so each
        // failed token fetch refreshes the auth state, re-emits the same claims and calls /user-claims
        // again -- an endless loop of alerts. Dropping the local session (no redirect) ends it.
        this.alertService.pushAlert(new Alert('Your session has expired. Please sign in again.',
          AlertContext.Info, true, AuthenticationService.SESSION_EXPIRED));
        this.auth.logout({ openUrl: false }).subscribe();
        return;
      }
      this.alertService.pushAlert(new Alert(`An error occurred during authentication: ${err.message}`, AlertContext.Danger));
    });
  }

  private static readonly SESSION_EXPIRED = 'SessionExpired';

  public login() {
    this.auth.loginWithRedirect();
  }

  public logout() {
    this.auth.logout({
      logoutParams: {
        returnTo: window.location.origin,
      },
    });
  }

  public forcedLogout() {
    sessionStorage.authRedirectUrl = window.location.href;
    this.logout();
  }


  public isUserAnAdministrator(user: UserDto): boolean {
    const role = user && user.Role
      ? user.Role.RoleID
      : null;
    return role === RoleEnum.Admin;
  }

  public isCurrentUserAnAdministrator(): boolean {
    return this.isUserAnAdministrator(this.currentUser());
  }

  public isUserUnassigned(user: UserDto): boolean {
    const role = user && user.Role
      ? user.Role.RoleID
      : null;
    return role === RoleEnum.Unassigned;
  }

  public isUserRoleDisabled(user: UserDto): boolean {
    const role = user && user.Role
      ? user.Role.RoleID
      : null;
    return role === RoleEnum.Disabled;
  }

  public isCurrentUserNullOrUndefined(): boolean {
    return !this.currentUser();
  }

  public hasCurrentUserAcknowledgedDisclaimer(): boolean {
    return this.currentUser() != null && this.currentUser().DisclaimerAcknowledgedDate != null;
  }

  public isUserInRole(user: UserDto, roles: RoleEnum[]): boolean {
    const role = user && user.Role ? user.Role.RoleID : null;
    if (role == null) {
      return false;
    }

    return roles.includes(role);
  }

  public isCurrentUserInRole(roles: RoleEnum[]): boolean {
    return this.isUserInRole(this.currentUser(), roles);
  }

  public isCurrentUserDisabled(): boolean {
    return this.isUserRoleDisabled(this.currentUser());
  }

  public doesCurrentUserHaveOneOfTheseRoles(roleIDs: Array<number>): boolean {
    if (roleIDs.length === 0) {
      return false;
    }
    const user = this.currentUser();
    const roleID = user && user.Role
      ? user.Role.RoleID
      : null;
    return roleIDs.includes(roleID);
  }

  private updateUser(user: UserDto | null) {
    this.currentUserSignal.set(user);
  }

  public refreshUserInfo(user: UserDto) {
    this.updateUser(user);
  }

  public getCurrentUser(): Observable<UserDto | null> {
    return this.currentUser$;
  }

  /**
   * The current user once it is known, emitted once: null when nobody is signed in or the account could
   * not be loaded. For route guards. On a page opened directly they run before the user has arrived, and
   * getCurrentUser() would hand them the null the signal starts with.
   */
  public currentUserWhenLoaded(): Observable<UserDto | null> {
    return this.userLoaded$.pipe(take(1), map(() => this.currentUser()));
  }

  public isAuthenticated(): boolean {
    return this.hasClaims;
  }

  public createAccount() {
    this.auth.loginWithRedirect({ authorizationParams: { screen_hint: 'signup' } } as any);
  }

  public getAuthRedirectUrl() {
    return sessionStorage.authRedirectUrl;
  }

  public setAuthRedirectUrl(url: string) {
    sessionStorage.authRedirectUrl = url;
  }

  public clearAuthRedirectUrl() {
    this.setAuthRedirectUrl('');
  }
}