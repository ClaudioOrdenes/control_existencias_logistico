import React, { useState, useRef, useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Camera, CameraType, requestCameraPermissionsAsync } from 'expo-camera';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { RootStackParamList } from '../navigation/types';
import { colors } from '../theme/colors';
import { typography } from '../theme/typography';
import { spacing } from '../theme/spacing';

type Props = NativeStackScreenProps<RootStackParamList, 'CapturarFoto'>;

/**
 * Pantalla de captura fotográfica para registro en puntos de control BPMN.
 * Utiliza expo-camera para capturar fotos del contenido de cajas quirúrgicas.
 * Las fotos capturadas se envían al servicio de IA para análisis.
 *
 * Soporta:
 * - Captura desde múltiples ángulos (superior para placas, lateral para tornillos)
 * - Indicador de punto de control activo
 * - Modo offline: almacena localmente si no hay conexión
 */
export function CapturarFotoScreen({ route }: Props): React.JSX.Element {
  const { puntoControl } = route.params;
  const [hasPermission, setHasPermission] = useState<boolean | null>(null);
  const [photosTaken, setPhotosTaken] = useState(0);
  const cameraRef = useRef<Camera>(null);

  useEffect(() => {
    (async () => {
      const { status } = await requestCameraPermissionsAsync();
      setHasPermission(status === 'granted');
    })();
  }, []);

  if (hasPermission === null) {
    return (
      <View style={styles.container}>
        <Text style={styles.message}>Cargando permisos de cámara...</Text>
      </View>
    );
  }

  if (!hasPermission) {
    return (
      <View style={styles.container}>
        <Text style={styles.message}>
          Se requiere acceso a la cámara para capturar registros fotográficos.
        </Text>
        <TouchableOpacity
          style={styles.button}
          onPress={async () => {
            const { status } = await requestCameraPermissionsAsync();
            setHasPermission(status === 'granted');
          }}
        >
          <Text style={styles.buttonText}>Conceder Permiso</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const handleCapture = async () => {
    if (cameraRef.current) {
      const photo = await cameraRef.current.takePictureAsync({
        quality: 0.8,
        base64: false,
      });
      if (photo) {
        setPhotosTaken((prev) => prev + 1);
        // TODO: Enviar al servicio IA o almacenar localmente si offline
      }
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.infoBar}>
        <Text style={styles.puntoControl}>
          📍 {puntoControl.replace(/_/g, ' ')}
        </Text>
        <Text style={styles.photoCount}>Fotos: {photosTaken}</Text>
      </View>

      <Camera
        ref={cameraRef}
        style={styles.camera}
        type={CameraType.back}
      >
        <View style={styles.overlay}>
          <View style={styles.guideFrame} />
          <Text style={styles.guideText}>
            Encuadre el contenido completo de la caja
          </Text>
        </View>
      </Camera>

      <View style={styles.controls}>
        <TouchableOpacity style={styles.captureButton} onPress={handleCapture}>
          <View style={styles.captureButtonInner} />
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.textPrimary,
    justifyContent: 'center',
    alignItems: 'center',
  },
  message: {
    ...typography.body,
    color: colors.textOnPrimary,
    textAlign: 'center',
    paddingHorizontal: spacing.lg,
  },
  button: {
    marginTop: spacing.md,
    backgroundColor: colors.primary,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: 8,
  },
  buttonText: {
    ...typography.button,
    color: colors.textOnPrimary,
  },
  infoBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    backgroundColor: 'rgba(0,0,0,0.7)',
    width: '100%',
  },
  puntoControl: {
    ...typography.bodySmall,
    color: colors.textOnPrimary,
    fontWeight: '600',
  },
  photoCount: {
    ...typography.caption,
    color: colors.textMuted,
  },
  camera: {
    flex: 1,
    width: '100%',
  },
  overlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  guideFrame: {
    width: '80%',
    height: '60%',
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.5)',
    borderRadius: 12,
    borderStyle: 'dashed',
  },
  guideText: {
    ...typography.bodySmall,
    color: colors.textOnPrimary,
    marginTop: spacing.md,
    textAlign: 'center',
    backgroundColor: 'rgba(0,0,0,0.5)',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: 4,
  },
  controls: {
    paddingVertical: spacing.lg,
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.7)',
    width: '100%',
  },
  captureButton: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: 'rgba(255,255,255,0.3)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  captureButtonInner: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: colors.textOnPrimary,
  },
});
