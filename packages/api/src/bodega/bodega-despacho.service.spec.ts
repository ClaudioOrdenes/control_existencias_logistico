import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { NotFoundException, BadRequestException } from '@nestjs/common';
import { BodegaDespachoService } from './bodega-despacho.service';
import {
  RegistroFotografico,
  EstadoRegistroFotografico,
} from '../entities/registro-fotografico.entity';
import { FirmaDigital, TipoFirma } from '../entities/firma-digital.entity';
import { Usuario } from '../entities/usuario.entity';
import { ConfirmarDespachoDto } from './dto';
import { RolUsuario, PuntoControl } from '@control-existencias/shared';

describe('BodegaDespachoService', () => {
  let service: BodegaDespachoService;
  let registroRepo: jest.Mocked<Repository<RegistroFotografico>>;
  let firmaRepo: jest.Mocked<Repository<FirmaDigital>>;
  let usuarioRepo: jest.Mocked<Repository<Usuario>>;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        BodegaDespachoService,
        {
          provide: getRepositoryToken(RegistroFotografico),
          useValue: {
            findOne: jest.fn(),
            save: jest.fn(),
          },
        },
        {
          provide: getRepositoryToken(FirmaDigital),
          useValue: {
            create: jest.fn(),
            save: jest.fn(),
          },
        },
        {
          provide: getRepositoryToken(Usuario),
          useValue: {
            findOne: jest.fn(),
          },
        },
      ],
    }).compile();

    service = module.get<BodegaDespachoService>(BodegaDespachoService);
    registroRepo = module.get(getRepositoryToken(RegistroFotografico));
    firmaRepo = module.get(getRepositoryToken(FirmaDigital));
    usuarioRepo = module.get(getRepositoryToken(Usuario));
  });

  describe('confirmarDespacho', () => {
    const cajaId = 'caja-uuid-123';
    const operadorId = 'operador-uuid-456';
    const registroId = 'registro-uuid-789';

    const baseDto: ConfirmarDespachoDto = {
      registroFotograficoId: registroId,
      operadorId,
    };

    function createRegistro(
      overrides?: Partial<RegistroFotografico>,
    ): RegistroFotografico {
      const reg = new RegistroFotografico();
      reg.id = registroId;
      reg.cajaId = cajaId;
      reg.cicloId = 'ciclo-uuid-111';
      reg.puntoControl = PuntoControl.BODEGA_SALIDA;
      reg.operadorId = operadorId;
      reg.imagenKeys = ['img-1.jpg'];
      reg.resultadoIA = {
        confianzaGeneral: 0.92,
        cumpleUmbral: true,
        itemsIdentificados: [
          {
            itemId: 'item-1',
            tipo: 'PLACA' as any,
            confianza: 0.95,
            boundingBox: { x: 10, y: 10, width: 50, height: 50 },
            lateralidad: null,
            medida: null,
          },
          {
            itemId: 'item-2',
            tipo: 'TORNILLO' as any,
            confianza: 0.88,
            boundingBox: { x: 60, y: 10, width: 20, height: 20 },
            lateralidad: null,
            medida: '14mm',
          },
        ],
      };
      reg.intentoNumero = 1;
      reg.confirmacionManual = false;
      reg.firmaDigitalId = null;
      reg.estado = EstadoRegistroFotografico.ANALIZADO;
      reg.createdAt = new Date();
      reg.updatedAt = new Date();
      Object.assign(reg, overrides);
      return reg;
    }

    function createOperador(): Usuario {
      const user = new Usuario();
      user.id = operadorId;
      user.email = 'operador@empresa.com';
      user.nombre = 'Juan';
      user.apellido = 'Pérez';
      user.rol = RolUsuario.BODEGA;
      user.poolAsignado = 'BODEGA';
      user.activo = true;
      user.passwordHash = 'hash';
      user.refreshTokenHash = null;
      user.createdAt = new Date();
      user.updatedAt = new Date();
      return user;
    }

    it('should create a FirmaDigital with tipo SALIDA_BODEGA', async () => {
      const registro = createRegistro();
      const operador = createOperador();

      registroRepo.findOne.mockResolvedValue(registro);
      usuarioRepo.findOne.mockResolvedValue(operador);

      const firmaCreada: FirmaDigital = {
        id: 'firma-uuid-001',
        operadorId,
        contenidoFirmado: {} as any,
        hashSHA256: 'abc123',
        tipoFirma: TipoFirma.SALIDA_BODEGA,
        timestamp: new Date(),
      };
      firmaRepo.create.mockReturnValue(firmaCreada);
      firmaRepo.save.mockResolvedValue(firmaCreada);
      registroRepo.save.mockResolvedValue(registro);

      const result = await service.confirmarDespacho(cajaId, baseDto);

      expect(result.tipoFirma).toBe(TipoFirma.SALIDA_BODEGA);
      expect(firmaRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          operadorId,
          tipoFirma: TipoFirma.SALIDA_BODEGA,
        }),
      );
    });

    it('should generate a SHA-256 hash of the contenido firmado', async () => {
      const registro = createRegistro();
      const operador = createOperador();

      registroRepo.findOne.mockResolvedValue(registro);
      usuarioRepo.findOne.mockResolvedValue(operador);

      firmaRepo.create.mockImplementation((data) => data as FirmaDigital);
      firmaRepo.save.mockImplementation(async (firma) => ({
        ...firma,
        id: 'firma-uuid-002',
        timestamp: new Date(),
      }) as FirmaDigital);
      registroRepo.save.mockResolvedValue(registro);

      const result = await service.confirmarDespacho(cajaId, baseDto);

      // Hash should be a 64-character hex string (SHA-256)
      expect(result.hashSHA256).toMatch(/^[a-f0-9]{64}$/);
    });

    it('should link operator identity in the contenido firmado', async () => {
      const registro = createRegistro();
      const operador = createOperador();

      registroRepo.findOne.mockResolvedValue(registro);
      usuarioRepo.findOne.mockResolvedValue(operador);

      firmaRepo.create.mockImplementation((data) => data as FirmaDigital);
      firmaRepo.save.mockImplementation(async (firma) => ({
        ...firma,
        id: 'firma-uuid-003',
        timestamp: new Date(),
      }) as FirmaDigital);
      registroRepo.save.mockResolvedValue(registro);

      const result = await service.confirmarDespacho(cajaId, baseDto);

      expect(result.contenidoFirmado.operador).toEqual({
        id: operadorId,
        nombre: 'Juan',
        apellido: 'Pérez',
        email: 'operador@empresa.com',
        rol: RolUsuario.BODEGA,
      });
    });

    it('should include items confirmados from IA result', async () => {
      const registro = createRegistro();
      const operador = createOperador();

      registroRepo.findOne.mockResolvedValue(registro);
      usuarioRepo.findOne.mockResolvedValue(operador);

      firmaRepo.create.mockImplementation((data) => data as FirmaDigital);
      firmaRepo.save.mockImplementation(async (firma) => ({
        ...firma,
        id: 'firma-uuid-004',
        timestamp: new Date(),
      }) as FirmaDigital);
      registroRepo.save.mockResolvedValue(registro);

      const result = await service.confirmarDespacho(cajaId, baseDto);

      expect(result.contenidoFirmado.itemsConfirmados).toEqual([
        'item-1',
        'item-2',
      ]);
    });

    it('should include ajustes manuales in contenido firmado when provided', async () => {
      const registro = createRegistro();
      const operador = createOperador();
      const dtoConAjustes: ConfirmarDespachoDto = {
        ...baseDto,
        ajustesManuales: [
          { itemId: 'item-3', accion: 'agregar', detalle: 'Item no detectado por IA' },
        ],
      };

      registroRepo.findOne.mockResolvedValue(registro);
      usuarioRepo.findOne.mockResolvedValue(operador);

      firmaRepo.create.mockImplementation((data) => data as FirmaDigital);
      firmaRepo.save.mockImplementation(async (firma) => ({
        ...firma,
        id: 'firma-uuid-005',
        timestamp: new Date(),
      }) as FirmaDigital);
      registroRepo.save.mockResolvedValue(registro);

      const result = await service.confirmarDespacho(cajaId, dtoConAjustes);

      expect(result.contenidoFirmado.ajustesManuales).toEqual([
        { itemId: 'item-3', accion: 'agregar', detalle: 'Item no detectado por IA' },
      ]);
    });

    it('should update registro.firmaDigitalId and estado to FIRMADO', async () => {
      const registro = createRegistro();
      const operador = createOperador();

      registroRepo.findOne.mockResolvedValue(registro);
      usuarioRepo.findOne.mockResolvedValue(operador);

      const firmaGuardada: FirmaDigital = {
        id: 'firma-uuid-006',
        operadorId,
        contenidoFirmado: {} as any,
        hashSHA256: 'hash123',
        tipoFirma: TipoFirma.SALIDA_BODEGA,
        timestamp: new Date(),
      };
      firmaRepo.create.mockReturnValue(firmaGuardada);
      firmaRepo.save.mockResolvedValue(firmaGuardada);
      registroRepo.save.mockResolvedValue(registro);

      await service.confirmarDespacho(cajaId, baseDto);

      expect(registroRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          firmaDigitalId: 'firma-uuid-006',
          estado: EstadoRegistroFotografico.FIRMADO,
        }),
      );
    });

    it('should include timestamp in contenido firmado', async () => {
      const registro = createRegistro();
      const operador = createOperador();

      registroRepo.findOne.mockResolvedValue(registro);
      usuarioRepo.findOne.mockResolvedValue(operador);

      firmaRepo.create.mockImplementation((data) => data as FirmaDigital);
      firmaRepo.save.mockImplementation(async (firma) => ({
        ...firma,
        id: 'firma-uuid-007',
        timestamp: new Date(),
      }) as FirmaDigital);
      registroRepo.save.mockResolvedValue(registro);

      const result = await service.confirmarDespacho(cajaId, baseDto);

      // Timestamp should be a valid ISO string
      expect(result.contenidoFirmado.timestamp).toMatch(
        /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/,
      );
    });

    it('should throw NotFoundException when registro fotográfico does not exist', async () => {
      registroRepo.findOne.mockResolvedValue(null);

      await expect(
        service.confirmarDespacho(cajaId, baseDto),
      ).rejects.toThrow(NotFoundException);
    });

    it('should throw BadRequestException when registro does not belong to the caja', async () => {
      const registro = createRegistro({ cajaId: 'otra-caja-uuid' });
      registroRepo.findOne.mockResolvedValue(registro);

      await expect(
        service.confirmarDespacho(cajaId, baseDto),
      ).rejects.toThrow(BadRequestException);
    });

    it('should throw BadRequestException when registro is in PENDIENTE_ANALISIS state', async () => {
      const registro = createRegistro({
        estado: EstadoRegistroFotografico.PENDIENTE_ANALISIS,
      });
      registroRepo.findOne.mockResolvedValue(registro);

      await expect(
        service.confirmarDespacho(cajaId, baseDto),
      ).rejects.toThrow(BadRequestException);
    });

    it('should throw BadRequestException when registro is already FIRMADO', async () => {
      const registro = createRegistro({
        estado: EstadoRegistroFotografico.FIRMADO,
      });
      registroRepo.findOne.mockResolvedValue(registro);

      await expect(
        service.confirmarDespacho(cajaId, baseDto),
      ).rejects.toThrow(BadRequestException);
    });

    it('should throw NotFoundException when operador does not exist', async () => {
      const registro = createRegistro();
      registroRepo.findOne.mockResolvedValue(registro);
      usuarioRepo.findOne.mockResolvedValue(null);

      await expect(
        service.confirmarDespacho(cajaId, baseDto),
      ).rejects.toThrow(NotFoundException);
    });

    it('should allow confirmation when registro is in CONFIRMADO state', async () => {
      const registro = createRegistro({
        estado: EstadoRegistroFotografico.CONFIRMADO,
      });
      const operador = createOperador();

      registroRepo.findOne.mockResolvedValue(registro);
      usuarioRepo.findOne.mockResolvedValue(operador);

      const firmaGuardada: FirmaDigital = {
        id: 'firma-uuid-008',
        operadorId,
        contenidoFirmado: {} as any,
        hashSHA256: 'hash456',
        tipoFirma: TipoFirma.SALIDA_BODEGA,
        timestamp: new Date(),
      };
      firmaRepo.create.mockReturnValue(firmaGuardada);
      firmaRepo.save.mockResolvedValue(firmaGuardada);
      registroRepo.save.mockResolvedValue(registro);

      const result = await service.confirmarDespacho(cajaId, baseDto);

      expect(result.tipoFirma).toBe(TipoFirma.SALIDA_BODEGA);
    });

    it('should handle registro with no resultadoIA (empty items)', async () => {
      const registro = createRegistro({ resultadoIA: null });
      const operador = createOperador();

      registroRepo.findOne.mockResolvedValue(registro);
      usuarioRepo.findOne.mockResolvedValue(operador);

      firmaRepo.create.mockImplementation((data) => data as FirmaDigital);
      firmaRepo.save.mockImplementation(async (firma) => ({
        ...firma,
        id: 'firma-uuid-009',
        timestamp: new Date(),
      }) as FirmaDigital);
      registroRepo.save.mockResolvedValue(registro);

      const result = await service.confirmarDespacho(cajaId, baseDto);

      expect(result.contenidoFirmado.itemsConfirmados).toEqual([]);
    });
  });
});
