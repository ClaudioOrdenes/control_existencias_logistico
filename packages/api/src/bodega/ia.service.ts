import { Injectable, Logger, HttpException, HttpStatus } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

/**
 * Decisiones posibles del evaluador de confianza.
 * - ACEPTAR: Confianza >= 85%, el análisis es confiable
 * - NUEVA_FOTO: Confianza < 85% y quedan intentos, solicitar nueva captura
 * - REVISION_MANUAL: 3 intentos agotados sin alcanzar umbral
 */
export enum DecisionConfianza {
  ACEPTAR = 'ACEPTAR',
  NUEVA_FOTO = 'NUEVA_FOTO',
  REVISION_MANUAL = 'REVISION_MANUAL',
}

/**
 * Resultado del análisis de IA sobre las imágenes.
 */
export interface ResultadoAnalisisIA {
  /** Confianza general del análisis (0.0 - 1.0) */
  confianzaGeneral: number;
  /** Si la confianza cumple el umbral mínimo (85%) */
  cumpleUmbral: boolean;
  /** Items identificados con detalle */
  itemsIdentificados: ItemIdentificadoIA[];
}

/**
 * Item identificado por el servicio IA.
 */
export interface ItemIdentificadoIA {
  itemId: string;
  tipo: string;
  confianza: number;
  boundingBox: { x: number; y: number; width: number; height: number };
  lateralidad: string | null;
  medida: string | null;
}

/**
 * Resultado de la evaluación de confianza.
 */
export interface ResultadoEvaluacionConfianza {
  /** Decisión tomada por el evaluador */
  decision: DecisionConfianza;
  /** Ángulo recomendado para la siguiente foto (si aplica) */
  anguloRecomendado: string | null;
  /** Confianza evaluada */
  confianza: number;
}

/**
 * Servicio cliente para comunicarse con el microservicio de IA.
 *
 * Realiza llamadas HTTP a los endpoints:
 * - POST /ia/analizar — Envía imágenes para análisis
 * - POST /ia/evaluar-confianza — Evalúa confianza con lógica de reintentos
 *
 * Requirements: 4.2, 4.3, 4.4
 */
@Injectable()
export class IAService {
  private readonly logger = new Logger(IAService.name);
  private readonly iaBaseUrl: string;

  constructor(private readonly configService: ConfigService) {
    this.iaBaseUrl = this.configService.get<string>(
      'IA_SERVICE_URL',
      'http://localhost:8000',
    );
  }

  /**
   * Envía imágenes al servicio IA para análisis.
   * Llama a POST /ia/analizar con las claves de imagen y contexto de caja.
   *
   * @param imagenKeys - Claves S3 de las imágenes a analizar
   * @param cajaId - ID de la caja para contexto del modelo
   * @returns Resultado del análisis con items identificados y confianza
   */
  async analizar(
    imagenKeys: string[],
    cajaId: string,
  ): Promise<ResultadoAnalisisIA> {
    const url = `${this.iaBaseUrl}/ia/analizar`;

    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imagenKeys, cajaId }),
      });

      if (!response.ok) {
        throw new HttpException(
          `IA service error: ${response.statusText}`,
          HttpStatus.BAD_GATEWAY,
        );
      }

      const data = await response.json();
      return data as ResultadoAnalisisIA;
    } catch (error) {
      if (error instanceof HttpException) throw error;
      this.logger.error(`Error calling IA analizar: ${(error as Error).message}`);
      throw new HttpException(
        'No se pudo conectar con el servicio de IA',
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }
  }

  /**
   * Evalúa la confianza del análisis y decide la siguiente acción.
   * Llama a POST /ia/evaluar-confianza con el resultado y número de intento.
   *
   * Lógica de decisión:
   * - Si confianza >= 85%: ACEPTAR
   * - Si confianza < 85% e intento < 3: NUEVA_FOTO (con ángulo recomendado)
   * - Si confianza < 85% e intento >= 3: REVISION_MANUAL
   *
   * @param analisis - Resultado del análisis previo
   * @param intento - Número de intento actual (1-3)
   * @returns Decisión de confianza con ángulo recomendado si aplica
   */
  async evaluarConfianza(
    analisis: ResultadoAnalisisIA,
    intento: number,
  ): Promise<ResultadoEvaluacionConfianza> {
    const url = `${this.iaBaseUrl}/ia/evaluar-confianza`;

    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          confianzaGeneral: analisis.confianzaGeneral,
          cumpleUmbral: analisis.cumpleUmbral,
          itemsIdentificados: analisis.itemsIdentificados,
          intento,
        }),
      });

      if (!response.ok) {
        throw new HttpException(
          `IA service error: ${response.statusText}`,
          HttpStatus.BAD_GATEWAY,
        );
      }

      const data = await response.json();
      return data as ResultadoEvaluacionConfianza;
    } catch (error) {
      if (error instanceof HttpException) throw error;
      this.logger.error(
        `Error calling IA evaluar-confianza: ${(error as Error).message}`,
      );
      throw new HttpException(
        'No se pudo conectar con el servicio de IA',
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }
  }
}
