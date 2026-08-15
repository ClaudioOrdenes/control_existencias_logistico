"""
Tests para el endpoint POST /ia/analizar y el servicio de inferencia.
"""

from unittest.mock import MagicMock, patch

import numpy as np
import pytest
from fastapi.testclient import TestClient

from src.main import app
from src.schemas import AnalisisResponse, BoundingBox, ContextoCaja, ItemIdentificado
from src.services.inference import InferenceService


@pytest.fixture
def client():
    """TestClient para la aplicación FastAPI."""
    return TestClient(app)


@pytest.fixture
def mock_imagen():
    """Imagen de prueba como array NumPy (100x100 RGB)."""
    return np.zeros((100, 100, 3), dtype=np.uint8)


@pytest.fixture
def mock_yolo_result():
    """Resultado simulado de YOLO con 2 detecciones."""
    result = MagicMock()

    # Simular 2 boxes
    box1 = MagicMock()
    box1.xyxy = [MagicMock()]
    box1.xyxy[0].cpu.return_value.numpy.return_value = np.array([10, 20, 80, 60])
    box1.conf = [MagicMock()]
    box1.conf[0].cpu.return_value.numpy.return_value = np.float32(0.92)
    box1.cls = [MagicMock()]
    box1.cls[0].cpu.return_value.numpy.return_value = np.float32(1)  # PLACA

    box2 = MagicMock()
    box2.xyxy = [MagicMock()]
    box2.xyxy[0].cpu.return_value.numpy.return_value = np.array([50, 70, 65, 120])
    box2.conf = [MagicMock()]
    box2.conf[0].cpu.return_value.numpy.return_value = np.float32(0.88)
    box2.cls = [MagicMock()]
    box2.cls[0].cpu.return_value.numpy.return_value = np.float32(2)  # TORNILLO

    # Use MagicMock for boxes to allow iteration and len
    boxes = MagicMock()
    boxes.__len__ = MagicMock(return_value=2)
    boxes.__iter__ = MagicMock(return_value=iter([box1, box2]))
    boxes.__getitem__ = MagicMock(side_effect=[box1, box2])
    result.boxes = boxes

    return [result]


class TestHealthCheck:
    """Tests para el endpoint GET /health."""

    def test_health_returns_ok(self, client):
        response = client.get("/health")
        assert response.status_code == 200
        data = response.json()
        assert data["status"] == "ok"
        assert data["service"] == "ia-service"
        assert "model_loaded" in data
        assert "model_version" in data


class TestInferenceService:
    """Tests para el servicio de inferencia."""

    def test_inference_service_init(self):
        """Verifica que el servicio se inicializa correctamente."""
        service = InferenceService(model_path="yolov8n.pt")
        assert service.model_version == "yolov8n-base"
        assert not service.is_model_loaded()

    @patch("src.services.inference.YOLO")
    def test_model_lazy_loading(self, mock_yolo_cls):
        """Verifica que el modelo se carga de forma lazy."""
        mock_model = MagicMock()
        mock_yolo_cls.return_value = mock_model

        service = InferenceService(model_path="yolov8n.pt")
        assert not service.is_model_loaded()

        # Acceder al modelo lo carga
        _ = service.model
        assert service.is_model_loaded()
        mock_yolo_cls.assert_called_once_with("yolov8n.pt")

    @patch("src.services.inference.YOLO")
    def test_analizar_con_resultados(self, mock_yolo_cls, mock_imagen, mock_yolo_result):
        """Verifica análisis con detecciones exitosas."""
        mock_model = MagicMock()
        mock_model.predict.return_value = mock_yolo_result
        mock_yolo_cls.return_value = mock_model

        service = InferenceService(model_path="yolov8n.pt")
        resultado = service.analizar(imagen=mock_imagen)

        assert isinstance(resultado, AnalisisResponse)
        assert len(resultado.items_identificados) == 2
        assert resultado.confianza_general > 0
        assert resultado.imagen_procesada is True

    @patch("src.services.inference.YOLO")
    def test_analizar_sin_detecciones(self, mock_yolo_cls, mock_imagen):
        """Verifica análisis cuando no se detectan items."""
        mock_model = MagicMock()
        empty_result = MagicMock()
        empty_result.boxes = None
        mock_model.predict.return_value = [empty_result]
        mock_yolo_cls.return_value = mock_model

        service = InferenceService(model_path="yolov8n.pt")
        resultado = service.analizar(imagen=mock_imagen)

        assert resultado.items_identificados == []
        assert resultado.confianza_general == 0.0
        assert resultado.cumple_umbral is False

    @patch("src.services.inference.YOLO")
    def test_confianza_general_promedio(self, mock_yolo_cls, mock_imagen, mock_yolo_result):
        """Verifica que la confianza general es el promedio de las individuales."""
        mock_model = MagicMock()
        mock_model.predict.return_value = mock_yolo_result
        mock_yolo_cls.return_value = mock_model

        service = InferenceService(model_path="yolov8n.pt")
        resultado = service.analizar(imagen=mock_imagen)

        # Promedio de 0.92 y 0.88 = 0.90
        expected_avg = round(float(np.mean([0.92, 0.88])), 4)
        assert resultado.confianza_general == expected_avg

    @patch("src.services.inference.YOLO")
    def test_cumple_umbral_true(self, mock_yolo_cls, mock_imagen, mock_yolo_result):
        """Verifica cumple_umbral=True cuando confianza >= 85%."""
        mock_model = MagicMock()
        mock_model.predict.return_value = mock_yolo_result
        mock_yolo_cls.return_value = mock_model

        service = InferenceService(model_path="yolov8n.pt")
        resultado = service.analizar(imagen=mock_imagen)

        # avg(0.92, 0.88) = 0.90 >= 0.85
        assert resultado.cumple_umbral is True

    @patch("src.services.inference.YOLO")
    def test_cumple_umbral_false(self, mock_yolo_cls, mock_imagen):
        """Verifica cumple_umbral=False cuando confianza < 85%."""
        mock_model = MagicMock()

        # Crear resultado con baja confianza
        result = MagicMock()
        box = MagicMock()
        box.xyxy = [MagicMock()]
        box.xyxy[0].cpu.return_value.numpy.return_value = np.array([10, 20, 50, 50])
        box.conf = [MagicMock()]
        box.conf[0].cpu.return_value.numpy.return_value = np.float32(0.50)
        box.cls = [MagicMock()]
        box.cls[0].cpu.return_value.numpy.return_value = np.float32(0)
        boxes = MagicMock()
        boxes.__len__ = MagicMock(return_value=1)
        boxes.__iter__ = MagicMock(return_value=iter([box]))
        result.boxes = boxes
        mock_model.predict.return_value = [result]
        mock_yolo_cls.return_value = mock_model

        service = InferenceService(model_path="yolov8n.pt")
        resultado = service.analizar(imagen=mock_imagen)

        # 0.50 < 0.85
        assert resultado.cumple_umbral is False

    def test_inferir_lateralidad_placa_horizontal(self):
        """Verifica que placa horizontal se clasifica como DERECHA."""
        service = InferenceService(model_path="yolov8n.pt")
        # width=70 > height=40 * 1.2 → DERECHA
        xyxy = np.array([10, 20, 80, 60])
        result = service._inferir_lateralidad(xyxy, "PLACA")
        assert result == "DERECHA"

    def test_inferir_lateralidad_placa_vertical(self):
        """Verifica que placa vertical se clasifica como IZQUIERDA."""
        service = InferenceService(model_path="yolov8n.pt")
        # width=15, height=50 > width * 1.2 → IZQUIERDA
        xyxy = np.array([50, 70, 65, 120])
        result = service._inferir_lateralidad(xyxy, "PLACA")
        assert result == "IZQUIERDA"

    def test_inferir_lateralidad_no_aplica_tornillo(self):
        """Verifica que lateralidad es None para tornillos."""
        service = InferenceService(model_path="yolov8n.pt")
        xyxy = np.array([10, 20, 50, 50])
        result = service._inferir_lateralidad(xyxy, "TORNILLO")
        assert result is None

    def test_inferir_medida_tornillo(self):
        """Verifica que la medida retorna rangos válidos para tornillos.
        
        La medición ahora usa el servicio de medición calibrada (ScrewMeasurementService)
        que estima longitud basándose en calibración por bounding box cuando no hay imagen.
        """
        service = InferenceService(model_path="yolov8n.pt")

        # Tornillo corto (bounding box pequeño)
        xyxy = np.array([10, 10, 30, 30])  # 20x20px
        result = service._inferir_medida(xyxy, "TORNILLO", None)
        assert result is not None
        assert "mm" in result

        # Tornillo medio
        xyxy = np.array([10, 10, 55, 20])  # 45x10px
        result = service._inferir_medida(xyxy, "TORNILLO", None)
        assert result is not None
        assert "mm" in result

        # Tornillo largo
        xyxy = np.array([10, 10, 80, 20])  # 70x10px
        result = service._inferir_medida(xyxy, "TORNILLO", None)
        assert result is not None
        assert "mm" in result

        # Tornillo extra largo
        xyxy = np.array([10, 10, 120, 20])  # 110x10px
        result = service._inferir_medida(xyxy, "TORNILLO", None)
        assert result is not None
        assert "mm" in result

        # Verificar que bounding boxes más grandes dan medidas más grandes
        xyxy_small = np.array([0, 0, 30, 10])
        xyxy_large = np.array([0, 0, 200, 10])
        result_small = service._inferir_medida(xyxy_small, "TORNILLO", None)
        result_large = service._inferir_medida(xyxy_large, "TORNILLO", None)
        # Los rangos deben ser monótonos (o iguales) con el tamaño
        valid_ranges_order = ["6-12mm", "13-20mm", "21-40mm", "42-80mm"]
        # Al menos no debe ser menor
        if result_small in valid_ranges_order and result_large in valid_ranges_order:
            assert valid_ranges_order.index(result_small) <= valid_ranges_order.index(result_large)

    def test_inferir_medida_no_aplica_placa(self):
        """Verifica que medida es None para placas."""
        service = InferenceService(model_path="yolov8n.pt")
        xyxy = np.array([10, 10, 80, 50])
        assert service._inferir_medida(xyxy, "PLACA", None) is None


class TestAnalizarEndpoint:
    """Tests para el endpoint POST /ia/analizar."""

    @patch("src.routes.analizar.get_inference_service")
    @patch("src.routes.analizar._descargar_imagen")
    def test_analizar_exitoso(self, mock_descargar, mock_get_service, client, mock_imagen):
        """Verifica endpoint /ia/analizar con respuesta exitosa."""
        mock_descargar.return_value = mock_imagen

        mock_service = MagicMock()
        mock_service.analizar.return_value = AnalisisResponse(
            items_identificados=[
                ItemIdentificado(
                    item_id="det_000_placa",
                    tipo="PLACA",
                    confianza=0.92,
                    bounding_box=BoundingBox(x_min=10, y_min=20, x_max=80, y_max=60),
                    lateralidad="DERECHA",
                    medida=None,
                )
            ],
            confianza_general=0.92,
            cumple_umbral=True,
            modelo_version="yolov8n-base",
            imagen_procesada=True,
        )
        mock_get_service.return_value = mock_service

        response = client.post(
            "/ia/analizar",
            json={
                "imagen_url": "https://s3.example.com/imagen.jpg",
                "caja_id": "caja-001",
                "contexto": {
                    "items_esperados": [{"tipo": "PLACA", "cantidad": 5}],
                    "tipo_caja": "EVOS_MINI",
                    "punto_control": "BODEGA_SALIDA",
                },
            },
        )

        assert response.status_code == 200
        data = response.json()
        assert data["confianza_general"] == 0.92
        assert data["cumple_umbral"] is True
        assert len(data["items_identificados"]) == 1
        assert data["items_identificados"][0]["tipo"] == "PLACA"

    @patch("src.routes.analizar._descargar_imagen")
    def test_analizar_imagen_invalida(self, mock_descargar, client):
        """Verifica error cuando la imagen no es válida."""
        from fastapi import HTTPException

        mock_descargar.side_effect = HTTPException(
            status_code=400, detail="La imagen descargada no es válida"
        )

        response = client.post(
            "/ia/analizar",
            json={
                "imagen_url": "https://s3.example.com/invalid.jpg",
                "caja_id": "caja-001",
            },
        )

        assert response.status_code == 400

    def test_analizar_request_invalido(self, client):
        """Verifica validación de request: caja_id es requerido."""
        response = client.post(
            "/ia/analizar",
            json={
                "imagen_url": "https://s3.example.com/imagen.jpg",
                # falta caja_id
            },
        )

        assert response.status_code == 422

    def test_analizar_sin_imagen_url(self, client):
        """Verifica validación: imagen_url es requerido."""
        response = client.post(
            "/ia/analizar",
            json={
                "caja_id": "caja-001",
                # falta imagen_url
            },
        )

        assert response.status_code == 422


class TestSchemas:
    """Tests de validación de esquemas Pydantic."""

    def test_item_identificado_confianza_range(self):
        """Verifica que confianza solo acepta valores entre 0 y 1."""
        # Valor válido
        item = ItemIdentificado(
            item_id="test",
            tipo="PLACA",
            confianza=0.95,
            bounding_box=BoundingBox(x_min=0, y_min=0, x_max=100, y_max=100),
        )
        assert item.confianza == 0.95

    def test_item_identificado_confianza_invalida(self):
        """Verifica que confianza > 1.0 es rechazada."""
        from pydantic import ValidationError

        with pytest.raises(ValidationError):
            ItemIdentificado(
                item_id="test",
                tipo="PLACA",
                confianza=1.5,
                bounding_box=BoundingBox(x_min=0, y_min=0, x_max=100, y_max=100),
            )

    def test_contexto_caja_defaults(self):
        """Verifica valores por defecto de ContextoCaja."""
        ctx = ContextoCaja()
        assert ctx.items_esperados == []
        assert ctx.tipo_caja is None
        assert ctx.punto_control is None

    def test_analisis_response_completo(self):
        """Verifica creación de AnalisisResponse completo."""
        resp = AnalisisResponse(
            items_identificados=[],
            confianza_general=0.0,
            cumple_umbral=False,
            modelo_version="yolov8n-base",
            imagen_procesada=True,
        )
        assert resp.confianza_general == 0.0
        assert resp.cumple_umbral is False
