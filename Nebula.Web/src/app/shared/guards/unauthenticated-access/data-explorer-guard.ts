import { ActivatedRouteSnapshot, RouterStateSnapshot, Router, UrlTree } from '@angular/router';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { Injectable } from '@angular/core';
import { AlertService } from '../../services/alert.service';
import { AuthenticationService } from 'src/app/services/authentication.service';
import { RoleEnum } from '../../generated/enum/role-enum';


@Injectable({
  providedIn: 'root'
})
export class DataExplorerGuard {
  constructor(private router: Router, private alertService: AlertService, private authenticationService: AuthenticationService) {
  }
  canActivate(next: ActivatedRouteSnapshot, state: RouterStateSnapshot): Observable<boolean | UrlTree> | Promise<boolean | UrlTree> | boolean | UrlTree {
    if (!this.authenticationService.isCurrentUserNullOrUndefined()) {
      if (this.authenticationService.isCurrentUserInRole([RoleEnum.Admin, RoleEnum.DataExplorer])) {
        return true;
      } else {
        this.alertService.pushNotFoundUnauthorizedAlert();
        this.router.navigate(['/']);
        return false;
      }
    }

    // The page was opened directly and the user has not arrived yet, so wait for it.
    return this.authenticationService.currentUserWhenLoaded()
      .pipe(
        map(x => {
          if (!x) {
            // Nobody is signed in, or the account could not be loaded, which has its own message. The
            // sign-in guard runs first and its answer wins, so this only sends the second case home.
            return this.router.parseUrl('/');
          }
          if (this.authenticationService.isUserInRole(x, [RoleEnum.Admin, RoleEnum.DataExplorer])) {
            return true;
          } else {
            this.alertService.pushNotFoundUnauthorizedAlert();
            this.router.navigate(['/']);
            return false;
          }
        })
      );
  }
}
