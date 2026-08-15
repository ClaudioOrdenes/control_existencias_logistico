import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AlertaIncompletitudService } from './alerta-incompletitud.service';
import { NotificacionMedicoService } from './notificacion-medico.service';
import { PrediccionServiceStub, PREDICCION_SERVICE_TOKEN } from './prediccion.service';
import { ReservasController } from './reservas.controller';
import { ReservasService } from './reservas.service';
import { CajaQuirurgica } from '../entities/caja-quirurgica.entity';
import { ContenidoMaestroItem } from '../entities/contenido-maestro-item.entity';
import { ItemQuirurgico } from '../entities/item-quirurgico.entity';
import { NotificacionMedico } from '../entities/notificacion-medico.entity';
import { Reserva } from '../entities/reserva.entity';

/**
 * Módulo de Reservas y Disponibilidad (Pool Vendedor).
 *
 * Gestiona la consulta de disponibilidad de cajas quirúrgicas,
 * alertas de incompletitud con predicción IA, notificación al médico
 * y confirmación de reservas.
 *
 * Requirements: 1.1, 1.2, 1.3, 2.1, 10.3, 10.4
 */
@Module({
  imports: [
    ConfigModule,
    TypeOrmModule.forFeature([
      CajaQuirurgica,
      ContenidoMaestroItem,
      ItemQuirurgico,
      NotificacionMedico,
      Reserva,
    ]),
  ],
  controllers: [ReservasController],
  providers: [
    ReservasService,
    AlertaIncompletitudService,
    NotificacionMedicoService,
    {
      provide: PREDICCION_SERVICE_TOKEN,
      useClass: PrediccionServiceStub,
    },
  ],
  exports: [
    ReservasService,
    AlertaIncompletitudService,
    NotificacionMedicoService,
    PREDICCION_SERVICE_TOKEN,
  ],
})
export class ReservasModule {}
