import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
} from 'typeorm';

/**
 * Tipos de firma digital según el punto de control BPMN.
 */
export enum TipoFirma {
  SALIDA_BODEGA = 'SALIDA_BODEGA',
  RECEPCION_ESTERILIZACION = 'RECEPCION_ESTERILIZACION',
  SALIDA_ESTERILIZACION = 'SALIDA_ESTERILIZACION',
  RECEPCION_PABELLON = 'RECEPCION_PABELLON',
  POST_CIRUGIA = 'POST_CIRUGIA',
  RETORNO_ESTERILIZACION = 'RETORNO_ESTERILIZACION',
  RETORNO_BODEGA = 'RETORNO_BODEGA',
}

/**
 * Estructura del contenido firmado digitalmente.
 * Incluye los items confirmados, identidad del operador y timestamp.
 */
export interface ContenidoFirmado {
  /** ID del registro fotográfico asociado */
  registroFotograficoId: string;
  /** ID de la caja quirúrgica */
  cajaId: string;
  /** Items confirmados por el operador */
  itemsConfirmados: string[];
  /** Ajustes manuales aplicados (si los hay) */
  ajustesManuales?: { itemId: string; accion: string; detalle: string }[];
  /** Timestamp ISO del momento de firma */
  timestamp: string;
  /** Identidad del operador */
  operador: {
    id: string;
    nombre: string;
    apellido: string;
    email: string;
    rol: string;
  };
}

/**
 * Firma Digital - Registro criptográfico inmutable vinculado a la identidad
 * del operador que valida una transferencia o acción en un punto de control.
 *
 * Cada firma contiene un hash SHA-256 del contenido firmado, vinculando
 * de forma inmutable los items confirmados, el timestamp y la identidad del operador.
 *
 * Requirements: 9.1, 4.6
 */
@Entity('firmas_digitales')
export class FirmaDigital {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /** ID del operador que firma */
  @Column({ type: 'uuid', name: 'operador_id' })
  operadorId: string;

  /** Contenido firmado serializado como JSON */
  @Column({ type: 'jsonb', name: 'contenido_firmado' })
  contenidoFirmado: ContenidoFirmado;

  /** Hash SHA-256 del contenido firmado para verificación de integridad */
  @Column({ type: 'varchar', length: 64, name: 'hash_sha256' })
  hashSHA256: string;

  /** Tipo de firma según el punto de control BPMN */
  @Column({
    type: 'enum',
    enum: TipoFirma,
    name: 'tipo_firma',
  })
  tipoFirma: TipoFirma;

  /** Timestamp del momento exacto de la firma */
  @CreateDateColumn({ type: 'timestamptz' })
  timestamp: Date;
}
