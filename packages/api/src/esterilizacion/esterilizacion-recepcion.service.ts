import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { createHash } from 'crypto';
import { PuntoControl } from '@control-existencias/shared';
import {
  RegistroFotografico,
  EstadoRegistroFotografico,
} from '../entities/registro-fotografico.entity';
import {
  FirmaDigital,
  TipoFirma,
  ContenidoFirmado,
} from '../entities/firma-digital.entity';
import { CicloLogistico } from '../entities/ciclo-logistico.entity';
import { Discrepancia, EstadoDiscrepancia } from '../entities/discrepancia.entity';
import { Usuario } from '../entities/usuario.entity';
import { FirmarRecepcionDto } from './dto';

/**
 * Servicio de Esterilización - Firma de Recepción Conforme.
 *
 * Gestiona la firma digital de recepción de una caja en la Central de Esterilización
 * cuando no hay discrepancias pendientes respecto al registro de salida de bodega.
 *
 * Sigue el mismo patrón de firma que BodegaDespachoService:
 * hash del contenido + identidad del operador.
 *
 * Requirements: 5.2
 */
@Injectable()
export class EsterilizacionRecepcionService {
  constructor(
    @InjectRepository(RegistroFotografico)
    private readonly registroRepo: Repository<RegistroFotografico>,
    @InjectRepository(FirmaDigital)
    private readonly firmaRepo: Repository<FirmaDigital>,
    @InjectRepository(CicloLogistico)
    private readonly cicloRepo: Repository<CicloLogistico>,
    @InjectRepository(Discrepancia)
    private readonly discrepanciaRepo: Repository<Discrepancia>,
    @InjectRepository(Usuario)
    private readonly usuarioRepo: Repository<Usuario>,
  ) {}

  /**
   * Firma la recepción conforme de una caja en esterilización.
   *
   * Flujo:
   * 1. Valida que el registro fotográfico existe, está ANALIZADO y pertenece a la caja
   * 2. Valida que no hay discrepancias pendientes (DETECTADA o EN_REVISION) para este ciclo
   * 3. Valida que el operador existe
   * 4. Construye el contenido a firmar (items + timestamp + identidad)
   * 5. Genera hash SHA-256 del contenido
   * 6. Crea registro de FirmaDigital con tipo RECEPCION_ESTERILIZACION
   * 7. Actualiza registro.firmaDigitalId y estado a FIRMADO
   * 8. Registra punto de control ESTERILIZACION_RECEPCION en CicloLogistico
   *
   * @param cajaId - UUID de la caja quirúrgica
   * @param dto - Datos de firma (registroFotograficoId, operadorId, cicloId)
   * @returns La firma digital generada
   */
  async firmarRecepcion(
    cajaId: string,
    dto: FirmarRecepcionDto,
  ): Promise<FirmaDigital> {
    // 1. Validar registro fotográfico
    const registro = await this.registroRepo.findOne({
      where: { id: dto.registroFotograficoId },
    });

    if (!registro) {
      throw new NotFoundException(
        `Registro fotográfico ${dto.registroFotograficoId} no encontrado`,
      );
    }

    if (registro.cajaId !== cajaId) {
      throw new BadRequestException(
        `El registro fotográfico no pertenece a la caja ${cajaId}`,
      );
    }

    // Solo se puede firmar si el registro está ANALIZADO (sin discrepancias)
    if (registro.estado !== EstadoRegistroFotografico.ANALIZADO) {
      throw new BadRequestException(
        `El registro fotográfico debe estar en estado ANALIZADO para firmar recepción. Estado actual: ${registro.estado}`,
      );
    }

    // 2. Validar que no hay discrepancias pendientes para este ciclo en este punto
    const discrepanciasPendientes = await this.discrepanciaRepo.find({
      where: {
        cicloId: dto.cicloId,
        cajaId,
        puntoDeteccion: PuntoControl.ESTERILIZACION_RECEPCION,
      },
    });

    const hayDiscrepanciasSinResolver = discrepanciasPendientes.some(
      (d) =>
        d.estado === EstadoDiscrepancia.DETECTADA ||
        d.estado === EstadoDiscrepancia.EN_REVISION,
    );

    if (hayDiscrepanciasSinResolver) {
      throw new BadRequestException(
        'No se puede firmar recepción conforme: existen discrepancias pendientes de resolución',
      );
    }

    // 3. Validar operador
    const operador = await this.usuarioRepo.findOne({
      where: { id: dto.operadorId },
    });

    if (!operador) {
      throw new NotFoundException(
        `Operador ${dto.operadorId} no encontrado`,
      );
    }

    // 4. Construir contenido firmado
    const itemsConfirmados = registro.resultadoIA
      ? registro.resultadoIA.itemsIdentificados.map((item) => item.itemId)
      : [];

    const now = new Date();

    const contenidoFirmado: ContenidoFirmado = {
      registroFotograficoId: dto.registroFotograficoId,
      cajaId,
      itemsConfirmados,
      timestamp: now.toISOString(),
      operador: {
        id: operador.id,
        nombre: operador.nombre,
        apellido: operador.apellido,
        email: operador.email,
        rol: operador.rol,
      },
    };

    // 5. Generar hash SHA-256
    const hashSHA256 = createHash('sha256')
      .update(JSON.stringify(contenidoFirmado))
      .digest('hex');

    // 6. Crear firma digital
    const firma = this.firmaRepo.create({
      operadorId: dto.operadorId,
      contenidoFirmado,
      hashSHA256,
      tipoFirma: TipoFirma.RECEPCION_ESTERILIZACION,
    });

    const firmaGuardada = await this.firmaRepo.save(firma);

    // 7. Actualizar registro fotográfico
    registro.firmaDigitalId = firmaGuardada.id;
    registro.estado = EstadoRegistroFotografico.FIRMADO;
    await this.registroRepo.save(registro);

    // 8. Registrar punto de control ESTERILIZACION_RECEPCION en CicloLogistico
    const ciclo = await this.cicloRepo.findOne({
      where: { id: dto.cicloId },
    });

    if (ciclo) {
      ciclo.registroEsterilizacionRecepcionId = dto.registroFotograficoId;
      await this.cicloRepo.save(ciclo);
    }

    return firmaGuardada;
  }
}
