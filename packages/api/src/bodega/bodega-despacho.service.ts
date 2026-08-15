import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { createHash } from 'crypto';
import {
  RegistroFotografico,
  EstadoRegistroFotografico,
} from '../entities/registro-fotografico.entity';
import {
  FirmaDigital,
  TipoFirma,
  ContenidoFirmado,
} from '../entities/firma-digital.entity';
import { Usuario } from '../entities/usuario.entity';
import { ConfirmarDespachoDto } from './dto';

/**
 * Servicio de Bodega - Despacho.
 * Gestiona la confirmación del operador y generación de firma digital
 * como registro de salida de una caja quirúrgica.
 *
 * Requirements: 4.5, 4.6
 */
@Injectable()
export class BodegaDespachoService {
  constructor(
    @InjectRepository(RegistroFotografico)
    private readonly registroRepo: Repository<RegistroFotografico>,
    @InjectRepository(FirmaDigital)
    private readonly firmaRepo: Repository<FirmaDigital>,
    @InjectRepository(Usuario)
    private readonly usuarioRepo: Repository<Usuario>,
  ) {}

  /**
   * Confirma el contenido de una caja quirúrgica y registra la firma digital de salida.
   *
   * Flujo:
   * 1. Valida que el registro fotográfico existe y está en estado ANALIZADO o CONFIRMADO
   * 2. Valida que el operador existe
   * 3. Construye el contenido a firmar (items + ajustes + timestamp + identidad)
   * 4. Genera hash SHA-256 del contenido
   * 5. Crea registro de FirmaDigital
   * 6. Actualiza registro.firmaDigitalId y estado a FIRMADO
   *
   * @param cajaId - UUID de la caja quirúrgica
   * @param dto - Datos de confirmación (registroFotograficoId, operadorId, ajustesManuales)
   * @returns La firma digital generada
   */
  async confirmarDespacho(
    cajaId: string,
    dto: ConfirmarDespachoDto,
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

    // Solo se puede confirmar si el registro está ANALIZADO o tiene confirmación manual
    const estadosPermitidos: EstadoRegistroFotografico[] = [
      EstadoRegistroFotografico.ANALIZADO,
      EstadoRegistroFotografico.CONFIRMADO,
    ];

    if (!estadosPermitidos.includes(registro.estado)) {
      throw new BadRequestException(
        `El registro fotográfico debe estar en estado ANALIZADO o CONFIRMADO para firmar. Estado actual: ${registro.estado}`,
      );
    }

    // 2. Validar operador
    const operador = await this.usuarioRepo.findOne({
      where: { id: dto.operadorId },
    });

    if (!operador) {
      throw new NotFoundException(
        `Operador ${dto.operadorId} no encontrado`,
      );
    }

    // 3. Construir contenido firmado
    const itemsConfirmados = registro.resultadoIA
      ? registro.resultadoIA.itemsIdentificados.map((item) => item.itemId)
      : [];

    const now = new Date();

    const contenidoFirmado: ContenidoFirmado = {
      registroFotograficoId: dto.registroFotograficoId,
      cajaId,
      itemsConfirmados,
      ajustesManuales: dto.ajustesManuales,
      timestamp: now.toISOString(),
      operador: {
        id: operador.id,
        nombre: operador.nombre,
        apellido: operador.apellido,
        email: operador.email,
        rol: operador.rol,
      },
    };

    // 4. Generar hash SHA-256
    const hashSHA256 = createHash('sha256')
      .update(JSON.stringify(contenidoFirmado))
      .digest('hex');

    // 5. Crear firma digital
    const firma = this.firmaRepo.create({
      operadorId: dto.operadorId,
      contenidoFirmado,
      hashSHA256,
      tipoFirma: TipoFirma.SALIDA_BODEGA,
    });

    const firmaGuardada = await this.firmaRepo.save(firma);

    // 6. Actualizar registro fotográfico
    registro.firmaDigitalId = firmaGuardada.id;
    registro.estado = EstadoRegistroFotografico.FIRMADO;
    await this.registroRepo.save(registro);

    return firmaGuardada;
  }
}
