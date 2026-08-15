import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  Index,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import {
  TipoItem,
  ClasificacionItem,
  GrupoTamano,
  Lateralidad,
} from '@control-existencias/shared';
import { CajaQuirurgica } from './caja-quirurgica.entity';
import { ContenedorJerarquico } from './contenedor-jerarquico.entity';

/**
 * Entidad ContenidoMaestroItem.
 * Define los items esperados en una caja quirúrgica según el catálogo del fabricante.
 * Cada registro vincula un SKU esperado a su posición en la jerarquía del contenedor.
 *
 * Esto es la "lista maestra" contra la que se compara el contenido real
 * para calcular completitud (M − A) y para conciliación.
 */
@Entity('contenido_maestro_items')
@Index('IDX_maestro_caja', ['cajaId'])
@Index('IDX_maestro_contenedor', ['contenedorId'])
@Index('IDX_maestro_codigo_caja', ['codigoFabricante', 'cajaId'])
export class ContenidoMaestroItem {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  /** Caja a la que pertenece este item maestro */
  @ManyToOne(() => CajaQuirurgica, (caja) => caja.contenidoMaestro, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'caja_id' })
  caja!: CajaQuirurgica;

  @Column({ type: 'uuid', name: 'caja_id' })
  cajaId!: string;

  /** Contenedor donde reside este item en la jerarquía */
  @ManyToOne(() => ContenedorJerarquico, { nullable: true, eager: false })
  @JoinColumn({ name: 'contenedor_id' })
  contenedor!: ContenedorJerarquico | null;

  @Column({ type: 'uuid', nullable: true, name: 'contenedor_id' })
  contenedorId!: string | null;

  /** Código Cat. No. del fabricante (ej: "7240-2406N") */
  @Column({ type: 'varchar', length: 100 })
  codigoFabricante!: string;

  /** Descripción del item (ej: "2.4mm Cortex Screw") */
  @Column({ type: 'varchar', length: 255 })
  descripcion!: string;

  @Column({
    type: 'enum',
    enum: TipoItem,
  })
  tipo!: TipoItem;

  /** Subtipo específico (ej: "Cortex Screw", "Locking Screw", "Flex Plate") */
  @Column({ type: 'varchar', length: 100, nullable: true })
  subtipo!: string | null;

  @Column({
    type: 'enum',
    enum: ClasificacionItem,
  })
  clasificacion!: ClasificacionItem;

  /** Posición de referencia en el contenedor (Ref A, B, C...) */
  @Column({ type: 'varchar', length: 50, nullable: true })
  posicionReferencia!: string | null;

  /** Cantidad esperada según el catálogo (4 para ≤20mm, 3 para >20mm, 2 para osteopenia) */
  @Column({ type: 'smallint', default: 1 })
  cantidadEsperada!: number;

  /** Longitud en mm (para tornillos) */
  @Column({ type: 'decimal', precision: 6, scale: 2, nullable: true })
  longitud!: number | null;

  /** Diámetro en mm (para tornillos/pins) */
  @Column({ type: 'decimal', precision: 5, scale: 2, nullable: true })
  diametro!: number | null;

  /** Lateralidad (para placas si aplica) */
  @Column({
    type: 'enum',
    enum: Lateralidad,
    nullable: true,
  })
  lateralidad!: Lateralidad | null;

  /** Grupo de tamaño para clasificación IA */
  @Column({
    type: 'enum',
    enum: GrupoTamano,
    nullable: true,
  })
  grupoTamano!: GrupoTamano | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt!: Date;
}
