import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';
import { PuntoControl } from '@control-existencias/shared';

/**
 * Tipos de discrepancia detectada entre registros fotográficos
 * en puntos de control consecutivos.
 */
export enum TipoDiscrepancia {
  ITEM_FALTANTE = 'ITEM_FALTANTE',
  ITEM_SOBRANTE = 'ITEM_SOBRANTE',
  LATERALIDAD_INCORRECTA = 'LATERALIDAD_INCORRECTA',
  MEDIDA_INCORRECTA = 'MEDIDA_INCORRECTA',
  ITEM_DANADO = 'ITEM_DANADO',
}

/**
 * Estado de la discrepancia en el flujo de resolución.
 */
export enum EstadoDiscrepancia {
  DETECTADA = 'DETECTADA',
  EN_REVISION = 'EN_REVISION',
  RESUELTA = 'RESUELTA',
  ESCALADA = 'ESCALADA',
}

/**
 * Clasificación de faltantes. Solo aplica cuando tipo = ITEM_FALTANTE.
 * Determina si el item fue consumido justificadamente o es una pérdida real.
 */
export enum ClasificacionFaltante {
  CONSUMIDO_JUSTIFICADO = 'CONSUMIDO_JUSTIFICADO',
  PERDIDA_CONFIRMADA = 'PERDIDA_CONFIRMADA',
  PENDIENTE_CLASIFICACION = 'PENDIENTE_CLASIFICACION',
}

/**
 * Discrepancia - Diferencia detectada entre el contenido registrado
 * en un punto de control vs el registro de referencia del punto anterior.
 *
 * Las discrepancias se detectan al comparar registros fotográficos entre
 * puntos de control consecutivos del ciclo logístico. Pueden ser items
 * faltantes, sobrantes, con lateralidad incorrecta, medida incorrecta o dañados.
 *
 * Para items faltantes, se aplica una clasificación adicional:
 * - CONSUMIDO_JUSTIFICADO: item consumido reportado por pabellón
 * - PERDIDA_CONFIRMADA: item no reportado como consumido (genera alerta)
 * - PENDIENTE_CLASIFICACION: aún no se ha determinado la causa
 *
 * Requirements: 7.3, 7.4, 8.5
 */
@Entity('discrepancias')
export class Discrepancia {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /** ID del ciclo logístico en el que se detectó la discrepancia */
  @Column({ type: 'uuid', name: 'ciclo_id' })
  cicloId: string;

  /** ID de la caja quirúrgica involucrada */
  @Column({ type: 'uuid', name: 'caja_id' })
  cajaId: string;

  /** Tipo de discrepancia detectada */
  @Column({
    type: 'enum',
    enum: TipoDiscrepancia,
    name: 'tipo',
  })
  tipo: TipoDiscrepancia;

  /** Estado actual de la discrepancia en el flujo de resolución */
  @Column({
    type: 'enum',
    enum: EstadoDiscrepancia,
    name: 'estado',
    default: EstadoDiscrepancia.DETECTADA,
  })
  estado: EstadoDiscrepancia;

  /**
   * Clasificación del faltante. Solo aplica cuando tipo = ITEM_FALTANTE.
   * Nullable para otros tipos de discrepancia.
   */
  @Column({
    type: 'enum',
    enum: ClasificacionFaltante,
    name: 'clasificacion',
    nullable: true,
  })
  clasificacion: ClasificacionFaltante | null;

  /** Punto de control donde se detectó la discrepancia */
  @Column({
    type: 'enum',
    enum: PuntoControl,
    name: 'punto_deteccion',
  })
  puntoDeteccion: PuntoControl;

  /** ID del item quirúrgico involucrado en la discrepancia */
  @Column({ type: 'uuid', name: 'item_id' })
  itemId: string;

  /** ID del registro fotográfico que evidencia la discrepancia */
  @Column({ type: 'uuid', name: 'evidencia_fotografica_id' })
  evidenciaFotograficaId: string;

  /** ID del registro fotográfico de referencia contra el cual se compara */
  @Column({ type: 'uuid', name: 'registro_referencia_id' })
  registroReferenciaId: string;

  /** Descripción detallada de la discrepancia detectada */
  @Column({ type: 'text', nullable: true })
  descripcion: string | null;

  /** Texto de resolución cuando la discrepancia se resuelve */
  @Column({ type: 'text', nullable: true })
  resolucion: string | null;

  /** ID del operador que resolvió la discrepancia */
  @Column({ type: 'uuid', name: 'resuelto_por_id', nullable: true })
  resueltoPorId: string | null;

  /** Fecha y hora en que se resolvió la discrepancia */
  @Column({ type: 'timestamptz', name: 'fecha_resolucion', nullable: true })
  fechaResolucion: Date | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;

  // ─── Relations ───────────────────────────────────────────────────────

  /**
   * Relación ManyToOne con CicloLogistico.
   * Cada discrepancia pertenece a un ciclo logístico específico.
   */
  @ManyToOne('CicloLogistico', { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'ciclo_id' })
  ciclo: any;

  /**
   * Relación ManyToOne con CajaQuirurgica (a través de CicloLogistico).
   */
  @ManyToOne('CajaQuirurgica', { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'caja_id' })
  caja: any;

  /**
   * Relación ManyToOne con RegistroFotografico: la evidencia fotográfica
   * que muestra la discrepancia.
   */
  @ManyToOne('RegistroFotografico', { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'evidencia_fotografica_id' })
  evidenciaFotografica: any;

  /**
   * Relación ManyToOne con RegistroFotografico: el registro de referencia
   * del punto de control anterior contra el cual se comparó.
   */
  @ManyToOne('RegistroFotografico', { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'registro_referencia_id' })
  registroReferencia: any;

  /**
   * Relación ManyToOne con ItemQuirurgico: el item en cuestión.
   */
  @ManyToOne('ItemQuirurgico', { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'item_id' })
  item: any;
}
