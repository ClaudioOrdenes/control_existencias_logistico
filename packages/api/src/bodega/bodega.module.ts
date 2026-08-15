import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CajaQuirurgica } from '../entities/caja-quirurgica.entity';
import { CicloLogistico } from '../entities/ciclo-logistico.entity';
import { RegistroFotografico } from '../entities/registro-fotografico.entity';
import { FirmaDigital } from '../entities/firma-digital.entity';
import { OrdenDespacho } from '../entities/orden-despacho.entity';
import { Usuario } from '../entities/usuario.entity';
import { MessagingModule } from '../messaging';
import { BodegaConsumerService } from './bodega-consumer.service';
import { BodegaDespachoService } from './bodega-despacho.service';
import { DespachoService } from './despacho.service';
import { FotografiaDespachoService } from './fotografia-despacho.service';
import { IAService } from './ia.service';
import { BodegaController } from './bodega.controller';

/**
 * Módulo de Bodega (Pool 3 del proceso BPMN).
 *
 * Gestiona el despacho y retorno de cajas quirúrgicas:
 * - Recepción de órdenes de despacho (consumer)
 * - Fotografía y análisis IA del contenido
 * - Confirmación del operador y firma de salida
 * - Despacho y notificación a esterilización
 *
 * Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 8.1-8.6
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      CajaQuirurgica,
      CicloLogistico,
      RegistroFotografico,
      FirmaDigital,
      OrdenDespacho,
      Usuario,
    ]),
    MessagingModule,
  ],
  controllers: [BodegaController],
  providers: [
    BodegaConsumerService,
    BodegaDespachoService,
    DespachoService,
    FotografiaDespachoService,
    IAService,
  ],
  exports: [
    BodegaConsumerService,
    BodegaDespachoService,
    DespachoService,
    FotografiaDespachoService,
    IAService,
  ],
})
export class BodegaModule {}
