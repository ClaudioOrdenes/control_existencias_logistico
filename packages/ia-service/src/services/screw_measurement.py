"""
Módulo de medición de tornillos por visión calibrada.

Usa análisis de contornos y referencia de escala conocida (fondo de caddy estandarizado)
para estimar longitud y diámetro de tornillos quirúrgicos con margen de error.

Estrategia:
  1. Encontrar el eje principal del tornillo (PCA sobre contorno)
  2. Medir longitud en píxeles a lo largo de ese eje
  3. Convertir a mm usando factor de calibración (pixels_per_mm)
  4. Si no hay calibración explícita, usar dimensiones del bounding box con
     referencia al ancho estándar de slot del caddy.

Rangos de clasificación (del design doc):
  - CORTO:       6-12mm
  - MEDIO:      13-20mm
  - LARGO:      21-40mm
  - EXTRA_LARGO: 42-80mm
"""

import logging
from dataclasses import dataclass
from enum import Enum

import cv2
import numpy as np

logger = logging.getLogger(__name__)


class RangoClasificacion(str, Enum):
    """Clasificación de rango de longitud según design doc."""

    CORTO = "CORTO"          # 6-12mm
    MEDIO = "MEDIO"          # 13-20mm
    LARGO = "LARGO"          # 21-40mm
    EXTRA_LARGO = "EXTRA_LARGO"  # 42-80mm
    DESCONOCIDO = "DESCONOCIDO"  # Fuera de rango o no determinable


# Límites de rangos: (min_mm, max_mm, clasificación)
RANGOS_LONGITUD: list[tuple[float, float, RangoClasificacion]] = [
    (6.0, 12.0, RangoClasificacion.CORTO),
    (13.0, 20.0, RangoClasificacion.MEDIO),
    (21.0, 40.0, RangoClasificacion.LARGO),
    (42.0, 80.0, RangoClasificacion.EXTRA_LARGO),
]

# Constantes de calibración por defecto
# Ancho estándar de slot de caddy EVOS MINI (mm) - referencia conocida
CADDY_SLOT_WIDTH_MM = 12.0

# Factor de calibración por defecto (px/mm) estimado para resolución típica
# de cámara de smartphone a distancia estándar de captura (~30cm)
DEFAULT_PIXELS_PER_MM = 8.0

# Margen de error base para medición por visión (mm)
BASE_ERROR_MARGIN_MM = 1.5

# Margen de error adicional cuando no hay calibración explícita
UNCALIBRATED_ERROR_MARGIN_MM = 3.0

# Tamaño mínimo de contorno para análisis (en píxeles de área)
MIN_CONTOUR_AREA = 50


@dataclass
class CalibrationData:
    """Datos de calibración para conversión píxeles → milímetros."""

    pixels_per_mm: float
    reference_source: str  # Ej: "caddy_slot", "manual", "default"
    confidence: float  # 0.0 - 1.0, qué tan confiable es la calibración


@dataclass
class ScrewMeasurement:
    """Resultado de medición de un tornillo."""

    longitud_estimada_mm: float
    diametro_estimado_mm: float | None
    margen_error_mm: float
    rango_clasificacion: str
    confianza: float  # 0.0 - 1.0


class ScrewMeasurementService:
    """
    Servicio de medición de tornillos por visión calibrada.

    Usa análisis de contornos (PCA/momentos) para encontrar el eje principal
    del tornillo y medir su longitud en píxeles. Luego convierte a mm usando
    un factor de calibración derivado de una referencia de escala conocida.
    """

    def __init__(
        self,
        default_pixels_per_mm: float = DEFAULT_PIXELS_PER_MM,
        caddy_slot_width_mm: float = CADDY_SLOT_WIDTH_MM,
    ):
        """
        Inicializa el servicio de medición.

        Args:
            default_pixels_per_mm: Factor de conversión por defecto cuando
                                   no hay calibración disponible.
            caddy_slot_width_mm: Ancho conocido del slot del caddy (mm) usado
                                 como referencia de escala.
        """
        self._default_pixels_per_mm = default_pixels_per_mm
        self._caddy_slot_width_mm = caddy_slot_width_mm

    def measure(
        self,
        image_crop: np.ndarray,
        bounding_box: dict | None = None,
        calibration: dict | None = None,
    ) -> ScrewMeasurement:
        """
        Mide longitud y diámetro de un tornillo a partir de su crop de imagen.

        Proceso:
          1. Preprocesar imagen (grayscale, threshold, contorno)
          2. Encontrar eje principal via PCA/momentos
          3. Medir longitud y ancho en píxeles
          4. Convertir a mm con calibración
          5. Clasificar en rango

        Args:
            image_crop: Imagen recortada del tornillo (BGR o grayscale).
            bounding_box: Dict con x_min, y_min, x_max, y_max del bounding box
                         original (opcional, usado como fallback).
            calibration: Dict con datos de calibración. Claves esperadas:
                        - pixels_per_mm (float): factor de conversión
                        - reference_source (str): fuente de calibración
                        Si None, usa calibración por defecto o bounding box.

        Returns:
            ScrewMeasurement con estimaciones y margen de error.
        """
        # Validar entrada
        if image_crop is None or image_crop.size == 0:
            return self._fallback_from_bounding_box(bounding_box, calibration)

        # Obtener calibración
        cal_data = self._resolve_calibration(calibration, bounding_box)

        # Preprocesar imagen
        binary = self._preprocess(image_crop)

        # Medir dimensiones en píxeles usando contornos
        length_px, width_px, measurement_confidence = self._measure_contour(binary)

        # Si el análisis de contorno falla, usar bounding box como fallback
        if length_px <= 0:
            return self._fallback_from_bounding_box(bounding_box, calibration)

        # Convertir a milímetros
        longitud_mm = length_px / cal_data.pixels_per_mm
        diametro_mm = width_px / cal_data.pixels_per_mm if width_px > 0 else None

        # Calcular margen de error
        margen_error = self._calculate_error_margin(cal_data, measurement_confidence)

        # Clasificar rango
        rango = self._classify_range(longitud_mm)

        # Confianza combinada: calibración × medición de contorno
        confianza = round(cal_data.confidence * measurement_confidence, 4)

        return ScrewMeasurement(
            longitud_estimada_mm=round(longitud_mm, 1),
            diametro_estimado_mm=round(diametro_mm, 1) if diametro_mm else None,
            margen_error_mm=round(margen_error, 1),
            rango_clasificacion=rango.value,
            confianza=confianza,
        )

    def _resolve_calibration(
        self,
        calibration: dict | None,
        bounding_box: dict | None,
    ) -> CalibrationData:
        """
        Resuelve los datos de calibración según lo disponible.

        Prioridad:
          1. Calibración explícita (pasada como parámetro)
          2. Bounding box + tamaño conocido del caddy
          3. Valor por defecto
        """
        if calibration and "pixels_per_mm" in calibration:
            return CalibrationData(
                pixels_per_mm=float(calibration["pixels_per_mm"]),
                reference_source=calibration.get("reference_source", "manual"),
                confidence=min(float(calibration.get("confidence", 0.8)), 1.0),
            )

        # Intentar derivar calibración del bounding box y slot conocido
        if bounding_box:
            bb_width = abs(
                float(bounding_box.get("x_max", 0)) - float(bounding_box.get("x_min", 0))
            )
            bb_height = abs(
                float(bounding_box.get("y_max", 0)) - float(bounding_box.get("y_min", 0))
            )
            # El ancho menor del tornillo (diámetro visual) puede usarse como
            # referencia contra el ancho del slot del caddy
            minor_dim = min(bb_width, bb_height) if bb_width > 0 and bb_height > 0 else 0

            if minor_dim > 0:
                # Asumimos que el ancho visual del tornillo es ~2-4mm (diámetro)
                # Esto da una estimación aproximada del pixels_per_mm
                estimated_diameter_mm = 3.0  # promedio para tornillos EVOS MINI
                pixels_per_mm = minor_dim / estimated_diameter_mm
                return CalibrationData(
                    pixels_per_mm=max(pixels_per_mm, 1.0),
                    reference_source="bounding_box_estimate",
                    confidence=0.5,  # Baja confianza por ser estimación
                )

        # Valor por defecto
        return CalibrationData(
            pixels_per_mm=self._default_pixels_per_mm,
            reference_source="default",
            confidence=0.3,  # Muy baja confianza
        )

    def _preprocess(self, image: np.ndarray) -> np.ndarray:
        """
        Preprocesa la imagen para análisis de contornos.

        Convierte a grayscale, aplica threshold adaptativo y limpia ruido.
        """
        # Convertir a grayscale si es color
        if len(image.shape) == 3:
            gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
        else:
            gray = image.copy()

        # Aplicar blur para reducir ruido
        blurred = cv2.GaussianBlur(gray, (5, 5), 0)

        # Threshold adaptativo (funciona mejor con iluminación variable)
        binary = cv2.adaptiveThreshold(
            blurred, 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C, cv2.THRESH_BINARY, 11, 2
        )

        # Invertir si el fondo es blanco (tornillo oscuro sobre fondo claro)
        # Heurística: si más del 50% son blancos, invertir
        white_ratio = np.sum(binary == 255) / binary.size
        if white_ratio > 0.5:
            binary = cv2.bitwise_not(binary)

        # Operaciones morfológicas para limpiar
        kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3))
        binary = cv2.morphologyEx(binary, cv2.MORPH_CLOSE, kernel)
        binary = cv2.morphologyEx(binary, cv2.MORPH_OPEN, kernel)

        return binary

    def _measure_contour(self, binary: np.ndarray) -> tuple[float, float, float]:
        """
        Mide longitud y ancho del tornillo usando análisis de contornos.

        Usa PCA (Análisis de Componentes Principales) sobre los puntos del
        contorno para encontrar el eje principal y medir a lo largo de él.

        Returns:
            Tupla (length_px, width_px, confidence):
              - length_px: Longitud a lo largo del eje principal (píxeles)
              - width_px: Ancho perpendicular al eje principal (píxeles)
              - confidence: Confianza de la medición (0.0 - 1.0)
        """
        # Encontrar contornos
        contours, _ = cv2.findContours(binary, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)

        if not contours:
            return 0.0, 0.0, 0.0

        # Usar el contorno más grande (debería ser el tornillo)
        largest_contour = max(contours, key=cv2.contourArea)
        area = cv2.contourArea(largest_contour)

        if area < MIN_CONTOUR_AREA:
            return 0.0, 0.0, 0.0

        # Método 1: MinAreaRect - rectángulo rotado de área mínima
        rect = cv2.minAreaRect(largest_contour)
        (_, (rect_width, rect_height), _) = rect

        # La dimensión más larga es la longitud del tornillo
        length_px = max(rect_width, rect_height)
        width_px = min(rect_width, rect_height)

        # Calcular confianza basada en aspect ratio (tornillos son alargados)
        if width_px > 0:
            aspect_ratio = length_px / width_px
            # Un tornillo típico tiene aspect ratio > 3
            if aspect_ratio >= 5.0:
                confidence = 0.9
            elif aspect_ratio >= 3.0:
                confidence = 0.75
            elif aspect_ratio >= 2.0:
                confidence = 0.5
            else:
                confidence = 0.3  # Probablemente no es un tornillo alargado
        else:
            confidence = 0.1

        # Método 2: PCA para validación cruzada
        pca_length = self._measure_pca(largest_contour)
        if pca_length > 0:
            # Promediar ambos métodos si difieren poco
            diff_ratio = abs(length_px - pca_length) / max(length_px, pca_length)
            if diff_ratio < 0.2:
                # Métodos concuerdan → mayor confianza
                length_px = (length_px + pca_length) / 2.0
                confidence = min(confidence + 0.1, 1.0)
            else:
                # Tomar el del minAreaRect como más robusto
                confidence = max(confidence - 0.1, 0.1)

        return length_px, width_px, confidence

    def _measure_pca(self, contour: np.ndarray) -> float:
        """
        Mide la longitud del contorno usando PCA (Análisis de Componentes Principales).

        Proyecta los puntos del contorno sobre el primer componente principal
        y mide la extensión.

        Args:
            contour: Contorno OpenCV (Nx1x2 o Nx2).

        Returns:
            Longitud en píxeles o 0.0 si no es posible medir.
        """
        # Reformatear contorno a (N, 2)
        pts = contour.reshape(-1, 2).astype(np.float64)

        if len(pts) < 5:
            return 0.0

        # Calcular media y centrar
        mean = np.mean(pts, axis=0)
        pts_centered = pts - mean

        # Calcular covarianza y eigenvalores
        cov_matrix = np.cov(pts_centered.T)
        if cov_matrix.size < 4:
            return 0.0

        eigenvalues, eigenvectors = np.linalg.eigh(cov_matrix)

        # El eigenvector con mayor eigenvalue es el eje principal
        principal_axis = eigenvectors[:, np.argmax(eigenvalues)]

        # Proyectar puntos sobre eje principal
        projections = pts_centered @ principal_axis

        # La longitud es la extensión total de las proyecciones
        length = float(np.max(projections) - np.min(projections))

        return length

    def _calculate_error_margin(
        self, calibration: CalibrationData, measurement_confidence: float
    ) -> float:
        """
        Calcula el margen de error esperado de la medición.

        El error depende de:
          - Calidad de la calibración
          - Confianza de la medición de contorno
        """
        base_error = BASE_ERROR_MARGIN_MM

        # Añadir error por calibración no explícita
        if calibration.reference_source == "default":
            base_error += UNCALIBRATED_ERROR_MARGIN_MM
        elif calibration.reference_source == "bounding_box_estimate":
            base_error += UNCALIBRATED_ERROR_MARGIN_MM * 0.7

        # Ajustar por confianza de medición
        if measurement_confidence < 0.5:
            base_error *= 1.5

        return base_error

    def _classify_range(self, longitud_mm: float) -> RangoClasificacion:
        """
        Clasifica la longitud estimada en un rango según design doc.

        Rangos: CORTO (6-12mm), MEDIO (13-20mm), LARGO (21-40mm), EXTRA_LARGO (42-80mm).
        """
        for min_mm, max_mm, rango in RANGOS_LONGITUD:
            if min_mm <= longitud_mm <= max_mm:
                return rango

        # Valores en las "brechas" entre rangos (12.x, 20.x, 40.x)
        # Clasificar al rango más cercano
        if longitud_mm < 6.0:
            return RangoClasificacion.CORTO
        elif 12.0 < longitud_mm < 13.0:
            return RangoClasificacion.CORTO  # Más cercano a CORTO
        elif 20.0 < longitud_mm < 21.0:
            return RangoClasificacion.MEDIO  # Más cercano a MEDIO
        elif 40.0 < longitud_mm < 42.0:
            return RangoClasificacion.LARGO  # Más cercano a LARGO
        elif longitud_mm > 80.0:
            return RangoClasificacion.EXTRA_LARGO

        return RangoClasificacion.DESCONOCIDO

    def _fallback_from_bounding_box(
        self,
        bounding_box: dict | None,
        calibration: dict | None,
    ) -> ScrewMeasurement:
        """
        Genera medición estimada usando solo el bounding box (sin análisis de contorno).

        Fallback cuando la imagen no es procesable o el contorno no es detectable.
        """
        if not bounding_box:
            return ScrewMeasurement(
                longitud_estimada_mm=0.0,
                diametro_estimado_mm=None,
                margen_error_mm=UNCALIBRATED_ERROR_MARGIN_MM + BASE_ERROR_MARGIN_MM,
                rango_clasificacion=RangoClasificacion.DESCONOCIDO.value,
                confianza=0.0,
            )

        # Extraer dimensiones del bounding box
        bb_width = abs(
            float(bounding_box.get("x_max", 0)) - float(bounding_box.get("x_min", 0))
        )
        bb_height = abs(
            float(bounding_box.get("y_max", 0)) - float(bounding_box.get("y_min", 0))
        )

        # La dimensión mayor es la longitud del tornillo
        max_dim = max(bb_width, bb_height)
        min_dim = min(bb_width, bb_height)

        # Resolver calibración
        cal_data = self._resolve_calibration(calibration, bounding_box)

        longitud_mm = max_dim / cal_data.pixels_per_mm if cal_data.pixels_per_mm > 0 else 0.0
        diametro_mm = min_dim / cal_data.pixels_per_mm if cal_data.pixels_per_mm > 0 and min_dim > 0 else None

        margen_error = UNCALIBRATED_ERROR_MARGIN_MM + BASE_ERROR_MARGIN_MM
        rango = self._classify_range(longitud_mm)

        return ScrewMeasurement(
            longitud_estimada_mm=round(longitud_mm, 1),
            diametro_estimado_mm=round(diametro_mm, 1) if diametro_mm else None,
            margen_error_mm=round(margen_error, 1),
            rango_clasificacion=rango.value,
            confianza=round(cal_data.confidence * 0.4, 4),  # Baja confianza por ser fallback
        )


# Singleton
_screw_measurement_service: ScrewMeasurementService | None = None


def get_screw_measurement_service() -> ScrewMeasurementService:
    """Obtiene la instancia singleton del servicio de medición de tornillos."""
    global _screw_measurement_service
    if _screw_measurement_service is None:
        _screw_measurement_service = ScrewMeasurementService()
    return _screw_measurement_service
