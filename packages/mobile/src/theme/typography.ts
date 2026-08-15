import { TextStyle } from 'react-native';

/**
 * Sistema tipográfico de la aplicación móvil.
 * Prioriza legibilidad en condiciones de campo (quirófanos, bodegas).
 */
export const typography = {
  // Encabezados
  h1: {
    fontSize: 28,
    fontWeight: '700',
    lineHeight: 34,
    letterSpacing: -0.5,
  } as TextStyle,

  h2: {
    fontSize: 22,
    fontWeight: '600',
    lineHeight: 28,
    letterSpacing: -0.3,
  } as TextStyle,

  h3: {
    fontSize: 18,
    fontWeight: '600',
    lineHeight: 24,
  } as TextStyle,

  // Cuerpo de texto
  body: {
    fontSize: 16,
    fontWeight: '400',
    lineHeight: 22,
  } as TextStyle,

  bodySmall: {
    fontSize: 14,
    fontWeight: '400',
    lineHeight: 20,
  } as TextStyle,

  // Etiquetas y captions
  label: {
    fontSize: 14,
    fontWeight: '600',
    lineHeight: 18,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  } as TextStyle,

  caption: {
    fontSize: 12,
    fontWeight: '400',
    lineHeight: 16,
  } as TextStyle,

  // Botones
  button: {
    fontSize: 16,
    fontWeight: '600',
    lineHeight: 20,
  } as TextStyle,

  buttonSmall: {
    fontSize: 14,
    fontWeight: '600',
    lineHeight: 18,
  } as TextStyle,
} as const;

export type TypographyKey = keyof typeof typography;
