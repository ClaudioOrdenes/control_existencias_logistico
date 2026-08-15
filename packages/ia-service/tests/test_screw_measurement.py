"""
Tests para el servicio de medición de tornillos por visión calibrada.

Valida la medición de longitud/diámetro, clasificación por rango,
calibración y manejo de edge cases.
"""

import numpy as np
import pytest
import cv2

from src.services.screw_measurement import (
    BASE_ERROR_MARGIN_MM,
    CADDY_SLOT_WIDTH_MM,
    DEFAULT_PIXELS_PER_MM,
    MIN_CONTOUR_AREA,
    RANGOS_LONGITUD,
    UNCALIBRATED_ERROR_MARGIN_MM,
    CalibrationData,
    RangoClasificacion,
    ScrewMeasurement,
    ScrewMeasurementService,
    get_screw_measurement_service,
)


# --- Helpers para crear imágenes sintéticas de tornillos ---


def _create_screw_image(
    length_px: int,
    width_px: int,
    img_size: tuple[int, int] | None = None,
    angle: float = 0.0,
) -> np.ndarray:
    """
    Crea una imagen sintética de un tornillo (rectángulo alargado con cabeza).

    Args:
        length_px: Longitud del tornillo en píxeles.
        width_px: Ancho/diámetro del tornillo en píxeles.
        img_size: Tamaño de la imagen (h, w). Si None, se calcula automáticamente.
        angle: Ángulo de rotación en grados.

    Returns:
        Imagen BGR con tornillo blanco sobre fondo negro.
    """
    # Calcular tamaño de imagen necesario
    if img_size is None:
        margin = max(length_px, width_px) // 2 + 20
        img_h = length_px + margin * 2
        img_w = width_px + margin * 2
    else:
        img_h, img_w = img_size

    img = np.zeros((img_h, img_w, 3), dtype=np.uint8)

    # Centro de la imagen
    cx, cy = img_w // 2, img_h // 2

    # Dibujar tornillo como rectángulo rotado
    rect_points = np.array([
        [-length_px // 2, -width_px // 2],
        [length_px // 2, -width_px // 2],
        [length_px // 2, width_px // 2],
        [-length_px // 2, width_px // 2],
    ], dtype=np.float32)

    # Rotar si necesario
    if angle != 0:
        cos_a = np.cos(np.radians(angle))
        sin_a = np.sin(np.radians(angle))
        rotation_matrix = np.array([[cos_a, -sin_a], [sin_a, cos_a]])
        rect_points = rect_points @ rotation_matrix.T

    # Trasladar al centro
    rect_points[:, 0] += cx
    rect_points[:, 1] += cy

    pts = rect_points.astype(np.int32)
    cv2.fillPoly(img, [pts], (255, 255, 255))

    # Añadir cabeza del tornillo (círculo en un extremo)
    head_center = pts[0] + (pts[3] - pts[0]) // 2  # punto medio del lado izquierdo
    head_radius = width_px // 2 + 2
    cv2.circle(img, tuple(head_center), head_radius, (255, 255, 255), -1)

    return img


def _create_screw_for_mm(
    length_mm: float,
    diameter_mm: float = 2.4,
    pixels_per_mm: float = DEFAULT_PIXELS_PER_MM,
) -> tuple[np.ndarray, dict]:
    """
    Crea una imagen de tornillo a escala para una longitud dada.

    Returns:
        Tuple (imagen, bounding_box).
    """
    length_px = int(length_mm * pixels_per_mm)
    width_px = int(diameter_mm * pixels_per_mm)

    img = _create_screw_image(length_px, width_px)

    # El bounding box cubre la imagen completa (ya es un crop)
    h, w = img.shape[:2]
    bounding_box = {"x_min": 0, "y_min": 0, "x_max": w, "y_max": h}

    return img, bounding_box


@pytest.fixture
def service():
    """Instancia del servicio de medición de tornillos."""
    return ScrewMeasurementService()


@pytest.fixture
def calibrated_service():
    """Servicio con calibración definida."""
    return ScrewMeasurementService(default_pixels_per_mm=10.0)


class TestScrewMeasurementBasic:
    """Tests básicos del servicio de medición."""

    def test_returns_screw_measurement_dataclass(self, service):
        """El resultado es un ScrewMeasurement."""
        img, bb = _create_screw_for_mm(15.0)
        result = service.measure(img, bb)
        assert isinstance(result, ScrewMeasurement)

    def test_measurement_has_all_fields(self, service):
        """El resultado tiene todos los campos requeridos."""
        img, bb = _create_screw_for_mm(20.0)
        result = service.measure(img, bb)
        assert hasattr(result, "longitud_estimada_mm")
        assert hasattr(result, "diametro_estimado_mm")
        assert hasattr(result, "margen_error_mm")
        assert hasattr(result, "rango_clasificacion")
        assert hasattr(result, "confianza")

    def test_confidence_between_zero_and_one(self, service):
        """La confianza siempre está entre 0.0 y 1.0."""
        img, bb = _create_screw_for_mm(10.0)
        result = service.measure(img, bb)
        assert 0.0 <= result.confianza <= 1.0

    def test_margen_error_always_positive(self, service):
        """El margen de error siempre es positivo."""
        img, bb = _create_screw_for_mm(25.0)
        result = service.measure(img, bb)
        assert result.margen_error_mm > 0.0

    def test_longitud_always_non_negative(self, service):
        """La longitud estimada nunca es negativa."""
        img, bb = _create_screw_for_mm(8.0)
        result = service.measure(img, bb)
        assert result.longitud_estimada_mm >= 0.0


class TestScrewMeasurementRanges:
    """Tests de clasificación por rangos."""

    def test_corto_range(self, service):
        """Tornillos de 6-12mm se clasifican como CORTO."""
        img, bb = _create_screw_for_mm(9.0, pixels_per_mm=10.0)
        calibration = {"pixels_per_mm": 10.0, "reference_source": "test", "confidence": 0.95}
        result = service.measure(img, bb, calibration)
        assert result.rango_clasificacion == RangoClasificacion.CORTO.value

    def test_medio_range(self, service):
        """Tornillos de 13-20mm se clasifican como MEDIO."""
        img, bb = _create_screw_for_mm(16.0, pixels_per_mm=10.0)
        calibration = {"pixels_per_mm": 10.0, "reference_source": "test", "confidence": 0.95}
        result = service.measure(img, bb, calibration)
        assert result.rango_clasificacion == RangoClasificacion.MEDIO.value

    def test_largo_range(self, service):
        """Tornillos de 21-40mm se clasifican como LARGO."""
        img, bb = _create_screw_for_mm(30.0, pixels_per_mm=10.0)
        calibration = {"pixels_per_mm": 10.0, "reference_source": "test", "confidence": 0.95}
        result = service.measure(img, bb, calibration)
        assert result.rango_clasificacion == RangoClasificacion.LARGO.value

    def test_extra_largo_range(self, service):
        """Tornillos de 42-80mm se clasifican como EXTRA_LARGO."""
        img, bb = _create_screw_for_mm(55.0, pixels_per_mm=10.0)
        calibration = {"pixels_per_mm": 10.0, "reference_source": "test", "confidence": 0.95}
        result = service.measure(img, bb, calibration)
        assert result.rango_clasificacion == RangoClasificacion.EXTRA_LARGO.value

    def test_classify_range_boundaries(self, service):
        """La clasificación funciona en los límites de cada rango."""
        # 6mm = inicio de CORTO
        assert service._classify_range(6.0) == RangoClasificacion.CORTO
        # 12mm = fin de CORTO
        assert service._classify_range(12.0) == RangoClasificacion.CORTO
        # 13mm = inicio de MEDIO
        assert service._classify_range(13.0) == RangoClasificacion.MEDIO
        # 20mm = fin de MEDIO
        assert service._classify_range(20.0) == RangoClasificacion.MEDIO
        # 21mm = inicio de LARGO
        assert service._classify_range(21.0) == RangoClasificacion.LARGO
        # 40mm = fin de LARGO
        assert service._classify_range(40.0) == RangoClasificacion.LARGO
        # 42mm = inicio de EXTRA_LARGO
        assert service._classify_range(42.0) == RangoClasificacion.EXTRA_LARGO
        # 80mm = fin de EXTRA_LARGO
        assert service._classify_range(80.0) == RangoClasificacion.EXTRA_LARGO

    def test_classify_range_gaps_handled(self, service):
        """Los valores en gaps entre rangos se clasifican al rango más cercano."""
        # 12.5mm está entre CORTO y MEDIO → asigna CORTO
        assert service._classify_range(12.5) == RangoClasificacion.CORTO
        # 20.5mm está entre MEDIO y LARGO → asigna MEDIO
        assert service._classify_range(20.5) == RangoClasificacion.MEDIO
        # 41mm está entre LARGO y EXTRA_LARGO → asigna LARGO
        assert service._classify_range(41.0) == RangoClasificacion.LARGO

    def test_classify_below_minimum(self, service):
        """Valores por debajo de 6mm se clasifican como CORTO."""
        assert service._classify_range(3.0) == RangoClasificacion.CORTO

    def test_classify_above_maximum(self, service):
        """Valores por encima de 80mm se clasifican como EXTRA_LARGO."""
        assert service._classify_range(90.0) == RangoClasificacion.EXTRA_LARGO


class TestScrewMeasurementCalibration:
    """Tests de resolución de calibración."""

    def test_explicit_calibration_used(self, service):
        """La calibración explícita tiene prioridad."""
        img, bb = _create_screw_for_mm(15.0, pixels_per_mm=10.0)
        calibration = {"pixels_per_mm": 10.0, "reference_source": "manual", "confidence": 0.95}
        result = service.measure(img, bb, calibration)
        # Con calibración explícita, la confianza de calibración es alta
        assert result.confianza > 0.0

    def test_bounding_box_fallback_calibration(self, service):
        """Sin calibración explícita, se usa bounding box como estimación."""
        img, bb = _create_screw_for_mm(20.0)
        result = service.measure(img, bb, calibration=None)
        # Aún así produce un resultado
        assert result.longitud_estimada_mm > 0.0
        assert result.confianza > 0.0

    def test_default_calibration_low_confidence(self, service):
        """Sin calibración ni bounding box útil, la confianza es baja."""
        img = _create_screw_image(80, 15)
        result = service.measure(img, bounding_box=None, calibration=None)
        # Usa calibración por defecto → baja confianza
        assert result.confianza <= 0.5

    def test_higher_pixels_per_mm_gives_shorter_measurement(self, service):
        """Más pixels_per_mm → la misma imagen da medida más corta."""
        img = _create_screw_image(100, 15)
        bb = {"x_min": 0, "y_min": 0, "x_max": 150, "y_max": 50}

        # Con 5 px/mm → 100px = 20mm
        cal_low = {"pixels_per_mm": 5.0, "reference_source": "test", "confidence": 0.9}
        result_low = service.measure(img, bb, cal_low)

        # Con 10 px/mm → 100px = 10mm
        cal_high = {"pixels_per_mm": 10.0, "reference_source": "test", "confidence": 0.9}
        result_high = service.measure(img, bb, cal_high)

        assert result_low.longitud_estimada_mm > result_high.longitud_estimada_mm

    def test_calibration_confidence_capped_at_one(self, service):
        """La confianza de calibración se limita a 1.0."""
        cal_data = service._resolve_calibration(
            {"pixels_per_mm": 10.0, "confidence": 5.0}, None
        )
        assert cal_data.confidence <= 1.0


class TestScrewMeasurementEdgeCases:
    """Tests de edge cases y manejo de errores."""

    def test_none_image_returns_fallback(self, service):
        """Imagen None retorna resultado fallback."""
        bb = {"x_min": 10, "y_min": 10, "x_max": 80, "y_max": 25}
        result = service.measure(None, bb)
        assert isinstance(result, ScrewMeasurement)
        assert result.confianza < 0.5

    def test_empty_image_returns_fallback(self, service):
        """Imagen vacía retorna resultado fallback."""
        bb = {"x_min": 0, "y_min": 0, "x_max": 100, "y_max": 30}
        result = service.measure(np.array([], dtype=np.uint8), bb)
        assert isinstance(result, ScrewMeasurement)

    def test_no_bounding_box_no_image(self, service):
        """Sin imagen ni bounding box retorna resultado desconocido."""
        result = service.measure(None, None)
        assert result.rango_clasificacion == RangoClasificacion.DESCONOCIDO.value
        assert result.confianza == 0.0

    def test_very_small_image(self, service):
        """Imagen demasiado pequeña para análisis usa fallback."""
        tiny_img = np.zeros((5, 5, 3), dtype=np.uint8)
        bb = {"x_min": 0, "y_min": 0, "x_max": 5, "y_max": 5}
        result = service.measure(tiny_img, bb)
        assert isinstance(result, ScrewMeasurement)

    def test_all_black_image(self, service):
        """Imagen completamente negra (sin contornos) usa fallback."""
        black_img = np.zeros((100, 200, 3), dtype=np.uint8)
        bb = {"x_min": 0, "y_min": 0, "x_max": 200, "y_max": 100}
        result = service.measure(black_img, bb)
        assert isinstance(result, ScrewMeasurement)

    def test_grayscale_image_supported(self, service):
        """Imagen en escala de grises es soportada."""
        img_color, bb = _create_screw_for_mm(15.0)
        img_gray = cv2.cvtColor(img_color, cv2.COLOR_BGR2GRAY)
        result = service.measure(img_gray, bb)
        assert isinstance(result, ScrewMeasurement)
        assert result.longitud_estimada_mm > 0.0


class TestScrewMeasurementContourAnalysis:
    """Tests del análisis de contornos."""

    def test_longer_screw_gives_larger_measurement(self, service):
        """Tornillo más largo en imagen da medida mayor."""
        cal = {"pixels_per_mm": 10.0, "reference_source": "test", "confidence": 0.95}

        img_short = _create_screw_image(80, 15)
        img_long = _create_screw_image(160, 15)

        bb_short = {"x_min": 0, "y_min": 0, "x_max": img_short.shape[1], "y_max": img_short.shape[0]}
        bb_long = {"x_min": 0, "y_min": 0, "x_max": img_long.shape[1], "y_max": img_long.shape[0]}

        result_short = service.measure(img_short, bb_short, cal)
        result_long = service.measure(img_long, bb_long, cal)

        assert result_long.longitud_estimada_mm > result_short.longitud_estimada_mm

    def test_rotated_screw_still_measurable(self, service):
        """Un tornillo rotado 45° aún puede ser medido."""
        cal = {"pixels_per_mm": 10.0, "reference_source": "test", "confidence": 0.95}
        img = _create_screw_image(120, 15, img_size=(200, 200), angle=45.0)
        bb = {"x_min": 0, "y_min": 0, "x_max": 200, "y_max": 200}

        result = service.measure(img, bb, cal)
        assert result.longitud_estimada_mm > 0.0
        assert result.confianza > 0.0

    def test_pca_measurement(self, service):
        """El método PCA mide correctamente un contorno alargado."""
        # Crear un contorno rectangular alargado con suficientes puntos
        # Simula un contorno real que tendría muchos puntos a lo largo de los bordes
        top_edge = [[x, 50] for x in range(10, 101, 5)]
        bottom_edge = [[x, 55] for x in range(100, 9, -5)]
        pts = top_edge + bottom_edge
        contour = np.array(pts, dtype=np.int32).reshape(-1, 1, 2)

        length = service._measure_pca(contour)
        assert length > 80  # Debería ser ~90px

    def test_pca_too_few_points_returns_zero(self, service):
        """PCA con muy pocos puntos retorna 0."""
        contour = np.array([[[0, 0]], [[1, 1]]], dtype=np.int32)
        length = service._measure_pca(contour)
        assert length == 0.0


class TestScrewMeasurementSingleton:
    """Tests del singleton."""

    def test_get_service_returns_instance(self):
        """get_screw_measurement_service retorna una instancia válida."""
        import src.services.screw_measurement as mod
        mod._screw_measurement_service = None
        service = get_screw_measurement_service()
        assert isinstance(service, ScrewMeasurementService)

    def test_singleton_reuses_instance(self):
        """El singleton retorna la misma instancia."""
        import src.services.screw_measurement as mod
        mod._screw_measurement_service = None
        s1 = get_screw_measurement_service()
        s2 = get_screw_measurement_service()
        assert s1 is s2


class TestScrewMeasurementIntegration:
    """Tests de integración con InferenceService."""

    def test_inference_service_has_screw_measurement(self):
        """InferenceService incluye el servicio de medición de tornillos."""
        from src.services.inference import InferenceService

        service = InferenceService(model_path="yolov8n.pt")
        assert hasattr(service, "_screw_measurement")
        assert isinstance(service._screw_measurement, ScrewMeasurementService)

    def test_inferir_medida_uses_measurement_service(self):
        """_inferir_medida usa el servicio de medición calibrada."""
        from src.services.inference import InferenceService

        service = InferenceService(model_path="yolov8n.pt")

        # Crear una imagen con un tornillo sintético
        img, _ = _create_screw_for_mm(15.0, pixels_per_mm=10.0)

        # Bounding box que cubre toda la imagen
        h, w = img.shape[:2]
        xyxy = np.array([0, 0, w, h])

        result = service._inferir_medida(xyxy, "TORNILLO", img)
        assert result is not None
        # Puede ser formato "Xmm (±Ymm)" o un rango
        assert "mm" in result

    def test_inferir_medida_none_for_non_tornillo(self):
        """_inferir_medida retorna None para items que no son tornillos."""
        from src.services.inference import InferenceService

        service = InferenceService(model_path="yolov8n.pt")
        xyxy = np.array([0, 0, 100, 50])

        assert service._inferir_medida(xyxy, "PLACA", None) is None
        assert service._inferir_medida(xyxy, "INSTRUMENTO", None) is None
        assert service._inferir_medida(xyxy, "IMPLANTE", None) is None

    def test_inferir_medida_fallback_without_image(self):
        """_inferir_medida usa fallback sin imagen disponible."""
        from src.services.inference import InferenceService

        service = InferenceService(model_path="yolov8n.pt")
        xyxy = np.array([0, 0, 80, 20])

        result = service._inferir_medida(xyxy, "TORNILLO", None)
        assert result is not None
        # Debe retornar uno de los rangos conocidos
        valid_ranges = ["6-12mm", "13-20mm", "21-40mm", "42-80mm", "CORTO", "MEDIO", "LARGO", "EXTRA_LARGO", "DESCONOCIDO"]
        assert any(r in result for r in valid_ranges)
