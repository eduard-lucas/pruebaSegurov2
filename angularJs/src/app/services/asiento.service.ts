import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, BehaviorSubject, tap } from 'rxjs';

@Injectable({
  providedIn: 'root'
})
export class AsientoService {
  private http = inject(HttpClient);
  private apiUrl = 'http://localhost:3000/api/asientos';

  private asientosSubject = new BehaviorSubject<any[]>([]);
  asientos$ = this.asientosSubject.asObservable();

  // Actualiza reactivamente el flujo del BehaviorSubject
  listarAsientos(): void {
    this.http.get<any[]>(this.apiUrl).subscribe({
      next: (data) => this.asientosSubject.next(data),
      error: (err) => console.error('Error al listar asientos en el servicio:', err)
    });
  }

  getAsientoLineas(id: number): Observable<any[]> {
    return this.http.get<any[]>(`${this.apiUrl}/${id}/lineas`);
  }

  crearAsiento(asiento: any): Observable<any> {
    return this.http.post<any>(this.apiUrl, asiento).pipe(
      tap(() => this.listarAsientos()) // Actualizar la lista automáticamente al crear
    );
  }

  cambiarEstado(id: number, nuevoEstado: string, nuevoAsiento?: any): Observable<any> {
    const payload = {
      nuevoEstado,
      nuevoAsiento
    };
    return this.http.put<any>(`${this.apiUrl}/${id}/estado`, payload).pipe(
      tap(() => this.listarAsientos()) // Refrescar la cola automáticamente tras el cambio
    );
  }

  contabilizar(id: number): Observable<any> {
    return this.http.put<any>(`${this.apiUrl}/${id}/contabilizar`, {}).pipe(
      tap(() => this.listarAsientos())
    );
  }
}
