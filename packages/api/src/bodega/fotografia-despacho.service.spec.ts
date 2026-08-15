import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { NotFoundException, BadRequestException } from '@nestjs/common';
import { PuntoControl } from '@control-existencias/shared';
import { RegistroFotografico, EstadoRegistroFotografico } from '../entities/registro-fotografico.entity';
import { CicloLogistico } from '../entities/ciclo-logistico.entity';
import { FotografiaDespachoService, MAX_INTENTOS_FOTO } from './fotografia-despacho.service';
import { IAService, DecisionConfianza, ResultadoAnalisisIA, ResultadoEvaluacionConfianza } from './ia.service';
import { FotografiarDespachoDto } from './dto';

describe('FotografiaDespachoService', () => {
  let service: FotografiaDespachoService;
  let registroRepo: jest.Mocked<Repository<RegistroFotografico>>;
  let cicloRepo: jest.Mocked<Repository<CicloLogistico>>;
  let iaService: jest.Mocked<IAService>;

  const mockCiclo = {
    id: 'ciclo-123',
    cajaId: 'caja-456',
  } as CicloLogistico;

  const baseDto: FotografiarDespachoDto = {
    imagenKeys: ['BODEGA_SALIDA/caja-456/ciclo-123/1700000000.jpg'],
    cicloId: 'ciclo-123',
    operadorId: 'operador-789',
  };

  const mockAnalisisAlta: ResultadoAnalisisIA = {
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
    ],
  };

  const mockAnalisisBaja: ResultadoAnalisisIA = {
    confianzaGeneral: 0.72,
    cumpleUmbral: false,
    itemsIdentificados: [
      {
        itemId: 'item-1',
        tipo: 'TORNILLO',
        confianza: 0.65,
        boundingBox: { x: 5, y: 10, width: 30, height: 30 },
        lateralidad: null,
        medida: '14mm',
      },
    ],
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        FotografiaDespachoService,
        {
          provide: getRepositoryToken(RegistroFotografico),
          useValue: {
            findOne: jest.fn(),
            create: jest.fn(),
            save: jest.fn(),
          },
        },
        {
          provide: getRepositoryToken(CicloLogistico),
          useValue: {
            findOne: jest.fn(),
            update: jest.fn(),
          },
        },
        {
          provide: IAService,
          useValue: {
            analizar: jest.fn(),
            evaluarConfianza: jest.fn(),
          },
        },
      ],
    }).compile();

    service = module.get<FotografiaDespachoService>(FotografiaDespachoService);
    registroRepo = module.get(getRepositoryToken(RegistroFotografico));
    cicloRepo = module.get(getRepositoryToken(CicloLogistico));
    iaService = module.get(IAService) as jest.Mocked<IAService>;
  });

  describe('fotografiarDespacho', () => {
    describe('primer intento con confianza alta (>= 85%)', () => {
      it('should create registro with estado ANALIZADO and decision ACEPTAR', async () => {
        cicloRepo.findOne.mockResolvedValue(mockCiclo);
        registroRepo.findOne.mockResolvedValue(null); // No previous attempts

        iaService.analizar.mockResolvedValue(mockAnalisisAlta);
        iaService.evaluarConfianza.mockResolvedValue({
          decision: DecisionConfianza.ACEPTAR,
          anguloRecomendado: null,
          confianza: 0.92,
        });

        const registroCreado = {
          id: 'registro-new-1',
          cajaId: 'caja-456',
          cicloId: 'ciclo-123',
          puntoControl: PuntoControl.BODEGA_SALIDA,
          operadorId: 'operador-789',
          imagenKeys: baseDto.imagenKeys,
          resultadoIA: {
            confianzaGeneral: 0.92,
            cumpleUmbral: true,
            itemsIdentificados: mockAnalisisAlta.itemsIdentificados,
          },
          intentoNumero: 1,
          confirmacionManual: false,
          estado: EstadoRegistroFotografico.ANALIZADO,
        } as unknown as RegistroFotografico;

        registroRepo.create.mockReturnValue(registroCreado);
        registroRepo.save.mockResolvedValue(registroCreado);
        cicloRepo.update.mockResolvedValue(undefined as any);

        const resultado = await service.fotografiarDespacho('caja-456', baseDto);

        expect(resultado.decision).toBe(DecisionConfianza.ACEPTAR);
        expect(resultado.intento).toBe(1);
        expect(resultado.confianzaGeneral).toBe(0.92);
        expect(resultado.requiereConfirmacionManual).toBe(false);
        expect(resultado.anguloRecomendado).toBeNull();
        expect(resultado.registroId).toBe('registro-new-1');
      });

      it('should update cicloLogistico.registroBodegaSalidaId on ACEPTAR', async () => {
        cicloRepo.findOne.mockResolvedValue(mockCiclo);
        registroRepo.findOne.mockResolvedValue(null);

        iaService.analizar.mockResolvedValue(mockAnalisisAlta);
        iaService.evaluarConfianza.mockResolvedValue({
          decision: DecisionConfianza.ACEPTAR,
          anguloRecomendado: null,
          confianza: 0.92,
        });

        const registroCreado = createMockRegistro('registro-abc', 1, false, EstadoRegistroFotografico.ANALIZADO);
        registroRepo.create.mockReturnValue(registroCreado);
        registroRepo.save.mockResolvedValue(registroCreado);
        cicloRepo.update.mockResolvedValue(undefined as any);

        await service.fotografiarDespacho('caja-456', baseDto);

        expect(cicloRepo.update).toHaveBeenCalledWith(
          { id: 'ciclo-123' },
          { registroBodegaSalidaId: 'registro-abc' },
        );
      });
    });

    describe('intento con confianza baja (< 85%), reintento disponible', () => {
      it('should return NUEVA_FOTO with anguloRecomendado when confidence < 85%', async () => {
        cicloRepo.findOne.mockResolvedValue(mockCiclo);
        registroRepo.findOne.mockResolvedValue(null); // First attempt

        iaService.analizar.mockResolvedValue(mockAnalisisBaja);
        iaService.evaluarConfianza.mockResolvedValue({
          decision: DecisionConfianza.NUEVA_FOTO,
          anguloRecomendado: 'lateral-izquierdo',
          confianza: 0.72,
        });

        const registroCreado = createMockRegistro('registro-low', 1, false, EstadoRegistroFotografico.PENDIENTE_ANALISIS);
        registroRepo.create.mockReturnValue(registroCreado);
        registroRepo.save.mockResolvedValue(registroCreado);

        const resultado = await service.fotografiarDespacho('caja-456', baseDto);

        expect(resultado.decision).toBe(DecisionConfianza.NUEVA_FOTO);
        expect(resultado.intento).toBe(1);
        expect(resultado.confianzaGeneral).toBe(0.72);
        expect(resultado.anguloRecomendado).toBe('lateral-izquierdo');
        expect(resultado.requiereConfirmacionManual).toBe(false);
      });

      it('should increment intento when previous attempt exists', async () => {
        cicloRepo.findOne.mockResolvedValue(mockCiclo);

        // Previous attempt exists with intentoNumero = 1
        const registroPrevio = createMockRegistro('registro-prev', 1, false, EstadoRegistroFotografico.PENDIENTE_ANALISIS);
        registroRepo.findOne.mockResolvedValue(registroPrevio);

        iaService.analizar.mockResolvedValue(mockAnalisisBaja);
        iaService.evaluarConfianza.mockResolvedValue({
          decision: DecisionConfianza.NUEVA_FOTO,
          anguloRecomendado: 'superior',
          confianza: 0.78,
        });

        const registroCreado = createMockRegistro('registro-2nd', 2, false, EstadoRegistroFotografico.PENDIENTE_ANALISIS);
        registroRepo.create.mockReturnValue(registroCreado);
        registroRepo.save.mockResolvedValue(registroCreado);

        const resultado = await service.fotografiarDespacho('caja-456', baseDto);

        expect(resultado.intento).toBe(2);
        expect(resultado.decision).toBe(DecisionConfianza.NUEVA_FOTO);
      });

      it('should not update cicloLogistico on NUEVA_FOTO', async () => {
        cicloRepo.findOne.mockResolvedValue(mockCiclo);
        registroRepo.findOne.mockResolvedValue(null);

        iaService.analizar.mockResolvedValue(mockAnalisisBaja);
        iaService.evaluarConfianza.mockResolvedValue({
          decision: DecisionConfianza.NUEVA_FOTO,
          anguloRecomendado: 'superior',
          confianza: 0.72,
        });

        const registroCreado = createMockRegistro('registro-nf', 1, false, EstadoRegistroFotografico.PENDIENTE_ANALISIS);
        registroRepo.create.mockReturnValue(registroCreado);
        registroRepo.save.mockResolvedValue(registroCreado);

        await service.fotografiarDespacho('caja-456', baseDto);

        expect(cicloRepo.update).not.toHaveBeenCalled();
      });
    });

    describe('tercer intento fallido - confirmación manual', () => {
      it('should return REVISION_MANUAL with confirmacionManual=true after 3 failed attempts', async () => {
        cicloRepo.findOne.mockResolvedValue(mockCiclo);

        // Previous attempt exists with intentoNumero = 2
        const registroPrevio = createMockRegistro('registro-2', 2, false, EstadoRegistroFotografico.PENDIENTE_ANALISIS);
        registroRepo.findOne.mockResolvedValue(registroPrevio);

        iaService.analizar.mockResolvedValue(mockAnalisisBaja);
        iaService.evaluarConfianza.mockResolvedValue({
          decision: DecisionConfianza.REVISION_MANUAL,
          anguloRecomendado: null,
          confianza: 0.72,
        });

        const registroCreado = createMockRegistro('registro-manual', 3, true, EstadoRegistroFotografico.ANALIZADO);
        registroRepo.create.mockReturnValue(registroCreado);
        registroRepo.save.mockResolvedValue(registroCreado);
        cicloRepo.update.mockResolvedValue(undefined as any);

        const resultado = await service.fotografiarDespacho('caja-456', baseDto);

        expect(resultado.decision).toBe(DecisionConfianza.REVISION_MANUAL);
        expect(resultado.intento).toBe(3);
        expect(resultado.requiereConfirmacionManual).toBe(true);
        expect(resultado.anguloRecomendado).toBeNull();
      });

      it('should update cicloLogistico on REVISION_MANUAL', async () => {
        cicloRepo.findOne.mockResolvedValue(mockCiclo);

        const registroPrevio = createMockRegistro('registro-2', 2, false, EstadoRegistroFotografico.PENDIENTE_ANALISIS);
        registroRepo.findOne.mockResolvedValue(registroPrevio);

        iaService.analizar.mockResolvedValue(mockAnalisisBaja);
        iaService.evaluarConfianza.mockResolvedValue({
          decision: DecisionConfianza.REVISION_MANUAL,
          anguloRecomendado: null,
          confianza: 0.72,
        });

        const registroCreado = createMockRegistro('registro-manual', 3, true, EstadoRegistroFotografico.ANALIZADO);
        registroRepo.create.mockReturnValue(registroCreado);
        registroRepo.save.mockResolvedValue(registroCreado);
        cicloRepo.update.mockResolvedValue(undefined as any);

        await service.fotografiarDespacho('caja-456', baseDto);

        expect(cicloRepo.update).toHaveBeenCalledWith(
          { id: 'ciclo-123' },
          { registroBodegaSalidaId: 'registro-manual' },
        );
      });
    });

    describe('validaciones', () => {
      it('should throw NotFoundException when ciclo does not exist', async () => {
        cicloRepo.findOne.mockResolvedValue(null);

        await expect(
          service.fotografiarDespacho('caja-456', baseDto),
        ).rejects.toThrow(NotFoundException);
      });

      it('should throw BadRequestException when more than 3 attempts', async () => {
        cicloRepo.findOne.mockResolvedValue(mockCiclo);

        // Previous attempt = 3 (max already reached)
        const registroPrevio = createMockRegistro('registro-3', 3, true, EstadoRegistroFotografico.ANALIZADO);
        registroRepo.findOne.mockResolvedValue(registroPrevio);

        await expect(
          service.fotografiarDespacho('caja-456', baseDto),
        ).rejects.toThrow(BadRequestException);
      });
    });

    describe('IA service interaction', () => {
      it('should call iaService.analizar with imagenKeys and cajaId', async () => {
        cicloRepo.findOne.mockResolvedValue(mockCiclo);
        registroRepo.findOne.mockResolvedValue(null);

        iaService.analizar.mockResolvedValue(mockAnalisisAlta);
        iaService.evaluarConfianza.mockResolvedValue({
          decision: DecisionConfianza.ACEPTAR,
          anguloRecomendado: null,
          confianza: 0.92,
        });

        const registroCreado = createMockRegistro('reg-ia', 1, false, EstadoRegistroFotografico.ANALIZADO);
        registroRepo.create.mockReturnValue(registroCreado);
        registroRepo.save.mockResolvedValue(registroCreado);
        cicloRepo.update.mockResolvedValue(undefined as any);

        await service.fotografiarDespacho('caja-456', baseDto);

        expect(iaService.analizar).toHaveBeenCalledWith(
          baseDto.imagenKeys,
          'caja-456',
        );
      });

      it('should call iaService.evaluarConfianza with analisis and intento number', async () => {
        cicloRepo.findOne.mockResolvedValue(mockCiclo);
        registroRepo.findOne.mockResolvedValue(null);

        iaService.analizar.mockResolvedValue(mockAnalisisAlta);
        iaService.evaluarConfianza.mockResolvedValue({
          decision: DecisionConfianza.ACEPTAR,
          anguloRecomendado: null,
          confianza: 0.92,
        });

        const registroCreado = createMockRegistro('reg-eval', 1, false, EstadoRegistroFotografico.ANALIZADO);
        registroRepo.create.mockReturnValue(registroCreado);
        registroRepo.save.mockResolvedValue(registroCreado);
        cicloRepo.update.mockResolvedValue(undefined as any);

        await service.fotografiarDespacho('caja-456', baseDto);

        expect(iaService.evaluarConfianza).toHaveBeenCalledWith(
          mockAnalisisAlta,
          1,
        );
      });
    });

    describe('registro creation', () => {
      it('should create registro with puntoControl BODEGA_SALIDA', async () => {
        cicloRepo.findOne.mockResolvedValue(mockCiclo);
        registroRepo.findOne.mockResolvedValue(null);

        iaService.analizar.mockResolvedValue(mockAnalisisAlta);
        iaService.evaluarConfianza.mockResolvedValue({
          decision: DecisionConfianza.ACEPTAR,
          anguloRecomendado: null,
          confianza: 0.92,
        });

        const registroCreado = createMockRegistro('reg-ctrl', 1, false, EstadoRegistroFotografico.ANALIZADO);
        registroRepo.create.mockReturnValue(registroCreado);
        registroRepo.save.mockResolvedValue(registroCreado);
        cicloRepo.update.mockResolvedValue(undefined as any);

        await service.fotografiarDespacho('caja-456', baseDto);

        expect(registroRepo.create).toHaveBeenCalledWith(
          expect.objectContaining({
            cajaId: 'caja-456',
            cicloId: 'ciclo-123',
            puntoControl: PuntoControl.BODEGA_SALIDA,
            operadorId: 'operador-789',
            imagenKeys: baseDto.imagenKeys,
            intentoNumero: 1,
            confirmacionManual: false,
          }),
        );
      });
    });
  });

  // --- Helper functions ---

  function createMockRegistro(
    id: string,
    intentoNumero: number,
    confirmacionManual: boolean,
    estado: EstadoRegistroFotografico,
  ): RegistroFotografico {
    const registro = new RegistroFotografico();
    registro.id = id;
    registro.cajaId = 'caja-456';
    registro.cicloId = 'ciclo-123';
    registro.puntoControl = PuntoControl.BODEGA_SALIDA;
    registro.operadorId = 'operador-789';
    registro.imagenKeys = ['BODEGA_SALIDA/caja-456/ciclo-123/1700000000.jpg'];
    registro.resultadoIA = null;
    registro.intentoNumero = intentoNumero;
    registro.confirmacionManual = confirmacionManual;
    registro.firmaDigitalId = null;
    registro.estado = estado;
    registro.createdAt = new Date();
    registro.updatedAt = new Date();
    return registro;
  }
});
