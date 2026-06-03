import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, FormGroup, FormArray, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterModule } from '@angular/router';
import { CuentaService } from '../../services/cuenta.service';
import { AsientoService } from '../../services/asiento.service';
import { AuthService } from '../../services/auth.service';

// ─── Mapeo de sinónimos para la naturaleza contable (tolerancia a fallos) ───
const SINONIMOS_DEBE  = ['debe',       'activos',   'activo',    'gastos',    'gasto'];
const SINONIMOS_HABER = ['haber',      'pasivos',   'pasivo',    'patrimonio','ingresos', 'ingreso'];

@Component({
  selector: 'app-crear-asiento',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterModule],
  templateUrl: './crear-asiento.component.html',
  styleUrls: []
})
export class CrearAsientoComponent implements OnInit {
  private fb            = inject(FormBuilder);
  private cuentaService = inject(CuentaService);
  private asientoService= inject(AsientoService);
  private authService   = inject(AuthService);
  private router        = inject(Router);

  asientoForm!: FormGroup;
  cuentas: any[] = [];

  errorMessage:   string | null = null;
  successMessage: string | null = null;
  loading  = false;
  usuarioRole  = '';
  usuarioEmail = '';

  totalDebe   = 0;
  totalHaber  = 0;
  desescuadrado = true;

  /** Errores individuales por fila: null = sin error, string = mensaje */
  lineaErrors: (string | null)[] = [];

  // ──────────────────────────────────────────────
  ngOnInit(): void {
    if (!this.authService.isLoggedIn()) {
      this.router.navigate(['/login']);
      return;
    }
    const user = this.authService.getUsuario();
    if (user) { this.usuarioRole = user.role; this.usuarioEmail = user.email; }
    this.inicializarFormulario();
    this.cargarCuentas();
  }

  // ──────────────────────────────────────────────
  inicializarFormulario(): void {
    const hoyFormateado = new Date().toISOString().slice(0, 16);
    this.asientoForm = this.fb.group({
      tipo:              ['Diario',  Validators.required],
      fecha_registro:    [hoyFormateado, Validators.required],
      descripcion_glosa: ['', [Validators.required, Validators.maxLength(500)]],
      lineas:            this.fb.array([])
    });
    this.agregarLinea();
    this.agregarLinea();
    this.asientoForm.get('lineas')?.valueChanges.subscribe(() => this.recalcularTotales());
  }

  get lineas(): FormArray {
    return this.asientoForm.get('lineas') as FormArray;
  }

  // ──────────────────────────────────────────────
  cargarCuentas(): void {
    this.cuentaService.getCuentas().subscribe({
      next: (data) => { this.cuentas = data; },
      error: () => { this.errorMessage = 'No se pudo cargar el catálogo de cuentas contables.'; }
    });
  }

  // ──────────────────────────────────────────────
  agregarLinea(): void {
    this.lineas.push(this.fb.group({
      cuenta_contable_id: ['',  Validators.required],
      debe:               [0,   [Validators.required, Validators.min(0)]],
      haber:              [0,   [Validators.required, Validators.min(0)]]
    }));
    this.lineaErrors.push(null);
  }

  removerLinea(index: number): void {
    if (this.lineas.length > 2) {
      this.lineas.removeAt(index);
      this.lineaErrors.splice(index, 1);
    } else {
      this.errorMessage = 'Un asiento contable requiere al menos 2 líneas de detalle.';
      setTimeout(() => this.errorMessage = null, 4000);
    }
  }

  // ──────────────────────────────────────────────
  /**
   * Devuelve la naturaleza normalizada de una cuenta según su account_type:
   *   'debe'  → naturaleza DEBE
   *   'haber' → naturaleza HABER
   *   null    → no se pudo determinar (cuenta no encontrada o tipo desconocido)
   */
  getNaturaleza(cuentaId: any): 'debe' | 'haber' | null {
    if (!cuentaId) return null;
    const cuenta = this.cuentas.find(c => String(c.id) === String(cuentaId));
    if (!cuenta) return null;

    const tipo = (cuenta.account_type ?? '').toLowerCase().trim();
    if (SINONIMOS_DEBE.includes(tipo))  return 'debe';
    if (SINONIMOS_HABER.includes(tipo)) return 'haber';
    return null;
  }

  /**
   * Texto de etiqueta visible junto al selector: "(Debe)" o "(Haber)".
   * Se llama desde el template para cada fila.
   */
  getEtiquetaNaturaleza(index: number): string | null {
    const id = this.lineas.at(index).get('cuenta_contable_id')?.value;
    const nat = this.getNaturaleza(id);
    if (nat === 'debe')  return '(Debe)';
    if (nat === 'haber') return '(Haber)';
    return null;
  }

  // ──────────────────────────────────────────────
  recalcularTotales(): void {
    let debeAcumulado  = 0;
    let haberAcumulado = 0;
    this.lineas.controls.forEach(ctrl => {
      debeAcumulado  += parseFloat(ctrl.get('debe')?.value)  || 0;
      haberAcumulado += parseFloat(ctrl.get('haber')?.value) || 0;
    });
    this.totalDebe  = debeAcumulado;
    this.totalHaber = haberAcumulado;
    const diff = Math.abs(this.totalDebe - this.totalHaber);
    this.desescuadrado = diff > 0.009 || (this.totalDebe === 0 && this.totalHaber === 0);
  }

  // ──────────────────────────────────────────────
  /**
   * Valida la coherencia monto ↔ naturaleza de cada línea.
   * Devuelve false y rellena lineaErrors[] si hay inconsistencias.
   */
  private validarNaturalezaLineas(): boolean {
    // Reiniciar errores
    this.lineaErrors = this.lineas.controls.map(() => null);
    let hayError = false;

    this.lineas.controls.forEach((ctrl, i) => {
      const cuentaId = ctrl.get('cuenta_contable_id')?.value;
      const debe     = parseFloat(ctrl.get('debe')?.value)  || 0;
      const haber    = parseFloat(ctrl.get('haber')?.value) || 0;
      const nat      = this.getNaturaleza(cuentaId);

      if (!nat) return; // Si no se pudo determinar la naturaleza, no bloqueamos

      if (nat === 'debe') {
        // Cuenta de naturaleza DEBE → el monto debe ir en la columna Debe; Haber debe ser 0
        if (debe <= 0 || haber !== 0) {
          this.lineaErrors[i] =
            `Línea ${i + 1}: La cuenta seleccionada es de naturaleza DEBE. ` +
            `El monto debe registrarse únicamente en la columna "Debe ($)" y "Haber ($)" debe ser 0.`;
          hayError = true;
        }
      } else if (nat === 'haber') {
        // Cuenta de naturaleza HABER → el monto debe ir en la columna Haber; Debe debe ser 0
        if (haber <= 0 || debe !== 0) {
          this.lineaErrors[i] =
            `Línea ${i + 1}: La cuenta seleccionada es de naturaleza HABER. ` +
            `El monto debe registrarse únicamente en la columna "Haber ($)" y "Debe ($)" debe ser 0.`;
          hayError = true;
        }
      }
    });

    return !hayError;
  }

  // ──────────────────────────────────────────────
  onSubmit(): void {
    this.errorMessage = null;

    if (this.asientoForm.invalid || this.desescuadrado) {
      this.asientoForm.markAllAsTouched();
      return;
    }

    // ← NUEVA VALIDACIÓN: coherencia naturaleza ↔ monto
    if (!this.validarNaturalezaLineas()) {
      // El primer error de línea se muestra también en el banner global
      const primerError = this.lineaErrors.find(e => e !== null);
      this.errorMessage = primerError ?? 'Revise los montos. Algunas cuentas tienen importes en la columna incorrecta.';
      return;
    }

    this.loading = true;
    this.successMessage = null;

    this.asientoService.crearAsiento(this.asientoForm.value).subscribe({
      next: (res) => {
        this.loading = false;
        this.successMessage = `Asiento creado con éxito. Secuencial: ${res.numero_secuencial}`;
        setTimeout(() => this.router.navigate(['/asientos']), 2000);
      },
      error: (err) => {
        this.loading = false;
        this.errorMessage = err.error?.error || 'Error al guardar el asiento. Verifique la fecha y el cuadre.';
        console.error(err);
      }
    });
  }

  // ──────────────────────────────────────────────
  logout(): void {
    this.authService.logout();
    this.router.navigate(['/login']);
  }
}
