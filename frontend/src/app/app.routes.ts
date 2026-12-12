import { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    redirectTo: 'dashboard',
  },
  {
    path: 'dashboard',
    loadComponent: () =>
      import('./features/dashboard/dashboard.component').then(
        (m) => m.DashboardComponent,
      ),
  },
  {
    path: 'watchlists',
    loadComponent: () =>
      import('./features/watchlists/watchlists.component').then(
        (m) => m.WatchlistsComponent,
      ),
  },
  {
    path: 'connections',
    loadComponent: () =>
      import('./features/connections/connections.component').then(
        (m) => m.ConnectionsComponent,
      ),
  },
  {
    path: 'settings',
    loadComponent: () =>
      import('./features/settings/settings.component').then(
        (m) => m.SettingsComponent,
      ),
  },
  {
    path: '**',
    redirectTo: 'dashboard',
  },
];
