import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { EstadoCaja, EstadoItem, TipoCaja } from '@control-existencias/shared';
import { CajaQuirurgica } from '../entities/caja-quirurgica.entity';
import { ContenidoMaestroItem } from '../entities/contenido-maestro-item.entity';
import { ItemQuirurgico } from '../entities/item-quirurgico.entity';
import { Reserva, EstadoReserva } from '../entities/reserva.entity';
import { NotificacionMedico } from '../entities/notificacion-medico.entity';
import { MessagingService } from '../messaging/messaging.service';
import { EXCHANGES } from '../messaging/messaging.constants';
import { ReposicionUrgenteEvent, ReservaConfirmadaEvent } from '../messaging/messaging.interfaces';
import { DisponibilidadCajaDto, ItemFaltanteDto } from './dto';

@Injectable()
export class ReservasService {
  constructor(
    @InjectRepository(CajaQuirurgica)
    private readonly cajaRepository: Repository<CajaQuirurgica>,
    @InjectRepository(ContenidoMaestroItem)
    private readonly contenidoMaestroRepository: Repository<ContenidoMaestroItem>,
    @InjectRepository(ItemQuirurgico)
    private readonly itemRepository: Repository<ItemQuirurgico>,
    @InjectRepository(Reserva)
    private readonly reservaRepository: Repository<Reserva>,
    @InjectRepository(NotificacionMedico)
    private readonly notificacionMedicoRepository: Repository<NotificacionMedico>,
    private readonly messagingService: MessagingService,
  ) {}

  /**
   * Consulta la disponibilidad de cajas quirúrgicas.
   * Filtra por estado EN_BODEGA (disponibles) y opcionalmente por tipoCaja.
   * Para cada caja calcula la completitud: M − A (contenido maestro menos items presentes).
   *
   * @param cirugiaId - ID de cirugía programada (para contexto futuro)
   * @param tipoCaja - Filtro opcional por tipo de caja
   * @returns Array de cajas con su estado de completitud
   */
  async consultarDisponibilidad(
    cirugiaId?: string,
    tipoCaja?: TipoCaja,
  ): Promise<DisponibilidadCajaDto[]> {
    // 1. Buscar cajas disponibles (EN_BODEGA), opcionalmente filtradas por tipo
    const whereClause: Record<string, any> = { estado: EstadoCaja.EN_BODEGA };
    if (tipoCaja) {
      whereClause.tipo = tipoCaja;
    }

    const cajas = await this.cajaRepository.find({ where: whereClause });

    // 2. Para cada caja, calcular completitud
    const resultados: DisponibilidadCajaDto[] = [];

    for (const caja of cajas) {
      const disponibilidad = await this.calcularCompletitudCaja(caja);
      resultados.push(disponibilidad);
    }

    return resultados;
  }

  /**
   * Calcula la completitud de una caja específica.
   * Fórmula: items_faltantes = contenidoMaestro − itemsPresentes
   * Una caja está completa si items_faltantes es vacío.
   */
  async calcularCompletitudCaja(caja: CajaQuirurgica): Promise<DisponibilidadCajaDto> {
    // Cargar contenido maestro de la caja
    const contenidoMaestro = await this.contenidoMaestroRepository.find({
      where: { cajaId: caja.id },
    });

    // Cargar items presentes en la caja (estado EN_CAJA)
    const itemsPresentes = await this.itemRepository.find({
      where: {
        cajaQuirurgicaId: caja.id,
        estado: EstadoItem.EN_CAJA,
      },
    });

    // Calcular completitud usando lógica pura
    const itemsFaltantes = this.calcularItemsFaltantes(contenidoMaestro, itemsPresentes);

    const totalEsperado = contenidoMaestro.reduce(
      (sum, item) => sum + item.cantidadEsperada,
      0,
    );
    const totalPresente = itemsPresentes.length;

    return {
      cajaId: caja.id,
      nombre: caja.nombre,
      codigo: caja.codigo,
      completa: itemsFaltantes.length === 0,
      totalEsperado,
      totalPresente,
      itemsFaltantes,
    };
  }

  /**
   * Calcula los items faltantes comparando el contenido maestro vs items presentes.
   * Fórmula: M − A (maestro menos actual)
   *
   * Para cada item del contenido maestro, cuenta cuántos items presentes tienen
   * el mismo código de fabricante. Si la cantidad presente es menor a la esperada,
   * se registra como faltante.
   *
   * @param contenidoMaestro - Items esperados según el catálogo
   * @param itemsPresentes - Items actualmente en la caja (estado EN_CAJA)
   * @returns Lista de items faltantes con cantidades
   */
  calcularItemsFaltantes(
    contenidoMaestro: ContenidoMaestroItem[],
    itemsPresentes: ItemQuirurgico[],
  ): ItemFaltanteDto[] {
    const faltantes: ItemFaltanteDto[] = [];

    // Agrupar items presentes por código para conteo eficiente
    const presentesPorCodigo = new Map<string, number>();
    for (const item of itemsPresentes) {
      const count = presentesPorCodigo.get(item.codigo) || 0;
      presentesPorCodigo.set(item.codigo, count + 1);
    }

    // Comparar: para cada item maestro, verificar si la cantidad presente cubre la esperada
    for (const maestro of contenidoMaestro) {
      const cantidadPresente = presentesPorCodigo.get(maestro.codigoFabricante) || 0;

      if (cantidadPresente < maestro.cantidadEsperada) {
        faltantes.push({
          codigoFabricante: maestro.codigoFabricante,
          descripcion: maestro.descripcion,
          cantidadEsperada: maestro.cantidadEsperada,
          cantidadPresente,
          cantidadFaltante: maestro.cantidadEsperada - cantidadPresente,
        });
      }
    }

    return faltantes;
  }

  // ─── Respuesta Médico y Confirmación (Task 4.4) ─────────────────────

  /**
   * Registra la respuesta del médico sobre una caja incompleta.
   *
   * - Actualiza Reserva.medicoAcepta
   * - Actualiza NotificacionMedico.respuesta y fechaRespuesta
   * - Si acepta=false → publica ReposicionUrgenteEvent a Logística
   * - Si acepta=false → cambia estado a EN_REPOSICION
   *
   * Requirements: 2.2, 2.3, 2.5
   *
   * @param reservaId - ID de la reserva
   * @param acepta - true si el médico acepta, false si rechaza
   * @returns La reserva actualizada
   */
  async registrarRespuestaMedico(reservaId: string, acepta: boolean): Promise<Reserva> {
    const reserva = await this.reservaRepository.findOne({ where: { id: reservaId } });
    if (!reserva) {
      throw new NotFoundException(`Reserva con ID ${reservaId} no encontrada`);
    }

    // Update reserva
    reserva.medicoAcepta = acepta;

    if (!acepta) {
      reserva.estado = EstadoReserva.EN_REPOSICION;
    }

    await this.reservaRepository.save(reserva);

    // Update NotificacionMedico if it exists
    const notificacion = await this.notificacionMedicoRepository.findOne({
      where: { reservaId },
    });
    if (notificacion) {
      notificacion.respuesta = acepta;
      notificacion.fechaRespuesta = new Date();
      await this.notificacionMedicoRepository.save(notificacion);
    }

    // If rejected → publish reposicion urgente event to Logística
    if (!acepta) {
      await this.publicarReposicionUrgente(reserva);
    }

    return reserva;
  }

  /**
   * Confirma una reserva, transiciona la caja a RESERVADA y genera pedido a Logística.
   *
   * - Si la caja está completa → confirmación directa sin validación médica
   * - Si la caja está incompleta y médico aceptó → confirmación permitida
   * - Si la caja está incompleta y medicoAcepta es null → bloqueado (lanza error)
   * - Si la caja está incompleta y médico rechazó → bloqueado (lanza error)
   * - Transiciona CajaQuirurgica a estado RESERVADA
   * - Publica ReservaConfirmadaEvent al exchange vendedor-logistica
   *
   * Requirements: 1.4, 1.5, 2.2, 2.4, 3.1
   *
   * @param reservaId - ID de la reserva a confirmar
   * @param vendedorId - ID del vendedor que confirma (del JWT)
   * @returns La reserva confirmada
   */
  async confirmarReserva(reservaId: string, vendedorId?: string): Promise<Reserva> {
    const reserva = await this.reservaRepository.findOne({ where: { id: reservaId } });
    if (!reserva) {
      throw new NotFoundException(`Reserva con ID ${reservaId} no encontrada`);
    }

    // 1. Aplicar reglas de negocio de la entidad (valida completa/medicoAcepta)
    try {
      reserva.confirmar();
    } catch (error) {
      throw new BadRequestException((error as Error).message);
    }

    // 2. Transicionar la caja al estado RESERVADA
    const caja = await this.cajaRepository.findOne({ where: { id: reserva.cajaId } });
    if (!caja) {
      throw new NotFoundException(`Caja con ID ${reserva.cajaId} no encontrada`);
    }

    try {
      caja.transicionarEstado(EstadoCaja.RESERVADA);
    } catch (error) {
      throw new BadRequestException((error as Error).message);
    }

    // 3. Persistir cambios
    await this.cajaRepository.save(caja);
    await this.reservaRepository.save(reserva);

    // 4. Publicar evento ReservaConfirmada a Logística (genera pedido en cola)
    await this.publicarReservaConfirmada(reserva);

    return reserva;
  }

  /**
   * Publica evento de reposición urgente a Logística vía RabbitMQ.
   * Exchange: vendedor-logistica, routing key: reposicion.urgente
   *
   * Requirements: 2.3, 2.5
   */
  private async publicarReposicionUrgente(reserva: Reserva): Promise<void> {
    const event: ReposicionUrgenteEvent = {
      cajaId: reserva.cajaId,
      cirugiaId: reserva.cirugiaId,
      itemsFaltantes: [], // Items faltantes will be enriched by consumer if needed
      fechaLimite: reserva.fechaCirugia.toISOString(),
    };

    await this.messagingService.publish(
      EXCHANGES.VENDEDOR_LOGISTICA,
      'reposicion.urgente',
      event,
      'vendedor',
      'ReposicionUrgenteEvent',
      { priority: 9 },
    );
  }

  /**
   * Publica evento de reserva confirmada a Logística vía RabbitMQ.
   * Exchange: vendedor-logistica, routing key: reserva.confirmada
   * Genera un pedido en la cola de Logística con datos de cirugía, hospital y caja.
   *
   * Requirements: 1.5, 3.1
   */
  private async publicarReservaConfirmada(reserva: Reserva): Promise<void> {
    const event: ReservaConfirmadaEvent = {
      reservaId: reserva.id,
      cajaId: reserva.cajaId,
      cirugiaId: reserva.cirugiaId,
      hospitalDestino: reserva.hospitalDestinoId,
      vendedorId: reserva.vendedorId,
      fechaCirugia: reserva.fechaCirugia.toISOString(),
    };

    await this.messagingService.publish(
      EXCHANGES.VENDEDOR_LOGISTICA,
      'reserva.confirmada',
      event,
      'vendedor',
      'ReservaConfirmadaEvent',
    );
  }
}
