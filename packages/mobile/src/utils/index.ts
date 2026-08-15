/**
 * Utilidades compartidas para la aplicación móvil.
 */

/**
 * Formatea un timestamp a fecha legible en español.
 */
export function formatDate(timestamp: number): string {
  return new Date(timestamp).toLocaleDateString('es-CL', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * Genera un ID único para uso local (offline).
 */
export function generateLocalId(): string {
  return `local_${Date.now()}_${Math.random().toString(36).substring(2, 11)}`;
}

/**
 * Retorna el nombre legible de un punto de control BPMN.
 */
export function getPuntoControlLabel(puntoControl: string): string {
  const labels: Record<string, string> = {
    BODEGA_SALIDA: 'Salida de Bodega',
    ESTERILIZACION_RECEPCION: 'Recepción en Esterilización',
    ESTERILIZACION_SALIDA: 'Salida de Esterilización',
    PABELLON_RECEPCION: 'Recepción en Pabellón',
    PABELLON_POST_CIRUGIA: 'Post-Cirugía en Pabellón',
    ESTERILIZACION_RETORNO: 'Retorno por Esterilización',
    BODEGA_RETORNO: 'Retorno a Bodega',
  };
  return labels[puntoControl] || puntoControl;
}
