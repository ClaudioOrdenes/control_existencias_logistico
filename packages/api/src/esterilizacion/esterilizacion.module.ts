import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CajaQuirurgica } from '../entities/caja-quirurgica.entity';
import { CicloLogistico } from '../entities/ciclo-logistico.entity';
import { RegistroFotografico } from '../entities/registro-fotografico.entity';
import { EsterilizacionConsumerService } from './esterilizacion-consumer.service';
import { VerificacionService } from './verificacion.service';
import { EsterilizacionController } from './esterilizacion.controller';

/**
 * Módulo de Esterilización (Pool 4 del proceso BPMN).
 *
 * Gestiona la recepción de cajas desde bodega, verificación fotográfica,
 * revisión manual, esterilización y entrega a pabellón.
 *
 * Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 5.6
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([CajaQuirurgica, CicloLogistico, RegistroFotografico]),
  ],
  controllers: [EsterilizacionController],
  providers: [EsterilizacionConsumerService, VerificacionService],
  exports: [EsterilizacionConsumerService, VerificacionService],
})
export class EsterilizacionModule {}
