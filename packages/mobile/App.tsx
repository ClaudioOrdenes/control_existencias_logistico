import React from 'react';
import { StatusBar } from 'expo-status-bar';
import { NavigationContainer } from '@react-navigation/native';
import { RootNavigator } from './src/navigation/RootNavigator';
import { colors } from './src/theme/colors';

/**
 * Aplicación móvil de Control de Existencias Logístico.
 *
 * Sistema de trazabilidad de cajas quirúrgicas que cubre el ciclo de vida
 * completo desde reserva hasta conciliación final. Utilizado por operadores
 * en los 5 pools del proceso BPMN:
 * - Vendedor/Asistente de Pabellón
 * - Logística
 * - Bodega
 * - Central de Esterilización
 * - Pabellón quirúrgico
 *
 * Capacidades principales:
 * - Captura fotográfica para registros en puntos de control
 * - Firma digital en cada transferencia entre pools
 * - Registro de consumo de implantes
 * - Modo offline con sincronización automática
 */
export default function App(): React.JSX.Element {
  return (
    <NavigationContainer
      theme={{
        dark: false,
        colors: {
          primary: colors.primary,
          background: colors.background,
          card: colors.surface,
          text: colors.textPrimary,
          border: colors.border,
          notification: colors.error,
        },
      }}
    >
      <StatusBar style="light" backgroundColor={colors.primary} />
      <RootNavigator />
    </NavigationContainer>
  );
}
