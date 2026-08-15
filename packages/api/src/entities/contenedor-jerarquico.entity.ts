import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  Index,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  OneToMany,
  JoinColumn,
} from 'typeorm';
import { TipoContenedor } from '@control-existencias/shared';

/**
 * Entidad ContenedorJerarquico.
 * Representa la estructura jerárquica de una caja quirúrgica:
 * Case → Trays → Modules → Caddies.
 *
 * Cada contenedor puede tener hijos (sub-contenedores) e items directos.
 * El nivel se determina por el tipo: CASE=1, TRAY=2, MODULE=3, CADDY=4.
 */
@Entity('contenedores_jerarquicos')
@Index('IDX_contenedor_catalogo_codigo', ['catalogoFabricanteId', 'codigo'], { unique: true })
@Index('IDX_contenedor_padre', ['padreId'])
export class ContenedorJerarquico {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  /** Referencia al catálogo de fabricante de origen */
  @Column({ type: 'uuid' })
  catalogoFabricanteId!: string;

  @Column({
    type: 'enum',
    enum: TipoContenedor,
  })
  tipo!: TipoContenedor;

  /** Cat. No. del fabricante (ej: "7117-4973") */
  @Column({ type: 'varchar', length: 100 })
  codigo!: string;

  /** Nombre descriptivo (ej: "General Instrument Tray") */
  @Column({ type: 'varchar', length: 255 })
  descripcion!: string;

  /** Nivel en la jerarquía: 1=Case, 2=Tray, 3=Module, 4=Caddy */
  @Column({ type: 'smallint' })
  nivel!: number;

  /** Referencia al contenedor padre. null para el CASE raíz */
  @ManyToOne(() => ContenedorJerarquico, (c) => c.hijos, { nullable: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'padre_id' })
  padre!: ContenedorJerarquico | null;

  @Column({ type: 'uuid', nullable: true, name: 'padre_id' })
  padreId!: string | null;

  /** Sub-contenedores hijos */
  @OneToMany(() => ContenedorJerarquico, (c) => c.padre)
  hijos!: ContenedorJerarquico[];

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt!: Date;

  /**
   * Valida que la estructura jerárquica sea consistente.
   * Un CASE no debe tener padre; los demás sí.
   */
  validarJerarquia(): void {
    if (this.tipo === TipoContenedor.CASE && this.padreId !== null) {
      throw new Error('Un contenedor tipo CASE no puede tener padre.');
    }
    if (this.tipo !== TipoContenedor.CASE && this.padreId === null) {
      throw new Error(`Un contenedor tipo ${this.tipo} debe tener un padre.`);
    }

    const nivelEsperado = this.getNivelPorTipo();
    if (this.nivel !== nivelEsperado) {
      throw new Error(
        `El nivel del contenedor tipo ${this.tipo} debe ser ${nivelEsperado}, recibido: ${this.nivel}`,
      );
    }
  }

  private getNivelPorTipo(): number {
    switch (this.tipo) {
      case TipoContenedor.CASE:
        return 1;
      case TipoContenedor.TRAY:
        return 2;
      case TipoContenedor.MODULE:
        return 3;
      case TipoContenedor.CADDY:
        return 4;
      default:
        throw new Error(`Tipo de contenedor no reconocido: ${this.tipo}`);
    }
  }
}
