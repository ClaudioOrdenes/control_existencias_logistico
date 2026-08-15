import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { EstadoCaja } from '@control-existencias/shared';
import { CajaQuirurgica } from '../entities/caja-quirurgica.entity';
import { CicloLogistico } from '../entities/ciclo-logistico.entity';
import { RegistroFotografico } from '../entities/registro-fotografico.entity';
import { MessagingService } from '../messaging/messaging.service';
import { EXCHANGES, QUEUES } from '../messaging/messaging.constants';
import { CajaDespachadadEvent } from '../messaging/messaging.interfaces';
import { DespacharCajaDto } from './dto';

/**
 * Resultado del despacho de una caja.
 */
export interface ResultadoDespacho {
  cajaId: string;
  cicloId: string;
  nuevoEstado: EstadoCaja;
  messageId: string;
}

/**
 * Servicio para el despacho de cajas quirúrgicas desde Bodega hacia el hospital.
 *
 * Implementa la lógica de:
 * - Transición de estado EN_PREPARACION → EN_TRANSITO_HOSPITAL
 * - Publicación de CajaDespachadadEvent al exchange bodega-esterilizacion
 * - Registro del punto de control BODEGA_SALIDA en CicloLogistico
 *
 * Requirements: 4.7, 5.1
 */
@Injectable()
export class DespachoService {
  private readonly logger = new Logger(DespachoService.name);

  constructor(
    @InjectRepository(CajaQuirurgica)
    private readonly cajaRepository: Repository<CajaQuirurgica>,
    @InjectRepository(CicloLogistico)
    private readonly cicloRepository: Repository<CicloLogistico>,
    @InjectRepository(RegistroFotografico)
    private readonly registroRepository: Repository<RegistroFotografico>,
    private readonly messagingService: MessagingService,
  ) {}

  /**
   * Despacha una caja quirúrgica desde bodega al hospital.
   *
   * 1. Valida que la caja exista y esté en estado EN_PREPARACION
   * 2. Valida que el registro de salida exista y esté firmado (firmaDigitalId no null)
   * 3. Transiciona el estado de la caja a EN_TRANSITO_HOSPITAL
   * 4. Actualiza el CicloLogistico con el registroBodegaSalidaId
   * 5. Publica CajaDespachadadEvent al exchange bodega-esterilizacion
   *
   * @param cajaId - UUID de la caja a despachar
   * @param dto - Datos del despacho (cicloId, registroSalidaId, operadorId)
   * @returns Resultado del despacho con messageId de la notificación
   *
   * @throws NotFoundException si la caja o el ciclo no existen
   * @throws BadRequestException si el registro no está firmado o el estado es inválido
   */
  async despacharCaja(
    cajaId: string,
    dto: DespacharCajaDto,
  ): Promise<ResultadoDespacho> {
    // 1. Obtener y validar la caja
    const caja = await this.cajaRepository.findOne({ where: { id: cajaId } });
    if (!caja) {
      throw new NotFoundException(`Caja quirúrgica con ID ${cajaId} no encontrada`);
    }

    if (caja.estado !== EstadoCaja.EN_PREPARACION) {
      throw new BadRequestException(
        `La caja debe estar en estado EN_PREPARACION para ser despachada. ` +
          `Estado actual: ${caja.estado}`,
      );
    }

    // 2. Obtener y validar el ciclo logístico
    const ciclo = await this.cicloRepository.findOne({
      where: { id: dto.cicloId },
    });
    if (!ciclo) {
      throw new NotFoundException(
        `Ciclo logístico con ID ${dto.cicloId} no encontrado`,
      );
    }

    // 3. Obtener y validar el registro de salida (debe estar firmado)
    const registro = await this.registroRepository.findOne({
      where: { id: dto.registroSalidaId },
    });
    if (!registro) {
      throw new NotFoundException(
        `Registro fotográfico de salida con ID ${dto.registroSalidaId} no encontrado`,
      );
    }

    if (!registro.firmaDigitalId) {
      throw new BadRequestException(
        `El registro de salida debe estar firmado antes de despachar. ` +
          `El registro ${dto.registroSalidaId} no tiene firma digital asociada.`,
      );
    }

    // 4. Transicionar estado de la caja: EN_PREPARACION → EN_TRANSITO_HOSPITAL
    caja.transicionarEstado(EstadoCaja.EN_TRANSITO_HOSPITAL);
    await this.cajaRepository.save(caja);

    this.logger.log(
      `Caja ${cajaId} transicionada a ${EstadoCaja.EN_TRANSITO_HOSPITAL}`,
    );

    // 5. Registrar punto de control BODEGA_SALIDA en CicloLogistico
    ciclo.registroBodegaSalidaId = dto.registroSalidaId;
    await this.cicloRepository.save(ciclo);

    this.logger.log(
      `CicloLogistico ${dto.cicloId} actualizado con registroBodegaSalidaId: ${dto.registroSalidaId}`,
    );

    // 6. Publicar CajaDespachadadEvent al exchange bodega-esterilizacion
    const evento: CajaDespachadadEvent = {
      cajaId,
      cicloId: dto.cicloId,
      registroSalidaId: dto.registroSalidaId,
      operadorId: dto.operadorId,
      itemsConfirmados: registro.resultadoIA?.itemsIdentificados?.length ?? 0,
      hospitalDestino: ciclo.hospitalDestinoId,
    };

    const messageId = await this.messagingService.publish(
      EXCHANGES.BODEGA_ESTERILIZACION,
      QUEUES.CAJA_DESPACHADA.routingKey,
      evento,
      'bodega',
      'caja.despachada',
    );

    this.logger.log(
      `CajaDespachadadEvent publicado en exchange ${EXCHANGES.BODEGA_ESTERILIZACION} ` +
        `(messageId: ${messageId}, caja: ${cajaId}, hospital: ${ciclo.hospitalDestinoId})`,
    );

    return {
      cajaId,
      cicloId: dto.cicloId,
      nuevoEstado: EstadoCaja.EN_TRANSITO_HOSPITAL,
      messageId,
    };
  }
}
