import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { PuntoControl, TipoItem, Lateralidad } from '@control-existencias/shared';

/**
 * Estado del registro fotográfico en el flujo de análisis.
 */
export enum EstadoRegistroFotografico {
  PENDIENTE_ANALISIS = 'PENDIENTE_ANALISIS',
  ANALIZADO = 'ANALIZADO',
  CONFIRMADO = 'CONFIRMADO',
  FIRMADO = 'FIRMADO',
}

/**
 * Estructura embebida/JSON para un item identificado por la IA.
 * Representa un item detectado en la imagen con su confianza y ubicación.
 */
export interface ItemIdentificado {
  /** ID del item en el catálogo maestro */
  itemId: string;
  /** Tipo de item detectado */
  tipo: TipoItem;
  /** Nivel de confianza de la detección (0.0 - 1.0) */
  confianza: number;
  /** Coordenadas del bounding box [x, y, width, height] */
  boundingBox: { x: number; y: number; width: number; height: number };
  /** Lateralidad detectada (para placas e implantes) */
  lateralidad: Lateralidad | null;
  /** Medida detectada (para tornillos, en mm) */
  medida: string | null;
}

/**
 * Resultado del análisis de IA sobre las imágenes capturadas.
 */
export interface ResultadoIA {
  /** Confianza general del análisis (0.0 - 1.0) */
  confianzaGeneral: number;
  /** Si la confianza cumple el umbral mínimo (85%) */
  cumpleUmbral: boolean;
  /** Items identificados con detalle */
  itemsIdentificados: ItemIdentificado[];
}

/**
 * Registro Fotográfico - Captura de imágenes del contenido de una caja
 * en un punto de control del flujo BPMN, procesada por IA para identificar items.
 *
 * Cada registro está vinculado a una CajaQuirurgica y un CicloLogistico,
 * y representa una sesión de captura fotográfica en un punto específico del proceso.
 *
 * Requirements: 4.1, 4.2, 5.1, 6.1, 7.1, 8.1
 */
@Entity('registros_fotograficos')
export class RegistroFotografico {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /** ID de la caja quirúrgica fotografiada */
  @Column({ type: 'uuid', name: 'caja_id' })
  cajaId: string;

  /** ID del ciclo logístico al que pertenece este registro */
  @Column({ type: 'uuid', name: 'ciclo_id' })
  cicloId: string;

  /** Punto de control BPMN donde se tomó la foto */
  @Column({
    type: 'enum',
    enum: PuntoControl,
    name: 'punto_control',
  })
  puntoControl: PuntoControl;

  /** ID del operador que realizó la captura */
  @Column({ type: 'uuid', name: 'operador_id' })
  operadorId: string;

  /**
   * Claves S3 de las imágenes capturadas.
   * Formato: {puntoControl}/{cajaId}/{cicloId}/{timestamp}.jpg
   */
  @Column({ type: 'text', array: true, name: 'imagen_keys' })
  imagenKeys: string[];

  /**
   * Resultado del análisis de IA (JSON).
   * Contiene confianza general, si cumple umbral, e items identificados con bounding boxes.
   */
  @Column({ type: 'jsonb', nullable: true, name: 'resultado_ia' })
  resultadoIA: ResultadoIA | null;

  /**
   * Número de intento de captura (1, 2 o 3).
   * El sistema permite hasta 3 intentos si la confianza no alcanza el umbral.
   */
  @Column({ type: 'smallint', name: 'intento_numero', default: 1 })
  intentoNumero: number;

  /**
   * Indica si el operador confirmó manualmente el contenido
   * cuando la IA no alcanzó el umbral de confianza tras 3 intentos.
   */
  @Column({ type: 'boolean', name: 'confirmacion_manual', default: false })
  confirmacionManual: boolean;

  /** ID de la firma digital asociada (nullable hasta que se firme) */
  @Column({ type: 'uuid', nullable: true, name: 'firma_digital_id' })
  firmaDigitalId: string | null;

  /** Estado del registro en el flujo de análisis */
  @Column({
    type: 'enum',
    enum: EstadoRegistroFotografico,
    default: EstadoRegistroFotografico.PENDIENTE_ANALISIS,
  })
  estado: EstadoRegistroFotografico;

  @CreateDateColumn({ type: 'timestamptz', name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz', name: 'updated_at' })
  updatedAt: Date;

  // ─── Relations ───────────────────────────────────────────────────────

  /**
   * Relación ManyToOne con CajaQuirurgica.
   * Se define con lazy string reference para evitar dependencia circular
   * hasta que la entidad CajaQuirurgica esté disponible.
   */
  @ManyToOne('CajaQuirurgica', { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'caja_id' })
  caja: any;

  /**
   * Relación ManyToOne con CicloLogistico.
   */
  @ManyToOne('CicloLogistico', { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'ciclo_id' })
  ciclo: any; // Lazy reference to avoid circular dependency
}
