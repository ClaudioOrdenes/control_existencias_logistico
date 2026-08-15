"""
Clasificador de lateralidad para placas e implantes quirúrgicos.

Implementa análisis geométrico de la imagen recortada (crop) de una detección
para determinar si corresponde al lado DERECHA o IZQUIERDA del paciente.

Las placas quirúrgicas tienen curvatura y asimetría características que permiten
distinguir lateralidad mediante análisis de contornos y orientación del eje principal.
"""

import logging
import os
from dataclasses import dataclass

import cv2
import numpy as np

logger = logging.getLogger(__name__)

# Confianza mínima para asignar lateralidad (configurable por env)
MIN_LATERALITY_CONFIDENCE = float(os.getenv("MIN_LATERALITY_CONFIDENCE", "0.6"))

# Tipos de items donde aplica clasificación de lateralidad
LATERALITY_APPLICABLE_TYPES = ("PLACA", "IMPLANTE")


@dataclass
class LateralityResult:
    """Resultado de la clasificación de lateralidad."""

    lateralidad: str | None  # "DERECHA", "IZQUIERDA", or None if uncertain
    confidence: float  # 0.0 - 1.0


class LateralityClassifier:
    """
    Clasificador binario DERECHA/IZQUIERDA para placas e implantes.

    Utiliza análisis geométrico del crop de la detección:
    1. Extrae contornos de la imagen recortada
    2. Encuentra la orientación del eje principal (PCA)
    3. Analiza asimetría (las placas quirúrgicas tienen curvatura L/R distintiva)
    4. Si el aspect ratio indica orientación horizontal: analiza asimetría top/bottom
    5. Retorna "DERECHA" o "IZQUIERDA" con score de confianza
    """

    def __init__(self, min_confidence: float | None = None):
        """
        Inicializa el clasificador.

        Args:
            min_confidence: Confianza mínima para asignar lateralidad.
                           Si None, usa MIN_LATERALITY_CONFIDENCE del entorno.
        """
        self.min_confidence = min_confidence if min_confidence is not None else MIN_LATERALITY_CONFIDENCE

    def classify(self, image_crop: np.ndarray, tipo: str) -> LateralityResult:
        """
        Clasifica la lateralidad de un item a partir de su imagen recortada.

        Args:
            image_crop: Imagen recortada (crop) del item detectado (BGR o grayscale).
            tipo: Tipo de item (PLACA, IMPLANTE, TORNILLO, etc.)

        Returns:
            LateralityResult con lateralidad y confianza.
            Retorna lateralidad=None para tipos no aplicables o confianza insuficiente.
        """
        # Solo aplica a placas e implantes
        if tipo not in LATERALITY_APPLICABLE_TYPES:
            return LateralityResult(lateralidad=None, confidence=0.0)

        # Validar que la imagen tiene contenido suficiente
        if image_crop is None or image_crop.size == 0:
            return LateralityResult(lateralidad=None, confidence=0.0)

        # Ensure minimum size for analysis
        h, w = image_crop.shape[:2]
        if h < 10 or w < 10:
            return LateralityResult(lateralidad=None, confidence=0.0)

        try:
            # Preprocesar: convertir a escala de grises si es necesario
            gray = self._to_grayscale(image_crop)

            # Extraer contornos del item
            contour = self._extract_main_contour(gray)
            if contour is None or len(contour) < 5:
                return LateralityResult(lateralidad=None, confidence=0.0)

            # Análisis combinado de asimetría
            asymmetry_score = self._analyze_asymmetry(contour, gray)

            # Determinar lateralidad basado en el score de asimetría
            confidence = min(abs(asymmetry_score), 1.0)

            if confidence < self.min_confidence:
                return LateralityResult(lateralidad=None, confidence=confidence)

            # Score positivo → DERECHA, negativo → IZQUIERDA
            lateralidad = "DERECHA" if asymmetry_score > 0 else "IZQUIERDA"

            return LateralityResult(lateralidad=lateralidad, confidence=confidence)

        except Exception as e:
            logger.warning("Error en clasificación de lateralidad: %s", str(e))
            return LateralityResult(lateralidad=None, confidence=0.0)

    def _to_grayscale(self, image: np.ndarray) -> np.ndarray:
        """Convierte imagen a escala de grises si tiene canales de color."""
        if len(image.shape) == 3 and image.shape[2] == 3:
            return cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
        elif len(image.shape) == 3 and image.shape[2] == 4:
            return cv2.cvtColor(image, cv2.COLOR_BGRA2GRAY)
        return image

    def _extract_main_contour(self, gray: np.ndarray) -> np.ndarray | None:
        """
        Extrae el contorno principal del item en la imagen.

        Aplica umbralización adaptativa y encuentra el contorno más grande.
        """
        # Aplicar blur para reducir ruido
        blurred = cv2.GaussianBlur(gray, (5, 5), 0)

        # Umbralización adaptativa (funciona bien con iluminación variable)
        binary = cv2.adaptiveThreshold(
            blurred, 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C, cv2.THRESH_BINARY_INV, 11, 2
        )

        # Operaciones morfológicas para limpiar
        kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3))
        binary = cv2.morphologyEx(binary, cv2.MORPH_CLOSE, kernel)

        # Encontrar contornos
        contours, _ = cv2.findContours(binary, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)

        if not contours:
            return None

        # Retornar el contorno más grande (el item principal)
        return max(contours, key=cv2.contourArea)

    def _analyze_asymmetry(self, contour: np.ndarray, gray: np.ndarray) -> float:
        """
        Analiza la asimetría del contorno para determinar lateralidad.

        Combina múltiples señales:
        1. Asimetría horizontal del contorno (izquierda vs derecha del centroide)
        2. Orientación del eje principal
        3. Distribución de masa (momentos de Hu)

        Returns:
            Score de asimetría: positivo = DERECHA, negativo = IZQUIERDA.
            Valor absoluto indica confianza (0.0 - 1.0+).
        """
        h, w = gray.shape[:2]

        # Calcular momentos del contorno
        moments = cv2.moments(contour)
        if moments["m00"] == 0:
            return 0.0

        # Centroide
        cx = moments["m10"] / moments["m00"]
        cy = moments["m01"] / moments["m00"]

        # 1. Asimetría horizontal: comparar área a izquierda vs derecha del centroide
        horizontal_asymmetry = self._horizontal_asymmetry(contour, cx, w)

        # 2. Orientación del eje principal (PCA simplificado via momentos)
        orientation_score = self._orientation_score(moments)

        # 3. Asimetría de curvatura (analizar la curvatura del contorno)
        curvature_asymmetry = self._curvature_asymmetry(contour, cx, cy)

        # Combinar señales con pesos
        combined = (
            0.4 * horizontal_asymmetry
            + 0.3 * orientation_score
            + 0.3 * curvature_asymmetry
        )

        return combined

    def _horizontal_asymmetry(self, contour: np.ndarray, cx: float, width: int) -> float:
        """
        Calcula asimetría horizontal del contorno respecto al centroide.

        Compara la distribución de puntos del contorno a izquierda vs derecha.
        """
        points = contour.reshape(-1, 2)

        left_points = points[points[:, 0] < cx]
        right_points = points[points[:, 0] >= cx]

        if len(left_points) == 0 or len(right_points) == 0:
            return 0.0

        # Calcular distancia promedio al centroide de cada lado
        left_distances = cx - left_points[:, 0]
        right_distances = right_points[:, 0] - cx

        left_avg = np.mean(left_distances)
        right_avg = np.mean(right_distances)

        # Normalizar la diferencia
        total = left_avg + right_avg
        if total == 0:
            return 0.0

        # Positivo si más masa a la derecha, negativo si más a la izquierda
        asymmetry = (right_avg - left_avg) / total

        # Escalar para que sea más significativo
        return np.clip(asymmetry * 2.0, -1.0, 1.0)

    def _orientation_score(self, moments: dict) -> float:
        """
        Calcula un score basado en la orientación del eje principal.

        Usa los momentos centrales para obtener la orientación de la elipse equivalente.
        """
        mu20 = moments["mu20"]
        mu02 = moments["mu02"]
        mu11 = moments["mu11"]

        # Ángulo del eje principal
        denom = mu20 - mu02
        if abs(denom) < 1e-10 and abs(mu11) < 1e-10:
            return 0.0

        angle = 0.5 * np.arctan2(2 * mu11, denom)

        # Convertir ángulo a un score de asimetría
        # Ángulos positivos tienden a indicar orientación derecha
        score = np.sin(2 * angle)  # Periodic, captures directional bias

        return np.clip(score, -1.0, 1.0)

    def _curvature_asymmetry(
        self, contour: np.ndarray, cx: float, cy: float
    ) -> float:
        """
        Analiza la asimetría de curvatura del contorno.

        Las placas quirúrgicas tienen curvatura específica según lateralidad.
        Compara la curvatura promedio del lado izquierdo vs derecho.
        """
        points = contour.reshape(-1, 2).astype(np.float64)
        n = len(points)

        if n < 10:
            return 0.0

        # Calcular curvatura en cada punto usando diferencias finitas
        # k = (x'y'' - y'x'') / (x'^2 + y'^2)^(3/2)
        left_curvatures = []
        right_curvatures = []

        step = max(1, n // 50)  # Muestrear para eficiencia
        for i in range(0, n, step):
            prev_idx = (i - step) % n
            next_idx = (i + step) % n

            # Primera derivada (velocidad)
            dx = points[next_idx, 0] - points[prev_idx, 0]
            dy = points[next_idx, 1] - points[prev_idx, 1]

            # Segunda derivada (aceleración)
            ddx = points[next_idx, 0] - 2 * points[i, 0] + points[prev_idx, 0]
            ddy = points[next_idx, 1] - 2 * points[i, 1] + points[prev_idx, 1]

            # Curvatura con signo
            denom = (dx**2 + dy**2) ** 1.5
            if denom < 1e-10:
                continue
            k = (dx * ddy - dy * ddx) / denom

            # Clasificar si el punto está a la izquierda o derecha del centroide
            if points[i, 0] < cx:
                left_curvatures.append(k)
            else:
                right_curvatures.append(k)

        if not left_curvatures or not right_curvatures:
            return 0.0

        # Comparar curvatura promedio absoluta de cada lado
        left_avg = np.mean(np.abs(left_curvatures))
        right_avg = np.mean(np.abs(right_curvatures))

        total = left_avg + right_avg
        if total < 1e-10:
            return 0.0

        # Mayor curvatura a la derecha → DERECHA (score positivo)
        asymmetry = (right_avg - left_avg) / total

        return np.clip(asymmetry * 2.0, -1.0, 1.0)
