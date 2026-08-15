import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';

/**
 * Estado de un item faltante en el proceso de reposición.
 */
export enum EstadoItemFaltante {
  PENDIENTE_REPOSICION = 'PENDIENTE_REPOSICION',
  REPUESTO = 'REPUESTO',
  NO_REQUERIDO = 'NO_REQUERIDO',
}

/**
 * Entidad ItemFaltante.
 *
 * Registra un item ausente de una caja quirúrgica respecto a su contenido
 * maestro, en el contexto de una reserva. Incluye la predicción IA sobre
 * la probabilidad de uso del item en la cirugía programada.
 *
 * Requirements: 1.2, 1.3, 2.1 (alertas de incompletitud con predicción IA)
 */
@Entity('items_faltantes')
export class ItemFaltante {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  /** ID de la caja quirúrgica con el item faltante */
  @Column({ type: 'uuid', name: 'caja_id' })
  cajaId!: string;

  /** ID de la reserva en la cual se detectó el faltante */
  @Column({ type: 'uuid', name: 'reserva_id' })
  reservaId!: string;

  /** ID del item maestro faltante (referencia al catálogo) */
  @Column({ type: 'uuid', name: 'item_maestro_id' })
  itemMaestroId!: string;

  /**
   * Si el item faltante es crítico para la cirugía.
   * Determinado por la predicción IA cuando probabilidadUso supera umbral.
   */
  @Column({ type: 'boolean', default: false, name: 'es_critico' })
  esCritico!: boolean;

  /**
   * Probabilidad de uso del item en la cirugía programada (0.0 - 1.0).
   * Calculada por el modelo de predicción IA basado en datos históricos.
   */
  @Column({ type: 'decimal', precision: 5, scale: 4, name: 'probabilidad_uso' })
  probabilidadUso!: number;

  /** Estado del item faltante en el proceso de reposición */
  @Column({
    type: 'enum',
    enum: EstadoItemFaltante,
    default: EstadoItemFaltante.PENDIENTE_REPOSICION,
  })
  estado!: EstadoItemFaltante;

  @CreateDateColumn({ type: 'timestamptz', name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamptz', name: 'updated_at' })
  updatedAt!: Date;

  // ─── Relations ─────────────────────────────────────────────────────

  @ManyToOne('CajaQuirurgica', { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'caja_id' })
  caja!: any;

  @ManyToOne('Reserva', { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'reserva_id' })
  reserva!: any;
}
