import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { EstadoCiclo } from '@control-existencias/shared';
import { CajaQuirurgica } from './caja-quirurgica.entity';

/**
 * Estructura JSON para un item consumido durante cirugía.
 * Se almacena como parte del campo consumoReportado.
 */
export interface ItemConsumoReportado {
  /** ID del item consumido */
  itemId: string;
  /** Código de catálogo del item */
  codigo: string;
  /** Lateralidad utilizada (DERECHA/IZQUIERDA) */
  lateralidad: string | null;
  /** Cantidad consumida */
  cantidad: number;
}

/**
 * Estructura JSON para el resultado de la conciliación matemática.
 * Fórmula: contenido_inicial − consumos_reportados = esperado vs real.
 */
export interface ResultadoConciliacion {
  /** Si el contenido esperado coincide con el real */
  coincide: boolean;
  /** Items que salieron de bodega al inicio del ciclo */
  contenidoInicial: string[];
  /** Items reportados como consumidos en pabellón */
  consumos: string[];
  /** Items esperados al retorno (inicial - consumos) */
  esperado: string[];
  /** Items realmente detectados al retorno */
  real: string[];
  /** Lista de discrepancias encontradas */
  discrepancias: string[];
}

/**
 * Entidad CicloLogistico.
 *
 * Rastrea el ciclo completo de una caja quirúrgica:
 * BODEGA → ESTERILIZACIÓN → PABELLÓN → ESTERILIZACIÓN → BODEGA
 *
 * Incluye referencias a cada registro fotográfico por punto de control
 * y los datos de consumo reportado y conciliación final.
 *
 * Requirements: 8.2, 8.4, 8.5, 9.5
 */
@Entity('ciclos_logisticos')
export class CicloLogistico {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  // ─── Caja y estado ─────────────────────────────────────────────────

  /** ID de la caja quirúrgica en tránsito */
  @Column({ type: 'uuid', name: 'caja_id' })
  cajaId: string;

  /** Estado del ciclo logístico */
  @Column({
    type: 'enum',
    enum: EstadoCiclo,
    default: EstadoCiclo.ACTIVO,
  })
  estado: EstadoCiclo;

  /** ID de la reserva que originó este ciclo (nullable si no aplica) */
  @Column({ type: 'uuid', nullable: true, name: 'reserva_id' })
  reservaId: string | null;

  // ─── Referencias a registros fotográficos por punto de control ─────

  /** Registro fotográfico en salida de bodega */
  @Column({ type: 'uuid', nullable: true, name: 'registro_bodega_salida_id' })
  registroBodegaSalidaId: string | null;

  /** Registro fotográfico en recepción de esterilización */
  @Column({ type: 'uuid', nullable: true, name: 'registro_esterilizacion_recepcion_id' })
  registroEsterilizacionRecepcionId: string | null;

  /** Registro fotográfico en salida de esterilización hacia pabellón */
  @Column({ type: 'uuid', nullable: true, name: 'registro_esterilizacion_salida_id' })
  registroEsterilizacionSalidaId: string | null;

  /** Registro fotográfico en recepción de pabellón */
  @Column({ type: 'uuid', nullable: true, name: 'registro_pabellon_recepcion_id' })
  registroPabellonRecepcionId: string | null;

  /** Registro fotográfico post-cirugía en pabellón */
  @Column({ type: 'uuid', nullable: true, name: 'registro_pabellon_post_cirugia_id' })
  registroPabellonPostCirugiaId: string | null;

  /** Registro fotográfico en retorno por esterilización */
  @Column({ type: 'uuid', nullable: true, name: 'registro_esterilizacion_retorno_id' })
  registroEsterilizacionRetornoId: string | null;

  /** Registro fotográfico en retorno a bodega */
  @Column({ type: 'uuid', nullable: true, name: 'registro_bodega_retorno_id' })
  registroBodegaRetornoId: string | null;

  // ─── Consumo y conciliación ────────────────────────────────────────

  /**
   * Consumo reportado por pabellón (JSON).
   * Array de items consumidos con código, lateralidad y cantidad.
   */
  @Column({ type: 'jsonb', nullable: true, name: 'consumo_reportado' })
  consumoReportado: ItemConsumoReportado[] | null;

  /**
   * Resultado de la conciliación matemática (JSON).
   * Fórmula: contenido_inicial − consumos = esperado vs real.
   */
  @Column({ type: 'jsonb', nullable: true, name: 'resultado_conciliacion' })
  resultadoConciliacion: ResultadoConciliacion | null;

  // ─── Contexto operativo ────────────────────────────────────────────

  /** ID del hospital de destino */
  @Column({ type: 'uuid', name: 'hospital_destino_id' })
  hospitalDestinoId: string;

  /** ID del operador que despachó la caja */
  @Column({ type: 'uuid', name: 'operador_despachador_id' })
  operadorDespachadorId: string;

  // ─── Fechas del ciclo ──────────────────────────────────────────────

  /** Fecha de inicio del ciclo (despacho desde bodega) */
  @Column({ type: 'timestamptz', name: 'fecha_inicio' })
  fechaInicio: Date;

  /** Fecha de cierre del ciclo (retorno a bodega conciliado). Null si aún activo. */
  @Column({ type: 'timestamptz', nullable: true, name: 'fecha_cierre' })
  fechaCierre: Date | null;

  // ─── Timestamps ────────────────────────────────────────────────────

  @CreateDateColumn({ type: 'timestamptz', name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz', name: 'updated_at' })
  updatedAt: Date;

  // ─── Relations ─────────────────────────────────────────────────────

  /** Relación ManyToOne con CajaQuirurgica */
  @ManyToOne(() => CajaQuirurgica, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'caja_id' })
  caja: CajaQuirurgica;
}
