import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, FormGroup, FormArray, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterModule } from '@angular/router';
import { AsientoService } from '../../services/asiento.service';
import { CuentaService } from '../../services/cuenta.service';
import { AuthService } from '../../services/auth.service';

@Component({
  selector: 'app-cola-asientos',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterModule],
  templateUrl: './cola-asientos.component.html',
  styleUrls: []
})
export class ColaAsientosComponent implements OnInit {
  private fb = inject(FormBuilder);
  asientoService = inject(AsientoService);
  private cuentaService = inject(CuentaService);
  private authService = inject(AuthService);
  private router = inject(Router);

  asientos: any[] = [];
  cuentas: any[] = [];
  usuarioRole: string = '';
  usuarioEmail: string = '';

  // Control de filas colapsables para los detalles de asientos
  asientosExpandidos: { [key: number]: boolean } = {};

  errorMessage: string | null = null;
  successMessage: string | null = null;
  loadingAccion: boolean = false;

  toggleAsiento(asientoId: number): void {
    this.asientosExpandidos[asientoId] = !this.asientosExpandidos[asientoId];
  }

  // Propiedades del Modal de Reverso y Corrección
  asientoSeleccionado: any = null;
  lineasOriginales: any[] = [];
  correccionForm!: FormGroup;
  totalDebeCorr: number = 0;
  totalHaberCorr: number = 0;
  desescuadradoCorr: boolean = true;

  ngOnInit(): void {
    if (!this.authService.isLoggedIn()) {
      this.router.navigate(['/login']);
      return;
    }

    // Suscribirse de manera reactiva al usuario para evitar desfases de carga de roles
    this.authService.usuario$.subscribe((user) => {
      if (user) {
        this.usuarioRole = user.role;
        this.usuarioEmail = user.email;
      } else {
        this.usuarioRole = '';
        this.usuarioEmail = '';
      }
    });

    // Suscribirse a la cola reactiva de asientos
    this.asientoService.asientos$.subscribe((data) => {
      this.asientos = data;
    });

    // Cargar catálogo de cuentas
    this.cuentaService.getCuentas().subscribe((data) => {
      this.cuentas = data;
    });

    // Realizar la primera consulta al servidor
    this.asientoService.listarAsientos();
    this.inicializarFormularioCorreccion();
  }

  inicializarFormularioCorreccion(): void {
    this.correccionForm = this.fb.group({
      tipo: ['Diario', Validators.required],
      descripcion_glosa: ['', [Validators.required, Validators.maxLength(500)]],
      lineas: this.fb.array([])
    });

    this.correccionForm.get('lineas')?.valueChanges.subscribe(() => {
      this.recalcularTotalesCorreccion();
    });
  }

  get lineasCorr(): FormArray {
    return this.correccionForm.get('lineas') as FormArray;
  }

  agregarLineaCorr(cuentaId: number = 0, debe: number = 0, haber: number = 0): void {
    const lineaGroup = this.fb.group({
      cuenta_contable_id: [cuentaId || '', Validators.required],
      debe: [debe, [Validators.required, Validators.min(0)]],
      haber: [haber, [Validators.required, Validators.min(0)]]
    });
    this.lineasCorr.push(lineaGroup);
  }

  removerLineaCorr(index: number): void {
    if (this.lineasCorr.length > 2) {
      this.lineasCorr.removeAt(index);
    } else {
      this.errorMessage = 'El nuevo asiento de corrección requiere al menos 2 líneas.';
      setTimeout(() => this.errorMessage = null, 4000);
    }
  }

  recalcularTotalesCorreccion(): void {
    let debeAcumulado = 0;
    let haberAcumulado = 0;

    this.lineasCorr.controls.forEach((control) => {
      const debeVal = parseFloat(control.get('debe')?.value) || 0;
      const haberVal = parseFloat(control.get('haber')?.value) || 0;
      debeAcumulado += debeVal;
      haberAcumulado += haberVal;
    });

    this.totalDebeCorr = debeAcumulado;
    this.totalHaberCorr = haberAcumulado;

    const diff = Math.abs(this.totalDebeCorr - this.totalHaberCorr);
    this.desescuadradoCorr = diff > 0.009 || (this.totalDebeCorr === 0 && this.totalHaberCorr === 0);
  }

  listarAsientos(): void {
    this.asientoService.listarAsientos();
  }

  contabilizarAsiento(id: number) {
    this.asientoService.contabilizar(id).subscribe(() => this.listarAsientos());
  }

  // Abre el flujo de cambio de estado o el modal
  gestionarCambioEstado(asiento: any): void {
    if (this.usuarioRole !== 'contador') {
      return; // El botón debería estar disabled
    }

    if (asiento.estado === 'Borrador') {
      // Contabilizar directamente (como fallback por compatibilidad)
      this.contabilizarAsiento(asiento.id);
    } else if (asiento.estado === 'Contabilizado') {
      // Flujo de Reverso y Corrección
      this.abrirModalReverso(asiento);
    }
  }

  abrirModalReverso(asiento: any): void {
    this.asientoSeleccionado = asiento;
    this.errorMessage = null;
    this.successMessage = null;
    this.lineasOriginales = [];
    
    // Resetear formulario de corrección
    this.inicializarFormularioCorreccion();

    // Cargar líneas originales de la cabecera seleccionada
    this.asientoService.getAsientoLineas(asiento.id).subscribe({
      next: (lineas) => {
        this.lineasOriginales = lineas;
        
        // Configurar formulario de corrección precargando los datos
        this.correccionForm.patchValue({
          tipo: asiento.tipo,
          descripcion_glosa: `Corrección del asiento ${asiento.numero_secuencial}: `
        });

        // Cargar las mismas cuentas con valores iniciales a 0 para que digite el valor correcto
        lineas.forEach(l => {
          this.agregarLineaCorr(l.cuenta_contable_id, 0, 0);
        });

        // Mostrar el modal usando la API nativa de Bootstrap 5
        const modalEl = document.getElementById('modalReverso');
        if (modalEl) {
          const bootstrap = (window as any).bootstrap;
          if (bootstrap) {
            const modal = new bootstrap.Modal(modalEl);
            modal.show();
          }
        }
      },
      error: (err) => {
        console.error('Error al obtener líneas del asiento:', err);
        this.errorMessage = 'No se pudieron recuperar las líneas originales del asiento.';
      }
    });
  }

  confirmarReversoYCorreccion(): void {
    if (this.correccionForm.invalid || this.desescuadradoCorr || !this.asientoSeleccionado) {
      this.correccionForm.markAllAsTouched();
      return;
    }

    this.loadingAccion = true;
    const nuevoAsiento = this.correccionForm.value;

    this.asientoService.cambiarEstado(this.asientoSeleccionado.id, 'Anulado', nuevoAsiento).subscribe({
      next: (res) => {
        this.loadingAccion = false;
        this.successMessage = `Proceso completado con éxito. Asiento original anulado. Se generó reverso e inicio de corrección.`;
        
        // Cerrar modal
        const modalEl = document.getElementById('modalReverso');
        if (modalEl) {
          const bootstrap = (window as any).bootstrap;
          if (bootstrap) {
            const modalInstance = bootstrap.Modal.getInstance(modalEl);
            if (modalInstance) {
              modalInstance.hide();
            }
          }
        }

        this.asientoSeleccionado = null;
        setTimeout(() => this.successMessage = null, 5000);
      },
      error: (err) => {
        this.loadingAccion = false;
        this.errorMessage = err.error?.error || 'Error al ejecutar el reverso y corrección.';
        console.error(err);
      }
    });
  }

  logout(): void {
    this.authService.logout();
    this.router.navigate(['/login']);
  }
}
