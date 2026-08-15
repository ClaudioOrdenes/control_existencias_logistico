import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { RootStackParamList } from './types';
import { colors } from '../theme/colors';

// Pantallas
import { HomeScreen } from '../screens/HomeScreen';
import { CapturarFotoScreen } from '../screens/CapturarFotoScreen';

const Stack = createNativeStackNavigator<RootStackParamList>();

/**
 * Navegador raíz de la aplicación.
 * Configura el stack principal con estilos basados en el tema corporativo.
 */
export function RootNavigator(): React.JSX.Element {
  return (
    <Stack.Navigator
      initialRouteName="Home"
      screenOptions={{
        headerStyle: {
          backgroundColor: colors.primary,
        },
        headerTintColor: colors.textOnPrimary,
        headerTitleStyle: {
          fontWeight: '600',
          fontSize: 18,
        },
        headerBackTitleVisible: false,
        contentStyle: {
          backgroundColor: colors.background,
        },
      }}
    >
      <Stack.Screen
        name="Home"
        component={HomeScreen}
        options={{ title: 'Control Existencias' }}
      />
      <Stack.Screen
        name="CapturarFoto"
        component={CapturarFotoScreen}
        options={{
          title: 'Registro Fotográfico',
          headerStyle: { backgroundColor: colors.poolBodega },
        }}
      />
    </Stack.Navigator>
  );
}
