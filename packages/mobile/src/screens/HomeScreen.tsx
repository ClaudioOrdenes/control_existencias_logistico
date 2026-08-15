import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList } from '../navigation/types';
import { colors } from '../theme/colors';
import { typography } from '../theme/typography';
import { spacing } from '../theme/spacing';

type HomeNavigationProp = NativeStackNavigationProp<RootStackParamList, 'Home'>;

/**
 * Pantalla principal de la app.
 * Muestra acciones rápidas organizadas por pool BPMN según el rol del operador.
 */
export function HomeScreen(): React.JSX.Element {
  const navigation = useNavigation<HomeNavigationProp>();

  return (
    <ScrollView style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>Trazabilidad Cajas Quirúrgicas</Text>
        <Text style={styles.subtitle}>Sistema de control de existencias</Text>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Acciones Rápidas</Text>

        <TouchableOpacity
          style={[styles.actionCard, { borderLeftColor: colors.poolBodega }]}
          onPress={() =>
            navigation.navigate('CapturarFoto', {
              cajaId: '',
              puntoControl: 'BODEGA_SALIDA',
            })
          }
        >
          <Text style={styles.actionTitle}>📷 Capturar Foto</Text>
          <Text style={styles.actionDescription}>
            Registro fotográfico de caja quirúrgica
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.actionCard, { borderLeftColor: colors.poolVendedor }]}
          onPress={() => {}}
        >
          <Text style={styles.actionTitle}>📋 Consultar Disponibilidad</Text>
          <Text style={styles.actionDescription}>
            Ver cajas disponibles para cirugía programada
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.actionCard, { borderLeftColor: colors.poolEsterilizacion }]}
          onPress={() => {}}
        >
          <Text style={styles.actionTitle}>✅ Verificar Recepción</Text>
          <Text style={styles.actionDescription}>
            Comparar contenido contra registro anterior
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.actionCard, { borderLeftColor: colors.poolPabellon }]}
          onPress={() => {}}
        >
          <Text style={styles.actionTitle}>🔧 Registrar Consumo</Text>
          <Text style={styles.actionDescription}>
            Registrar implantes utilizados en cirugía
          </Text>
        </TouchableOpacity>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  header: {
    padding: spacing.lg,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  title: {
    ...typography.h2,
    color: colors.textPrimary,
  },
  subtitle: {
    ...typography.bodySmall,
    color: colors.textSecondary,
    marginTop: spacing.xs,
  },
  section: {
    padding: spacing.md,
  },
  sectionTitle: {
    ...typography.label,
    color: colors.textSecondary,
    marginBottom: spacing.md,
  },
  actionCard: {
    backgroundColor: colors.surface,
    borderRadius: 8,
    padding: spacing.md,
    marginBottom: spacing.sm,
    borderLeftWidth: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 1,
  },
  actionTitle: {
    ...typography.body,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  actionDescription: {
    ...typography.caption,
    color: colors.textSecondary,
    marginTop: spacing.xs,
  },
});
