import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
  CreateDateColumn,
  UpdateDateColumn,
  BeforeInsert,
  BeforeUpdate,
} from 'typeorm';
import {
  TipoItem,
  Lateralidad,
  ClasificacionItem,
  EstadoItem,
} from '@control-existencias/shared';

/**
 * Entidad que representa un item quirúrgico individual (instancia física)
 * dentro de una caja quirúrgica. Incluye placas, tornillos, instrumentos,
 * implantes y accesorios.
 *
 * Reglas de validación:
 * - Lateralidad obligatoria para PLACA e IMPLANTE
 * - Medida obligatoria para TORNILLO
 * - imagenesReferencia se usa para entrenamiento del modelo IA (Fase 1)
 *
 * Requirements: 6.4, 11.1
 */
@Entity('items_quirurgicos')
export class ItemQuirurgico {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  /** Código SKU del catálogo de fabricante (Cat. No.) */
  @Column({ type: 'varchar', length: 100 })
  codigo!: string;

  @Column({ type: 'varchar', length: 255 })
  nombre!: string;

  @Column({ type: 'text', nullable: true })
  descripcion!: string | null;

  /** Tipo de item: PLACA, TORNILLO, INSTRUMENTO, IMPLANTE, ACCESORIO */
  @Column({ type: 'enum', enum: TipoItem })
  tipo!: TipoItem;

  /**
   * Lateralidad del item. Obligatoria para PLACA e IMPLANTE.
   * Nullable para otros tipos.
   */
  @Column({ type: 'enum', enum: Lateralidad, nullable: true })
  lateralidad!: Lateralidad | null;

  /**
   * Medida del item (ej: "14mm"). Obligatoria para TORNILLO.
   * Formato libre para soportar diferentes unidades y formatos.
   */
  @Column({ type: 'varchar', length: 50, nullable: true })
  medida!: string | null;

  /**
   * Diámetro del tornillo en mm (ej: 2.0, 2.4, 2.7, 3.0, 4.0).
   * Aplica principalmente a tornillos.
   */
  @Column({ type: 'decimal', precision: 4, scale: 1, nullable: true })
  diametro!: number | null;

  /**
   * URLs de imágenes de referencia para entrenamiento del modelo IA (Fase 1).
   * Usadas para reconocimiento visual por YOLO.
   */
  @Column({ type: 'jsonb', default: [] })
  imagenesReferencia!: string[];

  /** Clasificación: DESECHABLE (se consume) o REUTILIZABLE (debe volver) */
  @Column({ type: 'enum', enum: ClasificacionItem })
  clasificacion!: ClasificacionItem;

  /**
   * Cantidad esperada en la posición del caddy según catálogo.
   * Ej: 4 para tornillos ≤20mm, 3 para >20mm, 2 para osteopenia.
   */
  @Column({ type: 'int', default: 1 })
  cantidadEsperada!: number;

  /**
   * Posición de referencia en el caddy (ej: "A", "B", "C").
   * Clave para identificación IA en Fase 1: la posición fija
   * en el caddy actúa como identificador implícito del item.
   */
  @Column({ type: 'varchar', length: 20, nullable: true })
  posicionEnCaddy!: string | null;

  /** Estado actual del item en el ciclo logístico */
  @Column({ type: 'enum', enum: EstadoItem, default: EstadoItem.DISPONIBLE })
  estado!: EstadoItem;

  /** ID de la caja quirúrgica a la que pertenece este item */
  @Column({ type: 'uuid', nullable: true })
  cajaQuirurgicaId!: string | null;

  /**
   * Relación ManyToOne con CajaQuirurgica.
   * Se define con referencia por string para evitar dependencia circular
   * hasta que la relación inversa se configure.
   */
  @ManyToOne('CajaQuirurgica', 'items', { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'cajaQuirurgicaId' })
  cajaQuirurgica!: any;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt!: Date;

  /**
   * Validación: lateralidad requerida si tipo es PLACA o IMPLANTE.
   * Medida requerida si tipo es TORNILLO.
   */
  @BeforeInsert()
  @BeforeUpdate()
  validateFields(): void {
    if (
      (this.tipo === TipoItem.PLACA || this.tipo === TipoItem.IMPLANTE) &&
      !this.lateralidad
    ) {
      throw new Error(
        `Lateralidad es obligatoria para items de tipo ${this.tipo}`,
      );
    }

    if (this.tipo === TipoItem.TORNILLO && !this.medida) {
      throw new Error('Medida es obligatoria para items de tipo TORNILLO');
    }
  }
}
