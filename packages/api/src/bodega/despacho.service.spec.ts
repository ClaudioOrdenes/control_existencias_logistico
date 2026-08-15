import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { NotFoundException, BadRequestException } from '@nestjs/common';
import { Repository } from 'typeorm';
import { EstadoCaja, EstadoCiclo } from '@control-existencias/shared';
import { DespachoService } from './despacho.service';
import { CajaQuirurgica } from '../entities/caja-quirurgica.entity';
import { CicloLogistico } from '../entities/ciclo-logistico.entity';
import {
  RegistroFotografico,
  EstadoRegistroFotografico,
} from '../entities/registro-fotografico.entity';
import { MessagingService } from '../messaging/messaging.service';
import { EXCHANGES, QUEUES } from '../messaging/messaging.constants';
import { DespacharCajaDto } from './dto';

describe('DespachoService', () => {
  let service: DespachoService;
  let cajaRepository: jest.Mocked<Repository<CajaQuirurgica>>;
  let cicloRepository: jest.Mocked<Repository<CicloLogistico>>;
  let registroRepository: jest.Mocked<Repository<RegistroFotografico>>;
  let messagingService: jest.Mocked<MessagingService>;

  beforeEach(async () => {
    const mockCajaRepo = {
      findOne: jest.fn(),
      save: jest.fn(),
    };

    const mockCicloRepo = {
      findOne: jest.fn(),
      save: jest.fn(),
    };

    const mockRegistroRepo = {
      findOne: jest.fn(),
    };

    const mockMessagingService = {
      publish: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        DespachoService,
        { provide: getRepositoryToken(CajaQuirurgica), useValue: mockCajaRepo },
        { provide: getRepositoryToken(CicloLogistico), useValue: mockCicloRepo },
        { provide: getRepositoryToken(RegistroFotografico), useValue: mockRegistroRepo },
        { provide: MessagingService, useValue: mockMessagingService },
      ],
    }).compile();

    service = module.get<DespachoService>(DespachoService);
    cajaRepository = module.get(getRepositoryToken(CajaQuirurgica));
    cicloRepository = module.get(getRepositoryToken(CicloLogistico));
    registroRepository = module.get(getRepositoryToken(RegistroFotografico));
    messagingService = module.get(MessagingService);
  });

  const cajaId = 'caja-uuid-001';
  const dto: DespacharCajaDto = {
    cicloId: 'ciclo-uuid-001',
    registroSalidaId: 'registro-uuid-001',
    operadorId: 'operador-uuid-001',
  };

  function createCaja(overrides: Partial<CajaQuirurgica> = {}): CajaQuirurgica {
    const caja = new CajaQuirurgica();
    caja.id = cajaId;
    caja.codigo = 'EVOS-001';
    caja.nombre = 'EVOS MINI Plating System';
    caja.empresaId = 'empresa-uuid-1';
    caja.estado = EstadoCaja.EN_PREPARACION;
    Object.assign(caja, overrides);
    return caja;
  }

  function createCiclo(overrides: Partial<CicloLogistico> = {}): CicloLogistico {
    const ciclo = {
      id: dto.cicloId,
      cajaId,
      estado: EstadoCiclo.ACTIVO,
      hospitalDestinoId: 'hospital-uuid-001',
      operadorDespachadorId: 'operador-uuid-001',
      fechaInicio: new Date(),
      fechaCierre: null,
      reservaId: null,
      consumoReportado: null,
      resultadoConciliacion: null,
      registroBodegaSalidaId: null,
      registroEsterilizacionRecepcionId: null,
      registroEsterilizacionSalidaId: null,
      registroPabellonRecepcionId: null,
      registroPabellonPostCirugiaId: null,
      registroEsterilizacionRetornoId: null,
      registroBodegaRetornoId: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      ...overrides,
    } as CicloLogistico;
    return ciclo;
  }

  function createRegistro(
    overrides: Partial<RegistroFotografico> = {},
  ): RegistroFotografico {
    return {
      id: dto.registroSalidaId,
      cajaId,
      cicloId: dto.cicloId,
      puntoControl: 'BODEGA_SALIDA',
      operadorId: dto.operadorId,
      imagenKeys: ['BODEGA_SALIDA/caja-001/ciclo-001/123.jpg'],
      resultadoIA: {
        confianzaGeneral: 0.92,
        cumpleUmbral: true,
        itemsIdentificados: [
          {
            itemId: 'item-1',
            tipo: 'PLACA',
            confianza: 0.95,
            boundingBox: { x: 10, y: 20, width: 100, height: 50 },
            lateralidad: 'DERECHA',
            medida: null,
          },
          {
            itemId: 'item-2',
            tipo: 'TORNILLO',
            confianza: 0.88,
            boundingBox: { x: 150, y: 30, width: 40, height: 20 },
            lateralidad: null,
            medida: '14mm',
          },
        ],
      },
      intentoNumero: 1,
      confirmacionManual: false,
      firmaDigitalId: 'firma-uuid-001',
      estado: EstadoRegistroFotografico.FIRMADO,
      createdAt: new Date(),
      updatedAt: new Date(),
      ...overrides,
    } as unknown as RegistroFotografico;
  }

  describe('despacharCaja - Happy path', () => {
    it('should dispatch caja successfully with valid data', async () => {
      const caja = createCaja();
      const ciclo = createCiclo();
      const registro = createRegistro();

      cajaRepository.findOne.mockResolvedValue(caja);
      cicloRepository.findOne.mockResolvedValue(ciclo);
      registroRepository.findOne.mockResolvedValue(registro);
      cajaRepository.save.mockResolvedValue({ ...caja, estado: EstadoCaja.EN_TRANSITO_HOSPITAL });
      cicloRepository.save.mockResolvedValue({ ...ciclo, registroBodegaSalidaId: dto.registroSalidaId });
      messagingService.publish.mockResolvedValue('msg-uuid-001');

      const result = await service.despacharCaja(cajaId, dto);

      expect(result.cajaId).toBe(cajaId);
      expect(result.cicloId).toBe(dto.cicloId);
      expect(result.nuevoEstado).toBe(EstadoCaja.EN_TRANSITO_HOSPITAL);
      expect(result.messageId).toBe('msg-uuid-001');
    });

    it('should transition caja state to EN_TRANSITO_HOSPITAL', async () => {
      const caja = createCaja();
      const ciclo = createCiclo();
      const registro = createRegistro();

      cajaRepository.findOne.mockResolvedValue(caja);
      cicloRepository.findOne.mockResolvedValue(ciclo);
      registroRepository.findOne.mockResolvedValue(registro);
      cajaRepository.save.mockResolvedValue(caja);
      cicloRepository.save.mockResolvedValue(ciclo);
      messagingService.publish.mockResolvedValue('msg-uuid-001');

      await service.despacharCaja(cajaId, dto);

      expect(cajaRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({ estado: EstadoCaja.EN_TRANSITO_HOSPITAL }),
      );
    });

    it('should update CicloLogistico with registroBodegaSalidaId', async () => {
      const caja = createCaja();
      const ciclo = createCiclo();
      const registro = createRegistro();

      cajaRepository.findOne.mockResolvedValue(caja);
      cicloRepository.findOne.mockResolvedValue(ciclo);
      registroRepository.findOne.mockResolvedValue(registro);
      cajaRepository.save.mockResolvedValue(caja);
      cicloRepository.save.mockResolvedValue(ciclo);
      messagingService.publish.mockResolvedValue('msg-uuid-001');

      await service.despacharCaja(cajaId, dto);

      expect(cicloRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({
          registroBodegaSalidaId: dto.registroSalidaId,
        }),
      );
    });

    it('should publish CajaDespachadadEvent to bodega-esterilizacion exchange', async () => {
      const caja = createCaja();
      const ciclo = createCiclo();
      const registro = createRegistro();

      cajaRepository.findOne.mockResolvedValue(caja);
      cicloRepository.findOne.mockResolvedValue(ciclo);
      registroRepository.findOne.mockResolvedValue(registro);
      cajaRepository.save.mockResolvedValue(caja);
      cicloRepository.save.mockResolvedValue(ciclo);
      messagingService.publish.mockResolvedValue('msg-uuid-001');

      await service.despacharCaja(cajaId, dto);

      expect(messagingService.publish).toHaveBeenCalledWith(
        EXCHANGES.BODEGA_ESTERILIZACION,
        QUEUES.CAJA_DESPACHADA.routingKey,
        expect.objectContaining({
          cajaId,
          cicloId: dto.cicloId,
          registroSalidaId: dto.registroSalidaId,
          operadorId: dto.operadorId,
          itemsConfirmados: 2,
          hospitalDestino: ciclo.hospitalDestinoId,
        }),
        'bodega',
        'caja.despachada',
      );
    });

    it('should set itemsConfirmados to 0 when resultadoIA is null', async () => {
      const caja = createCaja();
      const ciclo = createCiclo();
      const registro = createRegistro({ resultadoIA: null });

      cajaRepository.findOne.mockResolvedValue(caja);
      cicloRepository.findOne.mockResolvedValue(ciclo);
      registroRepository.findOne.mockResolvedValue(registro);
      cajaRepository.save.mockResolvedValue(caja);
      cicloRepository.save.mockResolvedValue(ciclo);
      messagingService.publish.mockResolvedValue('msg-uuid-001');

      await service.despacharCaja(cajaId, dto);

      expect(messagingService.publish).toHaveBeenCalledWith(
        expect.anything(),
        expect.anything(),
        expect.objectContaining({ itemsConfirmados: 0 }),
        expect.anything(),
        expect.anything(),
      );
    });
  });

  describe('despacharCaja - Validation errors', () => {
    it('should throw NotFoundException when caja does not exist', async () => {
      cajaRepository.findOne.mockResolvedValue(null);

      await expect(service.despacharCaja(cajaId, dto)).rejects.toThrow(
        NotFoundException,
      );
      await expect(service.despacharCaja(cajaId, dto)).rejects.toThrow(
        `Caja quirúrgica con ID ${cajaId} no encontrada`,
      );
    });

    it('should throw BadRequestException when caja is not in EN_PREPARACION state', async () => {
      const caja = createCaja({ estado: EstadoCaja.EN_BODEGA });
      cajaRepository.findOne.mockResolvedValue(caja);

      await expect(service.despacharCaja(cajaId, dto)).rejects.toThrow(
        BadRequestException,
      );
      await expect(service.despacharCaja(cajaId, dto)).rejects.toThrow(
        /EN_PREPARACION/,
      );
    });

    it('should throw BadRequestException when caja is in EN_TRANSITO_HOSPITAL state', async () => {
      const caja = createCaja({ estado: EstadoCaja.EN_TRANSITO_HOSPITAL });
      cajaRepository.findOne.mockResolvedValue(caja);

      await expect(service.despacharCaja(cajaId, dto)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('should throw NotFoundException when ciclo does not exist', async () => {
      const caja = createCaja();
      cajaRepository.findOne.mockResolvedValue(caja);
      cicloRepository.findOne.mockResolvedValue(null);

      await expect(service.despacharCaja(cajaId, dto)).rejects.toThrow(
        NotFoundException,
      );
      await expect(service.despacharCaja(cajaId, dto)).rejects.toThrow(
        /Ciclo logístico/,
      );
    });

    it('should throw NotFoundException when registro de salida does not exist', async () => {
      const caja = createCaja();
      const ciclo = createCiclo();

      cajaRepository.findOne.mockResolvedValue(caja);
      cicloRepository.findOne.mockResolvedValue(ciclo);
      registroRepository.findOne.mockResolvedValue(null);

      await expect(service.despacharCaja(cajaId, dto)).rejects.toThrow(
        NotFoundException,
      );
      await expect(service.despacharCaja(cajaId, dto)).rejects.toThrow(
        /Registro fotográfico/,
      );
    });

    it('should throw BadRequestException when registro is not signed (firmaDigitalId is null)', async () => {
      const caja = createCaja();
      const ciclo = createCiclo();
      const registro = createRegistro({ firmaDigitalId: null });

      cajaRepository.findOne.mockResolvedValue(caja);
      cicloRepository.findOne.mockResolvedValue(ciclo);
      registroRepository.findOne.mockResolvedValue(registro);

      await expect(service.despacharCaja(cajaId, dto)).rejects.toThrow(
        BadRequestException,
      );
      await expect(service.despacharCaja(cajaId, dto)).rejects.toThrow(
        /firmado/,
      );
    });
  });

  describe('despacharCaja - State transition integrity', () => {
    it('should not save caja if transition is invalid (EN_BODEGA → EN_TRANSITO_HOSPITAL)', async () => {
      const caja = createCaja({ estado: EstadoCaja.EN_BODEGA });
      cajaRepository.findOne.mockResolvedValue(caja);

      await expect(service.despacharCaja(cajaId, dto)).rejects.toThrow();
      expect(cajaRepository.save).not.toHaveBeenCalled();
    });

    it('should not publish message if caja save fails', async () => {
      const caja = createCaja();
      const ciclo = createCiclo();
      const registro = createRegistro();

      cajaRepository.findOne.mockResolvedValue(caja);
      cicloRepository.findOne.mockResolvedValue(ciclo);
      registroRepository.findOne.mockResolvedValue(registro);
      cajaRepository.save.mockRejectedValue(new Error('DB error'));

      await expect(service.despacharCaja(cajaId, dto)).rejects.toThrow('DB error');
      expect(messagingService.publish).not.toHaveBeenCalled();
    });

    it('should not publish message if ciclo save fails', async () => {
      const caja = createCaja();
      const ciclo = createCiclo();
      const registro = createRegistro();

      cajaRepository.findOne.mockResolvedValue(caja);
      cicloRepository.findOne.mockResolvedValue(ciclo);
      registroRepository.findOne.mockResolvedValue(registro);
      cajaRepository.save.mockResolvedValue(caja);
      cicloRepository.save.mockRejectedValue(new Error('DB error'));

      await expect(service.despacharCaja(cajaId, dto)).rejects.toThrow('DB error');
      expect(messagingService.publish).not.toHaveBeenCalled();
    });
  });
});
