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
 * Estructura JSON del contenido de la notificación al médico.
 * Detalla el estado de completitud y los items faltantes con criticidad.
 */
export interface ContenidoNotificacion {
  /** Porcentaje o estado de completitud de la caja */
  estadoCompletitud: string;
  /** Lista de items faltantes con código y nombre */
  itemsFaltantes: Array<{
    itemId: string;
    codigo: string;
    nombre: string;
  }>;
  /** Clasificación de criticidad global de la incompletitud */
  clasificacionCriticidad: 'ALTA' | 'MEDIA' | 'BAJA';
}

/**
 * Entidad NotificacionMedico.
 *
 * Registra la notificación enviada al médico cuando se selecciona una
 * caja incompleta para reserva. Incluye la respuesta del médico
 * (aceptar o rechazar la caja incompleta).
 *
 * Requirements: 2.1, 2.4
 */
@Entity('notificaciones_medico')
export class NotificacionMedico {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  /** ID de la reserva asociada */
  @Column({ type: 'uuid', name: 'reserva_id' })
  reservaId!: string;

  /** ID del médico notificado */
  @Column({ type: 'uuid', name: 'medico_id' })
  medicoId!: string;

  /** ID de la caja quirúrgica involucrada */
  @Column({ type: 'uuid', name: 'caja_id' })
  cajaId!: string;

  /**
   * Contenido detallado de la notificación (JSON).
   * Incluye estado de completitud, items faltantes y clasificación de criticidad.
   */
  @Column({ type: 'jsonb', name: 'contenido' })
  contenido!: ContenidoNotificacion;

  /**
   * Respuesta del médico.
   * - null: pendiente de respuesta
   * - true: el médico acepta la caja incompleta
   * - false: el médico rechaza la caja incompleta
   */
  @Column({ type: 'boolean', nullable: true })
  respuesta!: boolean | null;

  /** Fecha y hora en que el médico respondió (null si aún no responde) */
  @Column({ type: 'timestamptz', nullable: true, name: 'fecha_respuesta' })
  fechaRespuesta!: Date | null;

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
