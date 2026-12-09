import { ActivatedRouteSnapshot, Router, RouterStateSnapshot, UrlTree } from '@angular/router';
import { Injectable } from '@angular/core';
import { Observable, of } from 'rxjs';
import { map, switchMap } from 'rxjs/operators';
import { AlertService } from '../services/alert.service';
import { AuthenticationService } from 'src/app/services/authentication.service';
import { CustomPageService } from '../generated';
@Injectable({
  providedIn: 'root'
})
export class CustomPageAccessGuard {
  constructor(
    private router: Router,
    private alertService: AlertService,
    private authenticationService: AuthenticationService,
    private customPageService: CustomPageService
  ) { }

  // An observable, not a promise: the router stops listening when the visitor goes somewhere else before
  // the answer is in. A promise carries on, and a late "no" then sent them home from wherever they were.
  canActivate(next: ActivatedRouteSnapshot, state: RouterStateSnapshot): Observable<boolean | UrlTree> {
    const vanityUrl = next.paramMap.get('vanity-url');
    if (!vanityUrl) {
      return of(this.returnUnauthorized());
    }

    return this.customPageService.customPagesGetByURLCustomPageVanityURLRolesGet(vanityUrl).pipe(
      map(roles => roles.map(x => x.RoleID)),
      // When the page is opened directly the user has not arrived yet, so wait for it. A user who is
      // already here is handed over at once.
      switchMap(viewableRoleIDs => this.authenticationService.currentUserWhenLoaded().pipe(
        map(user => {
          if (!user) {
            // Nobody is signed in, or the account could not be loaded, which has its own message. The
            // sign-in guard runs first and its answer wins, so this only sends the second case home.
            return this.router.parseUrl('/');
          }
          if (this.authenticationService.isUserInRole(user, viewableRoleIDs)) {
            return true;
          }
          return this.returnUnauthorized();
        })
      ))
    );
  }

  private returnUnauthorized() {
    // The message goes up after the move home: leaving a page clears the messages on it.
    this.router.navigate(['/']).then(() => {
      this.alertService.pushNotFoundUnauthorizedAlert();
    });
    return false;
  }

}
