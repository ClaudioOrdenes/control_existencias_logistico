"""
Servicio de inferencia YOLOv8 para identificación visual de items quirúrgicos.

Fase 1 (MVP): Utiliza modelo YOLOv8 preentrenado para detección de objetos.
El modelo se afinará posteriormente con imágenes reales de instrumental quirúrgico.
"""

import logging
import os
from pathlib import Path

import numpy as np
from ultralytics import YOLO

from src.schemas import AnalisisResponse, BoundingBox, ContextoCaja, ItemIdentificado
from src.services.catalog_matcher import CatalogMatcher
from src.services.laterality_classifier import LateralityClassifier
from src.services.screw_measurement import ScrewMeasurementService

logger = logging.getLogger(__name__)

# Umbral de confianza mínima para aceptar una detección individual
DETECTION_CONFIDENCE_THRESHOLD = float(os.getenv("DETECTION_CONFIDENCE_THRESHOLD", "0.25"))

# Umbral de confianza general para aprobar un análisis (85%)
GENERAL_CONFIDENCE_THRESHOLD = float(os.getenv("GENERAL_CONFIDENCE_THRESHOLD", "0.85"))

# Path del modelo YOLO
MODEL_PATH = os.getenv("YOLO_MODEL_PATH", "yolov8n.pt")

# Mapeo de clases YOLO genéricas a tipos quirúrgicos
# En producción se usará un modelo fine-tuneado con clases específicas
TIPO_MAPPING: dict[int, str] = {
    0: "INSTRUMENTO",  # Mapeo temporal usando clases COCO
    1: "PLACA",
    2: "TORNILLO",
    3: "IMPLANTE",
    4: "ACCESORIO",
}


class InferenceService:
    """Servicio de inferencia para detección de items quirúrgicos con YOLOv8."""

    def __init__(self, model_path: str | None = None):
        """
        Inicializa el servicio cargando el modelo YOLOv8.

        Args:
            model_path: Ruta al archivo del modelo. Si es None, usa MODEL_PATH.
        """
        self._model: YOLO | None = None
        self._model_path = model_path or MODEL_PATH
        self._model_version = "yolov8n-base"
        self._laterality_classifier = LateralityClassifier()
        self._catalog_matcher = CatalogMatcher()
        self._screw_measurement = ScrewMeasurementService()

    @property
    def model(self) -> YOLO:
        """Carga lazy del modelo YOLO."""
        if self._model is None:
            logger.info("Cargando modelo YOLOv8 desde: %s", self._model_path)
            self._model = YOLO(self._model_path)
            logger.info("Modelo YOLOv8 cargado correctamente")
        return self._model

    @property
    def model_version(self) -> str:
        """Retorna la versión del modelo cargado."""
        return self._model_version

    def is_model_loaded(self) -> bool:
        """Verifica si el modelo está cargado en memoria."""
        return self._model is not None

    def analizar(
        self,
        imagen: np.ndarray,
        contexto: ContextoCaja | None = None,
    ) -> AnalisisResponse:
        """
        Analiza una imagen para identificar items quirúrgicos.

        Args:
            imagen: Imagen como array NumPy (BGR o RGB).
            contexto: Contexto de la caja con items esperados para mejorar identificación.

        Returns:
            AnalisisResponse con items identificados y confianza general.
        """
        # Ejecutar inferencia YOLO
        results = self.model.predict(
            source=imagen,
            conf=DETECTION_CONFIDENCE_THRESHOLD,
            verbose=False,
        )

        items_identificados = self._procesar_resultados(results, contexto, imagen)
        confianza_general = self._calcular_confianza_general(items_identificados)

        # Si hay contexto con items esperados, ejecutar matching con catálogo
        if contexto and contexto.items_esperados:
            match_results = self._catalog_matcher.match_items(items_identificados, contexto)
            # Enriquecer items con catalog_item_id en el item_id si hay match
            for match_result in match_results:
                if match_result.matched and match_result.catalog_item_id:
                    # Actualizar el item_id del item detectado para reflejar el match
                    idx = items_identificados.index(match_result.item_detectado)
                    items_identificados[idx] = match_result.item_detectado

        return AnalisisResponse(
            items_identificados=items_identificados,
            confianza_general=confianza_general,
            cumple_umbral=confianza_general >= GENERAL_CONFIDENCE_THRESHOLD,
            modelo_version=self._model_version,
            imagen_procesada=True,
        )

    def _procesar_resultados(
        self,
        results: list,
        contexto: ContextoCaja | None = None,
        imagen: np.ndarray | None = None,
    ) -> list[ItemIdentificado]:
        """
        Procesa los resultados de YOLO y los mapea a items quirúrgicos.

        Args:
            results: Resultados de la predicción YOLO.
            contexto: Contexto opcional de la caja para correlación.
            imagen: Imagen original para extracción de crops (lateralidad).

        Returns:
            Lista de ItemIdentificado.
        """
        items: list[ItemIdentificado] = []

        if not results or len(results) == 0:
            return items

        result = results[0]  # Primera imagen
        if result.boxes is None or len(result.boxes) == 0:
            return items

        for i, box in enumerate(result.boxes):
            # Extraer coordenadas del bounding box
            xyxy = box.xyxy[0].cpu().numpy()
            conf = float(box.conf[0].cpu().numpy())
            cls_id = int(box.cls[0].cpu().numpy())

            # Mapear clase a tipo quirúrgico
            tipo = self._mapear_tipo(cls_id)

            # Generar ID del item
            item_id = f"det_{i:03d}_{tipo.lower()}"

            # Inferir lateralidad si aplica (para placas e implantes)
            lateralidad = self._inferir_lateralidad(xyxy, tipo, imagen)

            # Inferir medida si aplica (para tornillos)
            medida = self._inferir_medida(xyxy, tipo, imagen)

            items.append(
                ItemIdentificado(
                    item_id=item_id,
                    tipo=tipo,
                    confianza=round(conf, 4),
                    bounding_box=BoundingBox(
                        x_min=float(xyxy[0]),
                        y_min=float(xyxy[1]),
                        x_max=float(xyxy[2]),
                        y_max=float(xyxy[3]),
                    ),
                    lateralidad=lateralidad,
                    medida=medida,
                )
            )

        return items

    def _mapear_tipo(self, cls_id: int) -> str:
        """
        Mapea el ID de clase YOLO a un tipo quirúrgico.

        Con el modelo base (yolov8n.pt) se usa un mapeo genérico.
        Con modelo fine-tuneado, las clases corresponderán directamente a tipos quirúrgicos.
        """
        return TIPO_MAPPING.get(cls_id % len(TIPO_MAPPING), "ACCESORIO")

    def _inferir_lateralidad(
        self, xyxy: np.ndarray, tipo: str, imagen: np.ndarray | None = None
    ) -> str | None:
        """
        Infiere lateralidad usando el clasificador dedicado de lateralidad.

        Extrae el crop de la imagen original según el bounding box y lo pasa al
        LateralityClassifier para análisis geométrico (contornos, PCA, curvatura).

        Solo aplica a PLACA e IMPLANTE. Retorna None para otros tipos o si la
        confianza del clasificador es insuficiente.

        Args:
            xyxy: Coordenadas del bounding box [x_min, y_min, x_max, y_max].
            tipo: Tipo de item detectado.
            imagen: Imagen original completa para extracción de crop.

        Returns:
            "DERECHA", "IZQUIERDA" o None.
        """
        if tipo not in ("PLACA", "IMPLANTE"):
            return None

        # Si tenemos la imagen original, usar el clasificador dedicado
        if imagen is not None:
            crop = self._extract_crop(imagen, xyxy)
            if crop is not None and crop.size > 0:
                result = self._laterality_classifier.classify(crop, tipo)
                return result.lateralidad

        # Fallback: heurística simple por aspect ratio (para compatibilidad)
        width = xyxy[2] - xyxy[0]
        height = xyxy[3] - xyxy[1]

        if width > height * 1.2:
            return "DERECHA"
        elif height > width * 1.2:
            return "IZQUIERDA"
        return None

    def _extract_crop(self, imagen: np.ndarray, xyxy: np.ndarray) -> np.ndarray | None:
        """
        Extrae el crop de la imagen según las coordenadas del bounding box.

        Args:
            imagen: Imagen completa.
            xyxy: Coordenadas [x_min, y_min, x_max, y_max].

        Returns:
            Crop de la imagen o None si las coordenadas son inválidas.
        """
        h, w = imagen.shape[:2]

        x_min = max(0, int(xyxy[0]))
        y_min = max(0, int(xyxy[1]))
        x_max = min(w, int(xyxy[2]))
        y_max = min(h, int(xyxy[3]))

        if x_max <= x_min or y_max <= y_min:
            return None

        return imagen[y_min:y_max, x_min:x_max]

    def _inferir_medida(self, xyxy: np.ndarray, tipo: str, imagen: np.ndarray | None = None) -> str | None:
        """
        Infiere medida usando el servicio de medición calibrada de tornillos.

        Usa análisis de contornos (PCA/momentos) cuando la imagen está disponible.
        Fallback a clasificación por bounding box cuando no hay imagen.

        Solo aplica a TORNILLO.
        """
        if tipo != "TORNILLO":
            return None

        bounding_box = {
            "x_min": float(xyxy[0]),
            "y_min": float(xyxy[1]),
            "x_max": float(xyxy[2]),
            "y_max": float(xyxy[3]),
        }

        # Si tenemos la imagen, extraer crop y usar medición calibrada
        if imagen is not None:
            crop = self._extract_crop(imagen, xyxy)
            if crop is not None and crop.size > 0:
                measurement = self._screw_measurement.measure(
                    image_crop=crop,
                    bounding_box=bounding_box,
                    calibration=None,
                )
                if measurement.confianza > 0:
                    # Retornar medida estimada con formato descriptivo
                    return f"{measurement.longitud_estimada_mm}mm (±{measurement.margen_error_mm}mm)"

        # Fallback: clasificación por bounding box (comportamiento original mejorado)
        measurement = self._screw_measurement.measure(
            image_crop=np.array([], dtype=np.uint8),
            bounding_box=bounding_box,
            calibration=None,
        )

        # Retornar rango como antes si no hay medición precisa
        rango_map = {
            "CORTO": "6-12mm",
            "MEDIO": "13-20mm",
            "LARGO": "21-40mm",
            "EXTRA_LARGO": "42-80mm",
        }
        return rango_map.get(measurement.rango_clasificacion, measurement.rango_clasificacion)

    def _calcular_confianza_general(self, items: list[ItemIdentificado]) -> float:
        """
        Calcula la confianza general del análisis como promedio ponderado.

        Si no hay items detectados, retorna 0.0.
        """
        if not items:
            return 0.0

        confianzas = [item.confianza for item in items]
        return round(float(np.mean(confianzas)), 4)


# Singleton del servicio de inferencia
_inference_service: InferenceService | None = None


def get_inference_service() -> InferenceService:
    """Obtiene la instancia singleton del servicio de inferencia."""
    global _inference_service
    if _inference_service is None:
        _inference_service = InferenceService()
    return _inference_service
