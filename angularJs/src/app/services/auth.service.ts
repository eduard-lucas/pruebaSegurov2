import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, BehaviorSubject, tap } from 'rxjs';

@Injectable({
  providedIn: 'root'
})
export class AuthService {
  private http = inject(HttpClient);
  private apiUrl = 'http://localhost:3000/api/auth';
  private currentUserSubject = new BehaviorSubject<any>(null);
  
  constructor() {
    const savedUser = localStorage.getItem('usuario_contable');
    if (savedUser) {
      this.currentUserSubject.next(JSON.parse(savedUser));
    }
  }

  login(email: string, clave: string): Observable<any> {
    return this.http.post<any>(`${this.apiUrl}/login`, { email, clave }).pipe(
      tap(res => {
        if (res && res.token) {
          localStorage.setItem('token_contable', res.token);
          localStorage.setItem('usuario_contable', JSON.stringify(res.usuario));
          this.currentUserSubject.next(res.usuario);
        }
      })
    );
  }

  logout() {
    localStorage.removeItem('token_contable');
    localStorage.removeItem('usuario_contable');
    this.currentUserSubject.next(null);
  }

  getToken(): string | null {
    return localStorage.getItem('token_contable');
  }

  getUsuario() {
    return this.currentUserSubject.value;
  }

  get usuario$() {
    return this.currentUserSubject.asObservable();
  }

  isLoggedIn(): boolean {
    return !!this.getToken();
  }

  hasRole(role: string): boolean {
    const user = this.getUsuario();
    return user && user.role === role;
  }
}
