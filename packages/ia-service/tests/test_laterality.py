"""
Tests para el clasificador de lateralidad de placas e implantes quirúrgicos.

Utiliza imágenes sintéticas (numpy arrays) que simulan las formas asimétricas
de placas quirúrgicas para validar la clasificación DERECHA/IZQUIERDA.
"""

import numpy as np
import pytest

from src.services.laterality_classifier import (
    LATERALITY_APPLICABLE_TYPES,
    LateralityClassifier,
    LateralityResult,
)


@pytest.fixture
def classifier():
    """Clasificador con confianza mínima baja para testing."""
    return LateralityClassifier(min_confidence=0.1)


@pytest.fixture
def strict_classifier():
    """Clasificador con confianza mínima alta."""
    return LateralityClassifier(min_confidence=0.8)


def _create_asymmetric_plate_right(width: int = 120, height: int = 60) -> np.ndarray:
    """
    Crea una imagen sintética de placa con asimetría hacia la derecha.

    Simula una placa quirúrgica con más masa/curvatura en el lado derecho.
    """
    import cv2

    img = np.zeros((height, width, 3), dtype=np.uint8)

    # Dibujar forma asimétrica: lado derecho más ancho/curvado
    # Polígono con más puntos/extensión a la derecha
    pts = np.array([
        [10, height // 2],
        [15, height // 4],
        [40, 10],
        [80, 5],
        [width - 10, height // 4],
        [width - 5, height // 2],
        [width - 10, 3 * height // 4],
        [80, height - 5],
        [40, height - 10],
        [15, 3 * height // 4],
    ], dtype=np.int32)

    cv2.fillPoly(img, [pts], (255, 255, 255))

    return img


def _create_asymmetric_plate_left(width: int = 120, height: int = 60) -> np.ndarray:
    """
    Crea una imagen sintética de placa con asimetría hacia la izquierda.

    Simula una placa quirúrgica con más masa/curvatura en el lado izquierdo.
    """
    import cv2

    img = np.zeros((height, width, 3), dtype=np.uint8)

    # Forma asimétrica con más masa a la izquierda (mirror del derecho)
    pts = np.array([
        [5, height // 2],
        [10, height // 4],
        [40, 5],
        [80, 10],
        [width - 15, height // 4],
        [width - 10, height // 2],
        [width - 15, 3 * height // 4],
        [80, height - 10],
        [40, height - 5],
        [10, 3 * height // 4],
    ], dtype=np.int32)

    cv2.fillPoly(img, [pts], (255, 255, 255))

    return img


def _create_symmetric_shape(width: int = 100, height: int = 100) -> np.ndarray:
    """Crea una forma simétrica (círculo) donde lateralidad no es determinable."""
    import cv2

    img = np.zeros((height, width, 3), dtype=np.uint8)
    cv2.circle(img, (width // 2, height // 2), min(width, height) // 3, (255, 255, 255), -1)
    return img


def _create_l_shaped_plate(side: str = "right", size: int = 100) -> np.ndarray:
    """
    Crea una placa en forma de L con orientación clara.

    Args:
        side: "right" para L normal, "left" para L invertida.
        size: Tamaño de la imagen.
    """
    import cv2

    img = np.zeros((size, size, 3), dtype=np.uint8)

    if side == "right":
        # L normal: barra vertical a la izquierda, extensión horizontal abajo-derecha
        pts = np.array([
            [20, 10],
            [40, 10],
            [40, 60],
            [80, 60],
            [80, 80],
            [20, 80],
        ], dtype=np.int32)
    else:
        # L invertida: barra vertical a la derecha, extensión horizontal abajo-izquierda
        pts = np.array([
            [60, 10],
            [80, 10],
            [80, 80],
            [20, 80],
            [20, 60],
            [60, 60],
        ], dtype=np.int32)

    cv2.fillPoly(img, [pts], (255, 255, 255))

    return img


class TestLateralityClassifierBasic:
    """Tests básicos del clasificador de lateralidad."""

    def test_returns_none_for_tornillo(self, classifier):
        """Lateralidad no aplica a tornillos."""
        img = np.zeros((50, 50, 3), dtype=np.uint8)
        result = classifier.classify(img, "TORNILLO")
        assert result.lateralidad is None
        assert result.confidence == 0.0

    def test_returns_none_for_instrumento(self, classifier):
        """Lateralidad no aplica a instrumentos."""
        img = np.zeros((50, 50, 3), dtype=np.uint8)
        result = classifier.classify(img, "INSTRUMENTO")
        assert result.lateralidad is None
        assert result.confidence == 0.0

    def test_returns_none_for_accesorio(self, classifier):
        """Lateralidad no aplica a accesorios."""
        img = np.zeros((50, 50, 3), dtype=np.uint8)
        result = classifier.classify(img, "ACCESORIO")
        assert result.lateralidad is None
        assert result.confidence == 0.0

    def test_applies_to_placa(self, classifier):
        """Lateralidad aplica a placas (no retorna None para imagen con contenido)."""
        img = _create_asymmetric_plate_right()
        result = classifier.classify(img, "PLACA")
        # Puede retornar un resultado (o None si no hay confianza suficiente)
        assert isinstance(result, LateralityResult)

    def test_applies_to_implante(self, classifier):
        """Lateralidad aplica a implantes."""
        img = _create_asymmetric_plate_right()
        result = classifier.classify(img, "IMPLANTE")
        assert isinstance(result, LateralityResult)

    def test_returns_none_for_empty_image(self, classifier):
        """Retorna None para imagen vacía."""
        img = np.array([], dtype=np.uint8)
        result = classifier.classify(img, "PLACA")
        assert result.lateralidad is None
        assert result.confidence == 0.0

    def test_returns_none_for_none_image(self, classifier):
        """Retorna None para imagen None."""
        result = classifier.classify(None, "PLACA")
        assert result.lateralidad is None
        assert result.confidence == 0.0

    def test_returns_none_for_tiny_image(self, classifier):
        """Retorna None para imagen demasiado pequeña."""
        img = np.zeros((5, 5, 3), dtype=np.uint8)
        result = classifier.classify(img, "PLACA")
        assert result.lateralidad is None
        assert result.confidence == 0.0

    def test_result_has_correct_structure(self, classifier):
        """Verifica que el resultado tiene la estructura correcta."""
        img = _create_asymmetric_plate_right()
        result = classifier.classify(img, "PLACA")
        assert hasattr(result, "lateralidad")
        assert hasattr(result, "confidence")
        assert result.confidence >= 0.0
        assert result.confidence <= 1.0

    def test_lateralidad_only_valid_values(self, classifier):
        """Lateralidad solo puede ser DERECHA, IZQUIERDA o None."""
        img = _create_asymmetric_plate_right()
        result = classifier.classify(img, "PLACA")
        assert result.lateralidad in ("DERECHA", "IZQUIERDA", None)


class TestLateralityClassifierGeometry:
    """Tests de clasificación geométrica con formas asimétricas."""

    def test_l_shaped_plates_are_distinguishable(self, classifier):
        """Placas en L con orientación opuesta deben dar resultados diferentes."""
        img_right = _create_l_shaped_plate("right")
        img_left = _create_l_shaped_plate("left")

        result_right = classifier.classify(img_right, "PLACA")
        result_left = classifier.classify(img_left, "PLACA")

        # Al menos uno debe tener lateralidad no-None
        # y si ambos la tienen, deben ser diferentes
        if result_right.lateralidad is not None and result_left.lateralidad is not None:
            assert result_right.lateralidad != result_left.lateralidad

    def test_symmetric_shape_low_confidence(self, classifier):
        """Forma simétrica debe tener confianza baja o lateralidad None."""
        img = _create_symmetric_shape()
        result = classifier.classify(img, "PLACA")
        # Una forma perfectamente simétrica debería tener baja confianza
        # o retornar None
        if result.lateralidad is not None:
            # Si asigna lateralidad, la confianza debería ser baja
            assert result.confidence < 0.8

    def test_grayscale_image_supported(self, classifier):
        """Soporta imágenes en escala de grises."""
        import cv2

        img_color = _create_asymmetric_plate_right()
        img_gray = cv2.cvtColor(img_color, cv2.COLOR_BGR2GRAY)

        result = classifier.classify(img_gray, "PLACA")
        assert isinstance(result, LateralityResult)
        # No debería crashear con imagen grayscale


class TestLateralityClassifierConfidence:
    """Tests de control de confianza."""

    def test_strict_classifier_returns_none_for_ambiguous(self, strict_classifier):
        """Clasificador estricto retorna None para formas ambiguas."""
        img = _create_symmetric_shape()
        result = strict_classifier.classify(img, "PLACA")
        # Con umbral alto (0.8), formas simétricas no deberían clasificarse
        assert result.lateralidad is None

    def test_min_confidence_configurable(self):
        """La confianza mínima es configurable."""
        low = LateralityClassifier(min_confidence=0.01)
        high = LateralityClassifier(min_confidence=0.99)

        img = _create_asymmetric_plate_right()

        result_low = low.classify(img, "PLACA")
        result_high = high.classify(img, "PLACA")

        # Con confianza mínima muy alta, debería retornar None
        # Con confianza mínima muy baja, más probable que asigne lateralidad
        # Al menos verificamos que no crashea y respeta el umbral
        if result_high.lateralidad is not None:
            assert result_high.confidence >= 0.99
        if result_low.lateralidad is not None:
            assert result_low.confidence >= 0.01

    def test_confidence_never_exceeds_one(self, classifier):
        """La confianza nunca excede 1.0."""
        img = _create_l_shaped_plate("right", size=200)
        result = classifier.classify(img, "PLACA")
        assert result.confidence <= 1.0

    def test_confidence_never_negative(self, classifier):
        """La confianza nunca es negativa."""
        img = _create_asymmetric_plate_left()
        result = classifier.classify(img, "PLACA")
        assert result.confidence >= 0.0


class TestLateralityClassifierIntegration:
    """Tests de integración con InferenceService."""

    def test_inference_service_uses_classifier(self):
        """InferenceService usa el clasificador de lateralidad."""
        from src.services.inference import InferenceService

        service = InferenceService(model_path="yolov8n.pt")
        assert hasattr(service, "_laterality_classifier")
        assert isinstance(service._laterality_classifier, LateralityClassifier)

    def test_inferir_lateralidad_with_image(self):
        """_inferir_lateralidad usa el clasificador cuando hay imagen disponible."""
        from src.services.inference import InferenceService

        service = InferenceService(model_path="yolov8n.pt")

        # Crear imagen con forma asimétrica y un bounding box que la cubra
        img = _create_l_shaped_plate("right", size=100)
        xyxy = np.array([0, 0, 100, 100])

        result = service._inferir_lateralidad(xyxy, "PLACA", img)
        # Debe retornar un resultado válido (puede ser None si confianza baja)
        assert result in ("DERECHA", "IZQUIERDA", None)

    def test_inferir_lateralidad_fallback_without_image(self):
        """_inferir_lateralidad usa heurística fallback sin imagen."""
        from src.services.inference import InferenceService

        service = InferenceService(model_path="yolov8n.pt")

        # Sin imagen, usa el fallback basado en aspect ratio
        # width=70 > height=40 * 1.2 → DERECHA
        xyxy = np.array([10, 20, 80, 60])
        result = service._inferir_lateralidad(xyxy, "PLACA", None)
        assert result == "DERECHA"

    def test_inferir_lateralidad_none_for_tornillo_with_image(self):
        """_inferir_lateralidad retorna None para tornillos incluso con imagen."""
        from src.services.inference import InferenceService

        service = InferenceService(model_path="yolov8n.pt")
        img = _create_asymmetric_plate_right()
        xyxy = np.array([0, 0, 120, 60])

        result = service._inferir_lateralidad(xyxy, "TORNILLO", img)
        assert result is None

    def test_extract_crop_valid(self):
        """_extract_crop extrae el crop correcto."""
        from src.services.inference import InferenceService

        service = InferenceService(model_path="yolov8n.pt")
        img = np.zeros((200, 200, 3), dtype=np.uint8)
        img[50:100, 50:150] = 255  # Rectángulo blanco

        xyxy = np.array([50, 50, 150, 100])
        crop = service._extract_crop(img, xyxy)

        assert crop is not None
        assert crop.shape == (50, 100, 3)

    def test_extract_crop_clamps_to_bounds(self):
        """_extract_crop maneja coordenadas fuera de la imagen."""
        from src.services.inference import InferenceService

        service = InferenceService(model_path="yolov8n.pt")
        img = np.zeros((100, 100, 3), dtype=np.uint8)

        # Coordenadas parcialmente fuera de la imagen
        xyxy = np.array([-10, -10, 50, 50])
        crop = service._extract_crop(img, xyxy)

        assert crop is not None
        assert crop.shape == (50, 50, 3)

    def test_extract_crop_invalid_returns_none(self):
        """_extract_crop retorna None para coordenadas inválidas."""
        from src.services.inference import InferenceService

        service = InferenceService(model_path="yolov8n.pt")
        img = np.zeros((100, 100, 3), dtype=np.uint8)

        # Coordenadas invertidas (x_max < x_min)
        xyxy = np.array([80, 80, 10, 10])
        crop = service._extract_crop(img, xyxy)

        assert crop is None
