import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CajaQuirurgica } from '../entities/caja-quirurgica.entity';
import { CicloLogistico } from '../entities/ciclo-logistico.entity';
import { PabellonConsumerService } from './pabellon-consumer.service';
import { PabellonController } from './pabellon.controller';

/**
 * Módulo de Pabellón (Pool 5 del proceso BPMN).
 *
 * Gestiona la recepción de cajas esterilizadas desde la Central de Esterilización,
 * verificación fotográfica, registro de consumo durante cirugía,
 * y devolución post-cirugía.
 *
 * Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 6.6
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([CajaQuirurgica, CicloLogistico]),
  ],
  controllers: [PabellonController],
  providers: [PabellonConsumerService],
  exports: [PabellonConsumerService],
})
export class PabellonModule {}
