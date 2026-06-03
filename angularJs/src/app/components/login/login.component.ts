import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { AuthService } from '../../services/auth.service';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule],
  templateUrl: './login.component.html',
  styleUrls: []
})
export class LoginComponent {
  private fb = inject(FormBuilder);
  private authService = inject(AuthService);
  private router = inject(Router);

  loginForm: FormGroup = this.fb.group({
    email: ['', [Validators.required, Validators.email]],
    clave: ['', [Validators.required, Validators.minLength(4)]]
  });

  errorMessage: string | null = null;
  loading: boolean = false;

  onSubmit(): void {
    if (this.loginForm.invalid) {
      this.loginForm.markAllAsTouched();
      return;
    }

    this.loading = true;
    this.errorMessage = null;
    const { email, clave } = this.loginForm.value;

    this.authService.login(email, clave).subscribe({
      next: () => {
        this.loading = false;
        this.router.navigate(['/asientos']);
      },
      error: (err) => {
        this.loading = false;
        this.errorMessage = err.error?.error || 'Error al iniciar sesión. Verifique sus credenciales.';
        console.error(err);
      }
    });
  }

  // Helper para autocompletar credenciales en la demo
  llenarCredenciales(role: 'auxiliar' | 'contador'): void {
    if (role === 'auxiliar') {
      this.loginForm.patchValue({
        email: 'auxiliar@viamatica.com',
        clave: '123456'
      });
    } else {
      this.loginForm.patchValue({
        email: 'contador@viamatica.com',
        clave: '123456'
      });
    }
  }
}
