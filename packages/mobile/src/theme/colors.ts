/**
 * Paleta de colores del sistema de trazabilidad de cajas quirúrgicas.
 * Cada pool del proceso BPMN tiene un color primario asignado para
 * facilitar la identificación visual del contexto operativo.
 */
export const colors = {
  // Colores principales
  primary: '#1A365D', // Azul oscuro - marca corporativa
  primaryLight: '#2B6CB0',
  primaryDark: '#1A202C',

  // Colores por Pool BPMN
  poolVendedor: '#805AD5', // Púrpura
  poolLogistica: '#D69E2E', // Amarillo oscuro
  poolBodega: '#2B6CB0', // Azul
  poolEsterilizacion: '#38A169', // Verde
  poolPabellon: '#E53E3E', // Rojo

  // Semánticos
  success: '#38A169',
  warning: '#D69E2E',
  error: '#E53E3E',
  info: '#3182CE',

  // Estados de confianza IA
  confianzaAlta: '#38A169', // >= 85%
  confianzaMedia: '#D69E2E', // 60-84%
  confianzaBaja: '#E53E3E', // < 60%

  // Neutros
  background: '#F7FAFC',
  surface: '#FFFFFF',
  surfaceElevated: '#EDF2F7',
  border: '#E2E8F0',
  textPrimary: '#1A202C',
  textSecondary: '#4A5568',
  textMuted: '#A0AEC0',
  textOnPrimary: '#FFFFFF',

  // Estados de item
  itemPresente: '#38A169',
  itemFaltante: '#E53E3E',
  itemConsumido: '#D69E2E',
  itemPerdido: '#9B2C2C',
} as const;

export type ColorKey = keyof typeof colors;
