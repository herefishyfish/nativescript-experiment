import type { Routes } from '@angular/router';
import { unsavedIssueDraftGuard } from './guards/unsaved-draft.guard';
import { ExploreComponent } from './screens/explore/explore.component';
import { HomeComponent } from './screens/home/home.component';
import { InboxComponent } from './screens/inbox/inbox.component';
import { IssueDetailComponent } from './screens/issue-detail/issue-detail.component';
import { IssueWebViewComponent } from './screens/issue-web-view/issue-web-view.component';
import { IssuesListComponent } from './screens/issues-list/issues-list.component';
import { NewIssueComponent } from './screens/new-issue/new-issue.component';
import { RepoShellComponent } from './screens/repo-shell/repo-shell.component';
import { SettingsComponent } from './screens/settings/settings.component';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'home' },
  { path: 'home', component: HomeComponent },
  { path: 'repos', pathMatch: 'full', redirectTo: 'home' },
  { path: 'explore', component: ExploreComponent },
  { path: 'inbox', component: InboxComponent },
  {
    path: 'repos/:owner/:repo',
    component: RepoShellComponent,
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'issues' },
      { path: 'issues', component: IssuesListComponent },
      { path: 'issues/:number', component: IssueDetailComponent },
      { path: 'issues/:number/web', component: IssueWebViewComponent },
      {
        path: 'new-issue',
        component: NewIssueComponent,
        canDeactivate: [unsavedIssueDraftGuard],
      },
    ],
  },
  { path: 'settings', component: SettingsComponent },
  { path: '**', redirectTo: 'home' },
];
