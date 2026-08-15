import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  Index,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';
import { RolUsuario } from '@control-existencias/shared';

/**
 * Entidad Usuario.
 * Representa un operador del sistema con identidad vinculada a un pool BPMN.
 * Cada operador firma acciones con su identidad en los puntos de transferencia.
 */
@Entity('usuarios')
@Index('IDX_usuario_email', ['email'], { unique: true })
export class Usuario {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 255, unique: true })
  email!: string;

  @Column({ type: 'varchar', length: 255, name: 'password_hash' })
  passwordHash!: string;

  @Column({ type: 'varchar', length: 100 })
  nombre!: string;

  @Column({ type: 'varchar', length: 100 })
  apellido!: string;

  @Column({
    type: 'enum',
    enum: RolUsuario,
  })
  rol!: RolUsuario;

  /** Pool asignado al operador (puede diferir del rol en ciertos contextos) */
  @Column({ type: 'varchar', length: 100, name: 'pool_asignado' })
  poolAsignado!: string;

  @Column({ type: 'boolean', default: true })
  activo!: boolean;

  /** Token de refresh hasheado para invalidación */
  @Column({ type: 'varchar', length: 255, nullable: true, name: 'refresh_token_hash' })
  refreshTokenHash!: string | null;

  @CreateDateColumn({ type: 'timestamptz', name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamptz', name: 'updated_at' })
  updatedAt!: Date;
}
