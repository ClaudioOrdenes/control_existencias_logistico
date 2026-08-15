import { Test, TestingModule } from '@nestjs/testing';
import { EsterilizacionController } from './esterilizacion.controller';
import { EsterilizacionConsumerService } from './esterilizacion-consumer.service';
import {
  RecepcionEsterilizacion,
  EstadoRecepcionEsterilizacion,
} from './entities/recepcion-esterilizacion.entity';

describe('EsterilizacionController', () => {
  let controller: EsterilizacionController;
  let consumerService: jest.Mocked<EsterilizacionConsumerService>;

  beforeEach(async () => {
    const mockConsumerService = {
      getRecepcionesPendientes: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [EsterilizacionController],
      providers: [
        { provide: EsterilizacionConsumerService, useValue: mockConsumerService },
      ],
    }).compile();

    controller = module.get<EsterilizacionController>(EsterilizacionController);
    consumerService = module.get(EsterilizacionConsumerService) as jest.Mocked<EsterilizacionConsumerService>;
  });

  describe('getRecepcionesPendientes', () => {
    it('should return recepciones pendientes from consumer service', async () => {
      const mockRecepciones: RecepcionEsterilizacion[] = [
        {
          id: 'rec-001',
          cajaId: 'caja-001',
          cicloId: 'ciclo-001',
          registroSalidaId: 'reg-001',
          operadorDespachoId: 'op-001',
          itemsConfirmados: 15,
          hospitalDestino: 'hospital-central',
          estado: EstadoRecepcionEsterilizacion.RECIBIDA,
          fechaRecepcion: new Date('2024-01-15T10:00:00Z'),
          fechaActualizacion: new Date('2024-01-15T10:00:00Z'),
        },
        {
          id: 'rec-002',
          cajaId: 'caja-002',
          cicloId: 'ciclo-002',
          registroSalidaId: 'reg-002',
          operadorDespachoId: 'op-002',
          itemsConfirmados: 20,
          hospitalDestino: 'hospital-sur',
          estado: EstadoRecepcionEsterilizacion.RECIBIDA,
          fechaRecepcion: new Date('2024-01-15T11:00:00Z'),
          fechaActualizacion: new Date('2024-01-15T11:00:00Z'),
        },
      ];

      consumerService.getRecepcionesPendientes.mockReturnValue(mockRecepciones);

      const result = await controller.getRecepcionesPendientes();

      expect(result).toEqual(mockRecepciones);
      expect(result).toHaveLength(2);
      expect(consumerService.getRecepcionesPendientes).toHaveBeenCalledTimes(1);
    });

    it('should return empty array when no pending recepciones', async () => {
      consumerService.getRecepcionesPendientes.mockReturnValue([]);

      const result = await controller.getRecepcionesPendientes();

      expect(result).toEqual([]);
      expect(result).toHaveLength(0);
    });
  });
});
