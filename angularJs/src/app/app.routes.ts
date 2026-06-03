import { Routes } from '@angular/router';
import { LoginComponent } from './components/login/login.component';
import { ColaAsientosComponent } from './components/cola-asientos/cola-asientos.component';
import { CrearAsientoComponent } from './components/crear-asiento/crear-asiento.component';

export const routes: Routes = [
  { path: 'login', component: LoginComponent },
  { path: 'asientos', component: ColaAsientosComponent },
  { path: 'crear', component: CrearAsientoComponent },
  { path: '', redirectTo: 'login', pathMatch: 'full' },
  { path: '**', redirectTo: 'login' }
];
