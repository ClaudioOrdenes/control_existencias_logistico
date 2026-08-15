import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  Index,
  CreateDateColumn,
  UpdateDateColumn,
  OneToMany,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { EstadoCaja, TipoCaja } from '@control-existencias/shared';
import { ContenedorJerarquico } from './contenedor-jerarquico.entity';
import { ContenidoMaestroItem } from './contenido-maestro-item.entity';

/**
 * Transiciones de estado válidas para una caja quirúrgica según el flujo BPMN.
 * Cada estado mapea a los estados a los que puede transicionar.
 */
export const TRANSICIONES_VALIDAS: Record<EstadoCaja, EstadoCaja[]> = {
  [EstadoCaja.EN_BODEGA]: [EstadoCaja.RESERVADA],
  [EstadoCaja.RESERVADA]: [EstadoCaja.EN_PREPARACION, EstadoCaja.EN_BODEGA],
  [EstadoCaja.EN_PREPARACION]: [EstadoCaja.EN_TRANSITO_HOSPITAL, EstadoCaja.EN_BODEGA],
  [EstadoCaja.EN_TRANSITO_HOSPITAL]: [EstadoCaja.EN_ESTERILIZACION],
  [EstadoCaja.EN_ESTERILIZACION]: [EstadoCaja.EN_PABELLON],
  [EstadoCaja.EN_PABELLON]: [EstadoCaja.EN_RETORNO_ESTERILIZACION],
  [EstadoCaja.EN_RETORNO_ESTERILIZACION]: [EstadoCaja.EN_RETORNO_BODEGA],
  [EstadoCaja.EN_RETORNO_BODEGA]: [EstadoCaja.EN_BODEGA],
};

/**
 * Valida si una transición de estado es permitida.
 * @param estadoActual Estado actual de la caja
 * @param nuevoEstado Estado al que se desea transicionar
 * @returns true si la transición es válida
 */
export function esTransicionValida(estadoActual: EstadoCaja, nuevoEstado: EstadoCaja): boolean {
  const transicionesPermitidas = TRANSICIONES_VALIDAS[estadoActual];
  return transicionesPermitidas.includes(nuevoEstado);
}

/**
 * Entidad CajaQuirurgica.
 * Representa un contenedor físico de instrumental/implantes quirúrgicos
 * con ciclo de vida trazado por el proceso BPMN de 5 pools.
 */
@Entity('cajas_quirurgicas')
@Index('IDX_caja_codigo_empresa', ['codigo', 'empresaId'], { unique: true })
export class CajaQuirurgica {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 100 })
  codigo!: string;

  @Column({ type: 'varchar', length: 255 })
  nombre!: string;

  @Column({ type: 'text', nullable: true })
  descripcion!: string | null;

  @Column({ type: 'uuid' })
  empresaId!: string;

  @Column({
    type: 'enum',
    enum: EstadoCaja,
    default: EstadoCaja.EN_BODEGA,
  })
  estado!: EstadoCaja;

  @Column({
    type: 'enum',
    enum: TipoCaja,
    default: TipoCaja.MIXTA,
  })
  tipo!: TipoCaja;

  /** Referencia al catálogo de fabricante de origen */
  @Column({ type: 'uuid', nullable: true })
  catalogoFabricanteId!: string | null;

  /** Referencia al contenedor raíz (tipo CASE) de la jerarquía */
  @ManyToOne(() => ContenedorJerarquico, { nullable: true, eager: false })
  @JoinColumn({ name: 'contenedor_raiz_id' })
  contenedorRaiz!: ContenedorJerarquico | null;

  @Column({ type: 'uuid', nullable: true, name: 'contenedor_raiz_id' })
  contenedorRaizId!: string | null;

  /** Items del contenido maestro esperados para esta caja */
  @OneToMany(() => ContenidoMaestroItem, (item) => item.caja, { cascade: true })
  contenidoMaestro!: ContenidoMaestroItem[];

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt!: Date;

  /**
   * Intenta transicionar al nuevo estado, lanza error si la transición no es válida.
   */
  transicionarEstado(nuevoEstado: EstadoCaja): void {
    if (!esTransicionValida(this.estado, nuevoEstado)) {
      throw new Error(
        `Transición de estado inválida: ${this.estado} → ${nuevoEstado}. ` +
          `Transiciones permitidas desde ${this.estado}: [${TRANSICIONES_VALIDAS[this.estado].join(', ')}]`,
      );
    }
    this.estado = nuevoEstado;
  }
}
