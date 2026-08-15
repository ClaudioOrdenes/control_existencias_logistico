import { Test, TestingModule } from '@nestjs/testing';
import { EstadoCaja } from '@control-existencias/shared';
import { BodegaController } from './bodega.controller';
import { BodegaConsumerService } from './bodega-consumer.service';
import { BodegaDespachoService } from './bodega-despacho.service';
import { DespachoService, ResultadoDespacho } from './despacho.service';
import { FotografiaDespachoService } from './fotografia-despacho.service';
import { EstadoOrdenRecibida, OrdenRecibida } from './entities/orden-recibida.entity';
import { DespacharCajaDto } from './dto';

describe('BodegaController', () => {
  let controller: BodegaController;
  let bodegaConsumerService: jest.Mocked<BodegaConsumerService>;
  let despachoService: jest.Mocked<DespachoService>;

  beforeEach(async () => {
    const mockBodegaConsumerService = {
      getOrdenesPendientes: jest.fn(),
    };

    const mockDespachoService = {
      despacharCaja: jest.fn(),
    };

    const mockBodegaDespachoService = {
      confirmarDespacho: jest.fn(),
    };

    const mockFotografiaDespachoService = {
      fotografiarDespacho: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [BodegaController],
      providers: [
        { provide: BodegaConsumerService, useValue: mockBodegaConsumerService },
        { provide: BodegaDespachoService, useValue: mockBodegaDespachoService },
        { provide: DespachoService, useValue: mockDespachoService },
        { provide: FotografiaDespachoService, useValue: mockFotografiaDespachoService },
      ],
    }).compile();

    controller = module.get<BodegaController>(BodegaController);
    bodegaConsumerService = module.get(BodegaConsumerService) as jest.Mocked<BodegaConsumerService>;
    despachoService = module.get(DespachoService) as jest.Mocked<DespachoService>;
  });

  describe('GET /bodega/ordenes-pendientes', () => {
    it('should return pending ordenes', async () => {
      const mockOrdenes: OrdenRecibida[] = [
        {
          id: 'or-001',
          ordenId: 'orden-001',
          cajaId: 'caja-001',
          bodegaOrigen: 'bodega-central',
          hospitalDestino: 'hospital-001',
          prioridad: 'normal',
          estado: EstadoOrdenRecibida.EN_PREPARACION,
          cicloLogisticoId: 'ciclo-001',
          fechaRecepcion: new Date('2024-01-15T10:00:00.000Z'),
          fechaActualizacion: new Date('2024-01-15T10:00:00.000Z'),
        },
      ];

      bodegaConsumerService.getOrdenesPendientes.mockReturnValue(mockOrdenes);

      const result = await controller.getOrdenesPendientes();

      expect(result).toEqual(mockOrdenes);
      expect(bodegaConsumerService.getOrdenesPendientes).toHaveBeenCalled();
    });

    it('should return empty array when no pending ordenes', async () => {
      bodegaConsumerService.getOrdenesPendientes.mockReturnValue([]);

      const result = await controller.getOrdenesPendientes();

      expect(result).toEqual([]);
    });

    it('should return multiple pending ordenes', async () => {
      const mockOrdenes: OrdenRecibida[] = [
        {
          id: 'or-001',
          ordenId: 'orden-001',
          cajaId: 'caja-001',
          bodegaOrigen: 'bodega-central',
          hospitalDestino: 'hospital-001',
          prioridad: 'normal',
          estado: EstadoOrdenRecibida.EN_PREPARACION,
          cicloLogisticoId: 'ciclo-001',
          fechaRecepcion: new Date(),
          fechaActualizacion: new Date(),
        },
        {
          id: 'or-002',
          ordenId: 'orden-002',
          cajaId: 'caja-002',
          bodegaOrigen: 'bodega-central',
          hospitalDestino: 'hospital-002',
          prioridad: 'urgente',
          estado: EstadoOrdenRecibida.EN_PREPARACION,
          cicloLogisticoId: 'ciclo-002',
          fechaRecepcion: new Date(),
          fechaActualizacion: new Date(),
        },
      ];

      bodegaConsumerService.getOrdenesPendientes.mockReturnValue(mockOrdenes);

      const result = await controller.getOrdenesPendientes();

      expect(result).toHaveLength(2);
      expect(result[0].prioridad).toBe('normal');
      expect(result[1].prioridad).toBe('urgente');
    });
  });

  describe('POST /bodega/despacho/:cajaId/despachar', () => {
    const cajaId = 'caja-uuid-001';
    const dto: DespacharCajaDto = {
      cicloId: 'ciclo-uuid-001',
      registroSalidaId: 'registro-uuid-001',
      operadorId: 'operador-uuid-001',
    };

    it('should call despachoService.despacharCaja with correct params', async () => {
      const expectedResult: ResultadoDespacho = {
        cajaId,
        cicloId: dto.cicloId,
        nuevoEstado: EstadoCaja.EN_TRANSITO_HOSPITAL,
        messageId: 'msg-uuid-001',
      };

      despachoService.despacharCaja.mockResolvedValue(expectedResult);

      const result = await controller.despacharCaja(cajaId, dto);

      expect(despachoService.despacharCaja).toHaveBeenCalledWith(cajaId, dto);
      expect(result).toEqual(expectedResult);
    });

    it('should return EN_TRANSITO_HOSPITAL as new state', async () => {
      const expectedResult: ResultadoDespacho = {
        cajaId,
        cicloId: dto.cicloId,
        nuevoEstado: EstadoCaja.EN_TRANSITO_HOSPITAL,
        messageId: 'msg-uuid-002',
      };

      despachoService.despacharCaja.mockResolvedValue(expectedResult);

      const result = await controller.despacharCaja(cajaId, dto);

      expect(result.nuevoEstado).toBe(EstadoCaja.EN_TRANSITO_HOSPITAL);
    });

    it('should propagate exceptions from service', async () => {
      despachoService.despacharCaja.mockRejectedValue(
        new Error('Despacho failed'),
      );

      await expect(controller.despacharCaja(cajaId, dto)).rejects.toThrow(
        'Despacho failed',
      );
    });
  });
});
