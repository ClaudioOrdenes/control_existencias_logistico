/**
 * Servicio de cámara para captura fotográfica en puntos de control.
 * Gestiona la captura, almacenamiento temporal y envío al servicio de IA.
 */

export interface PhotoCapture {
  uri: string;
  width: number;
  height: number;
  timestamp: number;
  puntoControl: string;
  cajaId: string;
}

export interface PhotoSession {
  id: string;
  cajaId: string;
  puntoControl: string;
  photos: PhotoCapture[];
  createdAt: number;
  syncedAt: number | null;
}

/**
 * Crea una nueva sesión fotográfica para un punto de control.
 */
export function createPhotoSession(cajaId: string, puntoControl: string): PhotoSession {
  return {
    id: generateSessionId(),
    cajaId,
    puntoControl,
    photos: [],
    createdAt: Date.now(),
    syncedAt: null,
  };
}

/**
 * Agrega una foto capturada a la sesión.
 */
export function addPhotoToSession(
  session: PhotoSession,
  photo: Omit<PhotoCapture, 'puntoControl' | 'cajaId'>
): PhotoSession {
  return {
    ...session,
    photos: [
      ...session.photos,
      {
        ...photo,
        puntoControl: session.puntoControl,
        cajaId: session.cajaId,
      },
    ],
  };
}

function generateSessionId(): string {
  return `session_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
}
