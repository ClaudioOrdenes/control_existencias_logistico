import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CajaQuirurgica } from '../entities/caja-quirurgica.entity';
import { ContenidoMaestroItem } from '../entities/contenido-maestro-item.entity';
import { ItemQuirurgico } from '../entities/item-quirurgico.entity';
import { CicloLogistico } from '../entities/ciclo-logistico.entity';
import { OrdenDespacho } from '../entities/orden-despacho.entity';
import { InventarioService } from './inventario.service';
import { OrdenDespachoService } from './orden-despacho.service';
import { OpcionesDisponibilidadService } from './opciones-disponibilidad.service';
import { LogisticaConsumerService } from './logistica-consumer.service';
import { LogisticaController } from './logistica.controller';

/**
 * Módulo de Logística (Pool 2 del proceso BPMN).
 *
 * Gestiona la evaluación de inventario, recepción de pedidos,
 * loop de opciones y generación de órdenes de despacho.
 *
 * Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      CajaQuirurgica,
      ContenidoMaestroItem,
      ItemQuirurgico,
      CicloLogistico,
      OrdenDespacho,
    ]),
  ],
  controllers: [LogisticaController],
  providers: [InventarioService, OrdenDespachoService, OpcionesDisponibilidadService, LogisticaConsumerService],
  exports: [InventarioService, OrdenDespachoService, OpcionesDisponibilidadService, LogisticaConsumerService],
})
export class LogisticaModule {}
