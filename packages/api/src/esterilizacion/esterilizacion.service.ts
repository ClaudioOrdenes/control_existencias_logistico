import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { createHash, randomUUID } from 'crypto';
import { EstadoCaja } from '@control-existencias/shared';
import { CajaQuirurgica } from '../entities/caja-quirurgica.entity';
import { CicloLogistico } from '../entities/ciclo-logistico.entity';
import {
  FirmaDigital,
  TipoFirma,
  ContenidoFirmado,
} from '../entities/firma-digital.entity';
import { Usuario } from '../entities/usuario.entity';
import { MessagingService } from '../messaging/messaging.service';
import { EXCHANGES, QUEUES } from '../messaging/messaging.constants';
import { CajaEntregadaEvent } from '../messaging/messaging.interfaces';
import {
  RecepcionEsterilizacion,
  EstadoRecepcionEsterilizacion,
} from './entities/recepcion-esterilizacion.entity';
import { EsterilizacionConsumerService } from './esterilizacion-consumer.service';
import { EsterilizarDto } from './dto/esterilizar.dto';
import { FotoPostEsterilizacionDto } from './dto/foto-post-esterilizacion.dto';
import { EntregarPabellonDto } from './dto/entregar-pabellon.dto';

/**
 * Resultado del registro de esterilización.
 */
export interface ResultadoEsterilizacion {
  recepcionId: string;
  cajaId: string;
  estado: EstadoRecepcionEsterilizacion;
  fechaEsterilizacion: Date;
}

/**
 * Resultado de la foto post-esterilización.
 */
export interface ResultadoFotoPostEsterilizacion {
  recepcionId: string;
  cajaId: string;
  imagenKeys: string[];
  fechaCaptura: Date;
}

/**
 * Resultado de la entrega a pabellón.
 */
export interface ResultadoEntregaPabellon {
  cajaId: string;
  cicloId: string;
  firmaDigitalId: string;
  nuevoEstado: EstadoCaja;
  messageId: string;
}

/**
 * Servicio de Esterilización - Proceso de esterilización y entrega a pabellón.
 *
 * Gestiona:
 * - Registro del proceso de esterilización
 * - Fotografía post-esterilización (OPCIONAL)
 * - Firma digital de salida hacia pabellón
 * - Publicación de CajaEntregadaEvent al exchange esterilizacion-pabellon
 *
 * Requirements: 5.5, 5.6
 */
@Injectable()
export class EsterilizacionService {
  private readonly logger = new Logger(EsterilizacionService.name);

  constructor(
    @InjectRepository(CajaQuirurgica)
    private readonly cajaRepository: Repository<CajaQuirurgica>,
    @InjectRepository(CicloLogistico)
    private readonly cicloRepository: Repository<CicloLogistico>,
    @InjectRepository(FirmaDigital)
    private readonly firmaRepository: Repository<FirmaDigital>,
    @InjectRepository(Usuario)
    private readonly usuarioRepository: Repository<Usuario>,
    private readonly messagingService: MessagingService,
    private readonly consumerService: EsterilizacionConsumerService,
  ) {}

  /**
   * Registra el proceso de esterilización de una caja.
   *
   * Valida que la recepción exista y esté en estado VERIFICADA,
   * luego transiciona a EN_ESTERILIZACION y finalmente a LISTA_ENTREGA.
   *
   * @param cajaId - UUID de la caja a esterilizar
   * @param dto - Datos del proceso de esterilización
   * @returns Resultado del registro de esterilización
   *
   * Requirements: 5.5
   */
  async esterilizar(
    cajaId: string,
    dto: EsterilizarDto,
  ): Promise<ResultadoEsterilizacion> {
    // Find the recepcion for this caja
    const recepcion = this.findRecepcionByCajaId(cajaId);
    if (!recepcion) {
      throw new NotFoundException(
        `No se encontró recepción para la caja ${cajaId} en esterilización`,
      );
    }

    // Validate recepcion is in VERIFICADA state (reception was confirmed)
    if (recepcion.estado !== EstadoRecepcionEsterilizacion.VERIFICADA) {
      throw new BadRequestException(
        `La recepción debe estar en estado VERIFICADA para esterilizar. ` +
          `Estado actual: ${recepcion.estado}`,
      );
    }

    // Transition recepcion to EN_ESTERILIZACION then LISTA_ENTREGA
    recepcion.estado = EstadoRecepcionEsterilizacion.EN_ESTERILIZACION;
    recepcion.fechaActualizacion = new Date();

    // Mark as sterilized (LISTA_ENTREGA)
    recepcion.estado = EstadoRecepcionEsterilizacion.LISTA_ENTREGA;
    recepcion.fechaActualizacion = new Date();

    this.logger.log(
      `Caja ${cajaId} esterilizada exitosamente. ` +
        `Recepción ${recepcion.id} en estado ${recepcion.estado}`,
    );

    return {
      recepcionId: recepcion.id,
      cajaId,
      estado: recepcion.estado,
      fechaEsterilizacion: recepcion.fechaActualizacion,
    };
  }

  /**
   * Registra la fotografía post-esterilización (OPCIONAL).
   *
   * Este endpoint está disponible pero no es obligatorio en el flujo.
   * Permite capturar evidencia fotográfica después de la esterilización.
   *
   * @param cajaId - UUID de la caja
   * @param dto - Datos de la foto post-esterilización
   * @returns Resultado del registro fotográfico
   *
   * Requirements: 5.5
   */
  async fotoPostEsterilizacion(
    cajaId: string,
    dto: FotoPostEsterilizacionDto,
  ): Promise<ResultadoFotoPostEsterilizacion> {
    // Find the recepcion for this caja
    const recepcion = this.findRecepcionByCajaId(cajaId);
    if (!recepcion) {
      throw new NotFoundException(
        `No se encontró recepción para la caja ${cajaId} en esterilización`,
      );
    }

    // Validate recepcion is in LISTA_ENTREGA (already sterilized)
    if (recepcion.estado !== EstadoRecepcionEsterilizacion.LISTA_ENTREGA) {
      throw new BadRequestException(
        `La caja debe estar esterilizada (LISTA_ENTREGA) para tomar foto post-esterilización. ` +
          `Estado actual: ${recepcion.estado}`,
      );
    }

    this.logger.log(
      `Foto post-esterilización registrada para caja ${cajaId} ` +
        `(${dto.imagenKeys.length} imagen(es))`,
    );

    return {
      recepcionId: recepcion.id,
      cajaId,
      imagenKeys: dto.imagenKeys,
      fechaCaptura: new Date(),
    };
  }

  /**
   * Entrega la caja esterilizada al pabellón.
   *
   * Flujo:
   * 1. Valida que la recepción esté en LISTA_ENTREGA
   * 2. Valida que el operador exista
   * 3. Crea FirmaDigital con tipo SALIDA_ESTERILIZACION
   * 4. Actualiza CicloLogistico.registroEsterilizacionSalidaId
   * 5. Transiciona estado de la caja: EN_ESTERILIZACION → EN_PABELLON
   * 6. Publica CajaEntregadaEvent al exchange esterilizacion-pabellon
   * 7. Marca la recepción como ENTREGADA
   *
   * @param cajaId - UUID de la caja a entregar
   * @param dto - Datos de la entrega (firma digital requerida)
   * @returns Resultado de la entrega con firma y messageId
   *
   * Requirements: 5.6
   */
  async entregarPabellon(
    cajaId: string,
    dto: EntregarPabellonDto,
  ): Promise<ResultadoEntregaPabellon> {
    // 1. Find and validate recepcion
    const recepcion = this.findRecepcionByCajaId(cajaId);
    if (!recepcion) {
      throw new NotFoundException(
        `No se encontró recepción para la caja ${cajaId} en esterilización`,
      );
    }

    if (recepcion.estado !== EstadoRecepcionEsterilizacion.LISTA_ENTREGA) {
      throw new BadRequestException(
        `La caja debe estar esterilizada (LISTA_ENTREGA) para entregar a pabellón. ` +
          `Estado actual: ${recepcion.estado}`,
      );
    }

    // 2. Validate operador exists
    const operador = await this.usuarioRepository.findOne({
      where: { id: dto.operadorId },
    });

    if (!operador) {
      throw new NotFoundException(
        `Operador ${dto.operadorId} no encontrado`,
      );
    }

    // 3. Create FirmaDigital with tipo SALIDA_ESTERILIZACION
    const now = new Date();
    const contenidoFirmado: ContenidoFirmado = {
      registroFotograficoId: dto.registroFotograficoId || recepcion.registroSalidaId,
      cajaId,
      itemsConfirmados: dto.itemsConfirmados,
      timestamp: now.toISOString(),
      operador: {
        id: operador.id,
        nombre: operador.nombre,
        apellido: operador.apellido,
        email: operador.email,
        rol: operador.rol,
      },
    };

    const hashSHA256 = createHash('sha256')
      .update(JSON.stringify(contenidoFirmado))
      .digest('hex');

    const firma = this.firmaRepository.create({
      operadorId: dto.operadorId,
      contenidoFirmado,
      hashSHA256,
      tipoFirma: TipoFirma.SALIDA_ESTERILIZACION,
    });

    const firmaGuardada = await this.firmaRepository.save(firma);

    this.logger.log(
      `Firma digital de salida creada: ${firmaGuardada.id} ` +
        `(tipo: ${TipoFirma.SALIDA_ESTERILIZACION}, operador: ${dto.operadorId})`,
    );

    // 4. Update CicloLogistico.registroEsterilizacionSalidaId
    const ciclo = await this.cicloRepository.findOne({
      where: { id: dto.cicloId },
    });

    if (!ciclo) {
      throw new NotFoundException(
        `Ciclo logístico ${dto.cicloId} no encontrado`,
      );
    }

    ciclo.registroEsterilizacionSalidaId = firmaGuardada.id;
    await this.cicloRepository.save(ciclo);

    this.logger.log(
      `CicloLogistico ${dto.cicloId} actualizado con registroEsterilizacionSalidaId: ${firmaGuardada.id}`,
    );

    // 5. Transition caja state: EN_ESTERILIZACION → EN_PABELLON
    const caja = await this.cajaRepository.findOne({
      where: { id: cajaId },
    });

    if (!caja) {
      throw new NotFoundException(
        `Caja quirúrgica ${cajaId} no encontrada`,
      );
    }

    caja.transicionarEstado(EstadoCaja.EN_PABELLON);
    await this.cajaRepository.save(caja);

    this.logger.log(
      `Caja ${cajaId} transicionada a ${EstadoCaja.EN_PABELLON}`,
    );

    // 6. Publish CajaEntregadaEvent to exchange esterilizacion-pabellon
    const evento: CajaEntregadaEvent = {
      cajaId,
      cicloId: dto.cicloId,
      registroEsterilizacionId: firmaGuardada.id,
      operadorId: dto.operadorId,
      esterilizada: true,
    };

    const messageId = await this.messagingService.publish(
      EXCHANGES.ESTERILIZACION_PABELLON,
      QUEUES.CAJA_ENTREGADA.routingKey,
      evento,
      'esterilizacion',
      'caja.entregada',
    );

    this.logger.log(
      `CajaEntregadaEvent publicado en exchange ${EXCHANGES.ESTERILIZACION_PABELLON} ` +
        `(messageId: ${messageId}, caja: ${cajaId})`,
    );

    // 7. Mark recepcion as ENTREGADA
    recepcion.estado = EstadoRecepcionEsterilizacion.ENTREGADA;
    recepcion.fechaActualizacion = new Date();

    return {
      cajaId,
      cicloId: dto.cicloId,
      firmaDigitalId: firmaGuardada.id,
      nuevoEstado: EstadoCaja.EN_PABELLON,
      messageId,
    };
  }

  /**
   * Helper: Find a recepcion record by cajaId in the consumer service.
   */
  private findRecepcionByCajaId(cajaId: string): RecepcionEsterilizacion | undefined {
    const recepciones = this.consumerService.getRecepciones();
    return recepciones.find((r) => r.cajaId === cajaId);
  }
}
