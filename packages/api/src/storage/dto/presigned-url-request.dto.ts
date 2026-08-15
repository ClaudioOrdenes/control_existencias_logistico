import { PuntoControl } from '../storage.constants';

export class PresignedUrlRequestDto {
  /** Punto de control BPMN donde se captura la imagen */
  puntoControl!: PuntoControl;

  /** ID de la caja quirúrgica */
  cajaId!: string;

  /** ID del ciclo logístico actual */
  cicloId!: string;

  /** Tipo MIME del archivo (default: image/jpeg) */
  contentType?: string;
}
