import { Injectable } from '@angular/core';
import { ActivatedRouteSnapshot, UrlTree, Router } from '@angular/router';
import { AuthenticationService } from 'src/app/services/authentication.service';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';

@Injectable({
  providedIn: 'root'
})
export class AcknowledgedDisclaimerGuard  {

  constructor(private router: Router, private authenticationService: AuthenticationService) {
  }

  canActivate(
    next: ActivatedRouteSnapshot): Observable<boolean | UrlTree> | Promise<boolean | UrlTree> | boolean | UrlTree {
    if(!this.authenticationService.isCurrentUserNullOrUndefined()) {
      if (!this.authenticationService.hasCurrentUserAcknowledgedDisclaimer()) {
        this.router.navigate(['/disclaimer/true'], {
          queryParams: {
            route: next.routeConfig.path,
            queryParams : JSON.stringify(next.queryParams)
          }
        });
        return false;
      }
      else {
        return true;
      }
    }
      
    // The page was opened directly and the user has not arrived yet, so wait for it.
    return this.authenticationService.currentUserWhenLoaded()
      .pipe(
        map(x => {
          if (!x) {
            // No user to ask. The guards before this one decide where the visitor goes.
            return false;
          }
          if (x.DisclaimerAcknowledgedDate != null) {
            return true;
          } else {
            this.router.navigate(['/disclaimer/true'], {
              queryParams: {
                route: next.routeConfig.path,
                queryParams : JSON.stringify(next.queryParams)
              }
            });
            return false;
          }
        })
      );
  }
  
}
