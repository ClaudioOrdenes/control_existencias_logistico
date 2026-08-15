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
 * Estado de una orden de despacho en el flujo BPMN del Pool Logística.
 */
export enum EstadoOrdenDespacho {
  GENERADA = 'GENERADA',
  EN_PREPARACION = 'EN_PREPARACION',
  DESPACHADA = 'DESPACHADA',
  CANCELADA = 'CANCELADA',
}

/**
 * Prioridad de la orden de despacho.
 */
export enum PrioridadOrden {
  NORMAL = 'NORMAL',
  URGENTE = 'URGENTE',
}

/**
 * Entidad OrdenDespacho.
 *
 * Instrucción generada por Logística a Bodega para preparar y enviar
 * una caja quirúrgica al hospital de destino. Forma parte del message flow
 * entre Pool Logística → Pool Bodega.
 *
 * Requirements: 1.5, 2.4 (generada al confirmar reserva o reposición urgente)
 */
@Entity('ordenes_despacho')
export class OrdenDespacho {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  /** ID de la reserva que originó esta orden */
  @Column({ type: 'uuid', name: 'reserva_id' })
  reservaId!: string;

  /** ID de la caja quirúrgica a despachar */
  @Column({ type: 'uuid', name: 'caja_id' })
  cajaId!: string;

  /** ID de la bodega de origen */
  @Column({ type: 'uuid', name: 'bodega_origen_id' })
  bodegaOrigenId!: string;

  /** ID del hospital de destino */
  @Column({ type: 'uuid', name: 'hospital_destino_id' })
  hospitalDestinoId!: string;

  /** Estado actual de la orden */
  @Column({
    type: 'enum',
    enum: EstadoOrdenDespacho,
    default: EstadoOrdenDespacho.GENERADA,
  })
  estado!: EstadoOrdenDespacho;

  /** Prioridad de la orden (normal para flujo regular, urgente para reposición médico) */
  @Column({
    type: 'enum',
    enum: PrioridadOrden,
    default: PrioridadOrden.NORMAL,
  })
  prioridad!: PrioridadOrden;

  /** Tiempo estimado de llegada al hospital (nullable hasta que Logística lo calcule) */
  @Column({ type: 'timestamptz', nullable: true })
  eta!: Date | null;

  @CreateDateColumn({ type: 'timestamptz', name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamptz', name: 'updated_at' })
  updatedAt!: Date;

  // ─── Relations ─────────────────────────────────────────────────────

  @ManyToOne('Reserva', { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'reserva_id' })
  reserva!: any;

  @ManyToOne('CajaQuirurgica', { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'caja_id' })
  caja!: any;
}
