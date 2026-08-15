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
 * Estado de una reserva en el flujo BPMN del Pool Vendedor.
 */
export enum EstadoReserva {
  PENDIENTE_MEDICO = 'PENDIENTE_MEDICO',
  CONFIRMADA = 'CONFIRMADA',
  EN_REPOSICION = 'EN_REPOSICION',
  CANCELADA = 'CANCELADA',
}

/**
 * Entidad Reserva.
 *
 * Representa la asignación de una caja quirúrgica a una cirugía programada.
 * Gestiona el flujo de confirmación que puede requerir aceptación del médico
 * si la caja está incompleta.
 *
 * Regla de negocio clave:
 * - Si la caja está incompleta (completa = false), no se puede transicionar
 *   a CONFIRMADA mientras medicoAcepta sea null (pendiente de respuesta).
 *
 * Requirements: 1.4, 1.5, 2.1, 2.4
 */
@Entity('reservas')
export class Reserva {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  /** ID de la caja quirúrgica reservada */
  @Column({ type: 'uuid', name: 'caja_id' })
  cajaId!: string;

  /** ID de la cirugía programada */
  @Column({ type: 'uuid', name: 'cirugia_id' })
  cirugiaId!: string;

  /** ID del vendedor/asistente que gestiona la reserva */
  @Column({ type: 'uuid', name: 'vendedor_id' })
  vendedorId!: string;

  /** ID del médico responsable de la cirugía */
  @Column({ type: 'uuid', name: 'medico_id' })
  medicoId!: string;

  /** ID del hospital destino de la caja */
  @Column({ type: 'uuid', name: 'hospital_destino_id' })
  hospitalDestinoId!: string;

  /** Estado actual de la reserva */
  @Column({
    type: 'enum',
    enum: EstadoReserva,
    default: EstadoReserva.PENDIENTE_MEDICO,
  })
  estado!: EstadoReserva;

  /**
   * Si la caja está completa (todos los items del contenido maestro presentes).
   * Cuando es true, no se requiere aceptación del médico para confirmar.
   */
  @Column({ type: 'boolean', default: false })
  completa!: boolean;

  /**
   * Respuesta del médico sobre la caja incompleta.
   * - null: pendiente de respuesta
   * - true: el médico acepta la caja incompleta
   * - false: el médico rechaza la caja incompleta
   *
   * Regla: si completa = false y medicoAcepta = null, no se puede confirmar.
   */
  @Column({ type: 'boolean', nullable: true, name: 'medico_acepta' })
  medicoAcepta!: boolean | null;

  /** Fecha programada de la cirugía */
  @Column({ type: 'timestamptz', name: 'fecha_cirugia' })
  fechaCirugia!: Date;

  @CreateDateColumn({ type: 'timestamptz', name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamptz', name: 'updated_at' })
  updatedAt!: Date;

  // ─── Relations ─────────────────────────────────────────────────────

  @ManyToOne('CajaQuirurgica', { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'caja_id' })
  caja!: any;

  // ─── Business Logic ────────────────────────────────────────────────

  /**
   * Valida si la reserva puede ser confirmada.
   * - Cajas completas se confirman directamente.
   * - Cajas incompletas requieren aceptación explícita del médico (medicoAcepta = true).
   *
   * @returns true si la confirmación es posible
   */
  puedeConfirmar(): boolean {
    if (this.completa) {
      return true;
    }
    // Si caja incompleta, medicoAcepta no puede ser null (pendiente)
    return this.medicoAcepta === true;
  }

  /**
   * Intenta confirmar la reserva. Lanza error si no se cumplen las condiciones.
   * @throws Error si la caja está incompleta y no hay aceptación del médico
   */
  confirmar(): void {
    if (!this.puedeConfirmar()) {
      if (this.medicoAcepta === null) {
        throw new Error(
          'No se puede confirmar la reserva: la caja está incompleta y no existe aceptación del médico (pendiente de respuesta)',
        );
      }
      if (this.medicoAcepta === false) {
        throw new Error(
          'No se puede confirmar la reserva: el médico rechazó la caja incompleta',
        );
      }
    }
    this.estado = EstadoReserva.CONFIRMADA;
  }
}
