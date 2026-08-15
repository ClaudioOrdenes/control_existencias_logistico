"""
Tests para el evaluador de confianza y lógica de reintentos.

Validates: Requirements 4.3, 4.4, 4.5, 11.1
"""

import pytest
from fastapi.testclient import TestClient

from src.main import app
from src.schemas import AnalisisResponse, BoundingBox, ItemIdentificado
from src.services.confidence_evaluator import (
    ConfidenceEvaluator,
    EvaluacionConfianza,
    Recomendacion,
)


@pytest.fixture
def client():
    """TestClient para la aplicación FastAPI."""
    return TestClient(app)


@pytest.fixture
def evaluator():
    """Instancia del evaluador de confianza."""
    return ConfidenceEvaluator()


def _make_items(tipos_confianzas: list[tuple[str, float]]) -> list[ItemIdentificado]:
    """Helper para crear items identificados con tipos y confianzas específicos."""
    items = []
    for i, (tipo, conf) in enumerate(tipos_confianzas):
        items.append(
            ItemIdentificado(
                item_id=f"det_{i:03d}_{tipo.lower()}",
                tipo=tipo,
                confianza=conf,
                bounding_box=BoundingBox(x_min=10, y_min=10, x_max=50, y_max=50),
                lateralidad=None,
                medida=None,
            )
        )
    return items


def _make_resultado(confianza_general: float, items: list[ItemIdentificado] | None = None) -> AnalisisResponse:
    """Helper para crear un AnalisisResponse con confianza dada."""
    if items is None:
        items = _make_items([("PLACA", confianza_general)])
    return AnalisisResponse(
        items_identificados=items,
        confianza_general=confianza_general,
        cumple_umbral=confianza_general >= 0.85,
        modelo_version="yolov8n-base",
        imagen_procesada=True,
    )


class TestConfidenceEvaluatorLogic:
    """Tests para la lógica del evaluador de confianza."""

    def test_confianza_alta_acepta(self, evaluator):
        """Si confianza >= 85%, la recomendación es ACEPTAR."""
        resultado = _make_resultado(0.90)
        evaluacion = evaluator.evaluate(resultado, intento=1, max_intentos=3)

        assert evaluacion.confianza_general == 0.90
        assert evaluacion.cumple_umbral is True
        assert evaluacion.recomendacion == Recomendacion.ACEPTAR
        assert evaluacion.angulo_recomendado is None

    def test_confianza_exacta_umbral_acepta(self, evaluator):
        """Si confianza == 85% exacto, la recomendación es ACEPTAR."""
        resultado = _make_resultado(0.85)
        evaluacion = evaluator.evaluate(resultado, intento=1, max_intentos=3)

        assert evaluacion.cumple_umbral is True
        assert evaluacion.recomendacion == Recomendacion.ACEPTAR

    def test_confianza_baja_intento_1_nueva_foto(self, evaluator):
        """Si confianza < 85% e intento 1 de 3, recomienda NUEVA_FOTO."""
        resultado = _make_resultado(0.70)
        evaluacion = evaluator.evaluate(resultado, intento=1, max_intentos=3)

        assert evaluacion.cumple_umbral is False
        assert evaluacion.recomendacion == Recomendacion.NUEVA_FOTO
        assert evaluacion.angulo_recomendado is not None
        assert evaluacion.intentos_restantes == 2

    def test_confianza_baja_intento_2_nueva_foto(self, evaluator):
        """Si confianza < 85% e intento 2 de 3, recomienda NUEVA_FOTO."""
        resultado = _make_resultado(0.75)
        evaluacion = evaluator.evaluate(resultado, intento=2, max_intentos=3)

        assert evaluacion.recomendacion == Recomendacion.NUEVA_FOTO
        assert evaluacion.intentos_restantes == 1

    def test_confianza_baja_intento_3_revision_manual(self, evaluator):
        """Si confianza < 85% e intento 3 de 3 (máximo), recomienda REVISION_MANUAL."""
        resultado = _make_resultado(0.60)
        evaluacion = evaluator.evaluate(resultado, intento=3, max_intentos=3)

        assert evaluacion.cumple_umbral is False
        assert evaluacion.recomendacion == Recomendacion.REVISION_MANUAL
        assert evaluacion.angulo_recomendado is None
        assert evaluacion.intentos_restantes == 0

    def test_confianza_alta_en_ultimo_intento_acepta(self, evaluator):
        """Si confianza >= 85% en el último intento, aún se acepta."""
        resultado = _make_resultado(0.92)
        evaluacion = evaluator.evaluate(resultado, intento=3, max_intentos=3)

        assert evaluacion.recomendacion == Recomendacion.ACEPTAR
        assert evaluacion.intentos_restantes == 0

    def test_intentos_restantes_correctos(self, evaluator):
        """Verifica que intentos_restantes = max_intentos - intento."""
        resultado = _make_resultado(0.90)

        eval1 = evaluator.evaluate(resultado, intento=1, max_intentos=3)
        assert eval1.intentos_restantes == 2

        eval2 = evaluator.evaluate(resultado, intento=2, max_intentos=3)
        assert eval2.intentos_restantes == 1

        eval3 = evaluator.evaluate(resultado, intento=3, max_intentos=3)
        assert eval3.intentos_restantes == 0

    def test_intento_actual_se_registra(self, evaluator):
        """Verifica que intento_actual refleja el intento proporcionado."""
        resultado = _make_resultado(0.50)

        for intento in [1, 2, 3]:
            evaluacion = evaluator.evaluate(resultado, intento=intento, max_intentos=3)
            assert evaluacion.intento_actual == intento


class TestConfidenceEvaluatorValidation:
    """Tests de validación de parámetros."""

    def test_intento_cero_invalido(self, evaluator):
        """Intento 0 debe lanzar ValueError."""
        resultado = _make_resultado(0.90)
        with pytest.raises(ValueError, match="intento debe ser >= 1"):
            evaluator.evaluate(resultado, intento=0, max_intentos=3)

    def test_intento_negativo_invalido(self, evaluator):
        """Intento negativo debe lanzar ValueError."""
        resultado = _make_resultado(0.90)
        with pytest.raises(ValueError, match="intento debe ser >= 1"):
            evaluator.evaluate(resultado, intento=-1, max_intentos=3)

    def test_max_intentos_cero_invalido(self, evaluator):
        """max_intentos 0 debe lanzar ValueError."""
        resultado = _make_resultado(0.90)
        with pytest.raises(ValueError, match="max_intentos debe ser >= 1"):
            evaluator.evaluate(resultado, intento=1, max_intentos=0)

    def test_max_intentos_uno_valido(self, evaluator):
        """max_intentos 1 es válido — un solo intento permitido."""
        resultado = _make_resultado(0.50)
        evaluacion = evaluator.evaluate(resultado, intento=1, max_intentos=1)

        # Intento 1 de 1, confianza baja → REVISION_MANUAL (no quedan reintentos)
        assert evaluacion.recomendacion == Recomendacion.REVISION_MANUAL
        assert evaluacion.intentos_restantes == 0


class TestAnguloRecomendado:
    """Tests para la lógica de recomendación de ángulo."""

    def test_placas_baja_confianza_recomienda_superior(self, evaluator):
        """Si hay placas con baja confianza, recomienda ángulo 'superior'."""
        items = _make_items([("PLACA", 0.60), ("INSTRUMENTO", 0.90)])
        resultado = _make_resultado(0.75, items)

        evaluacion = evaluator.evaluate(resultado, intento=1, max_intentos=3)
        assert evaluacion.angulo_recomendado == "superior"

    def test_tornillos_baja_confianza_recomienda_lateral(self, evaluator):
        """Si hay tornillos con baja confianza, recomienda ángulo 'lateral'."""
        items = _make_items([("TORNILLO", 0.50), ("INSTRUMENTO", 0.90)])
        resultado = _make_resultado(0.70, items)

        evaluacion = evaluator.evaluate(resultado, intento=1, max_intentos=3)
        assert evaluacion.angulo_recomendado == "lateral"

    def test_placas_y_tornillos_bajos_recomienda_ambos(self, evaluator):
        """Si placas y tornillos tienen baja confianza, recomienda 'superior_y_lateral'."""
        items = _make_items([("PLACA", 0.60), ("TORNILLO", 0.50)])
        resultado = _make_resultado(0.55, items)

        evaluacion = evaluator.evaluate(resultado, intento=1, max_intentos=3)
        assert evaluacion.angulo_recomendado == "superior_y_lateral"

    def test_implantes_baja_confianza_recomienda_superior(self, evaluator):
        """Si hay implantes con baja confianza (se trata como placas), recomienda 'superior'."""
        items = _make_items([("IMPLANTE", 0.60), ("INSTRUMENTO", 0.90)])
        resultado = _make_resultado(0.75, items)

        evaluacion = evaluator.evaluate(resultado, intento=1, max_intentos=3)
        assert evaluacion.angulo_recomendado == "superior"

    def test_sin_items_recomienda_superior(self, evaluator):
        """Sin items identificados, recomienda 'superior' por defecto."""
        resultado = _make_resultado(0.0, items=[])

        evaluacion = evaluator.evaluate(resultado, intento=1, max_intentos=3)
        assert evaluacion.angulo_recomendado == "superior"

    def test_todos_items_alta_confianza_recomienda_superior(self, evaluator):
        """Si todos los items individualmente están bien, recomienda 'superior'."""
        items = _make_items([("PLACA", 0.90), ("TORNILLO", 0.88)])
        # Forzar confianza general baja (caso edge)
        resultado = AnalisisResponse(
            items_identificados=items,
            confianza_general=0.80,
            cumple_umbral=False,
            modelo_version="yolov8n-base",
            imagen_procesada=True,
        )

        evaluacion = evaluator.evaluate(resultado, intento=1, max_intentos=3)
        assert evaluacion.angulo_recomendado == "superior"


class TestEvaluarConfianzaEndpoint:
    """Tests para el endpoint POST /ia/evaluar-confianza."""

    def test_evaluar_confianza_alta(self, client):
        """Endpoint retorna ACEPTAR cuando confianza >= 85%."""
        response = client.post(
            "/ia/evaluar-confianza",
            json={
                "resultado": {
                    "items_identificados": [
                        {
                            "item_id": "det_000_placa",
                            "tipo": "PLACA",
                            "confianza": 0.92,
                            "bounding_box": {"x_min": 10, "y_min": 20, "x_max": 80, "y_max": 60},
                            "lateralidad": "DERECHA",
                            "medida": None,
                        }
                    ],
                    "confianza_general": 0.92,
                    "cumple_umbral": True,
                    "modelo_version": "yolov8n-base",
                    "imagen_procesada": True,
                },
                "intento": 1,
                "max_intentos": 3,
            },
        )

        assert response.status_code == 200
        data = response.json()
        assert data["recomendacion"] == "ACEPTAR"
        assert data["cumple_umbral"] is True
        assert data["angulo_recomendado"] is None
        assert data["intentos_restantes"] == 2

    def test_evaluar_confianza_baja_primera_vez(self, client):
        """Endpoint retorna NUEVA_FOTO cuando confianza < 85% y quedan intentos."""
        response = client.post(
            "/ia/evaluar-confianza",
            json={
                "resultado": {
                    "items_identificados": [
                        {
                            "item_id": "det_000_tornillo",
                            "tipo": "TORNILLO",
                            "confianza": 0.60,
                            "bounding_box": {"x_min": 10, "y_min": 20, "x_max": 30, "y_max": 40},
                            "lateralidad": None,
                            "medida": "13-20mm",
                        }
                    ],
                    "confianza_general": 0.60,
                    "cumple_umbral": False,
                    "modelo_version": "yolov8n-base",
                    "imagen_procesada": True,
                },
                "intento": 1,
                "max_intentos": 3,
            },
        )

        assert response.status_code == 200
        data = response.json()
        assert data["recomendacion"] == "NUEVA_FOTO"
        assert data["cumple_umbral"] is False
        assert data["angulo_recomendado"] == "lateral"
        assert data["intentos_restantes"] == 2

    def test_evaluar_confianza_baja_ultimo_intento(self, client):
        """Endpoint retorna REVISION_MANUAL cuando confianza < 85% y no quedan intentos."""
        response = client.post(
            "/ia/evaluar-confianza",
            json={
                "resultado": {
                    "items_identificados": [
                        {
                            "item_id": "det_000_placa",
                            "tipo": "PLACA",
                            "confianza": 0.70,
                            "bounding_box": {"x_min": 10, "y_min": 20, "x_max": 80, "y_max": 60},
                            "lateralidad": None,
                            "medida": None,
                        }
                    ],
                    "confianza_general": 0.70,
                    "cumple_umbral": False,
                    "modelo_version": "yolov8n-base",
                    "imagen_procesada": True,
                },
                "intento": 3,
                "max_intentos": 3,
            },
        )

        assert response.status_code == 200
        data = response.json()
        assert data["recomendacion"] == "REVISION_MANUAL"
        assert data["cumple_umbral"] is False
        assert data["angulo_recomendado"] is None
        assert data["intentos_restantes"] == 0

    def test_evaluar_confianza_request_invalido_sin_intento(self, client):
        """Valida que el request requiere campo intento."""
        response = client.post(
            "/ia/evaluar-confianza",
            json={
                "resultado": {
                    "items_identificados": [],
                    "confianza_general": 0.50,
                    "cumple_umbral": False,
                    "modelo_version": "yolov8n-base",
                    "imagen_procesada": True,
                },
                # falta intento
            },
        )

        assert response.status_code == 422

    def test_evaluar_confianza_intento_cero_invalido(self, client):
        """Valida que intento=0 es rechazado por validación Pydantic."""
        response = client.post(
            "/ia/evaluar-confianza",
            json={
                "resultado": {
                    "items_identificados": [],
                    "confianza_general": 0.50,
                    "cumple_umbral": False,
                    "modelo_version": "yolov8n-base",
                    "imagen_procesada": True,
                },
                "intento": 0,
                "max_intentos": 3,
            },
        )

        assert response.status_code == 422

    def test_evaluar_confianza_max_intentos_default(self, client):
        """Verifica que max_intentos tiene un valor por defecto de 3."""
        response = client.post(
            "/ia/evaluar-confianza",
            json={
                "resultado": {
                    "items_identificados": [],
                    "confianza_general": 0.50,
                    "cumple_umbral": False,
                    "modelo_version": "yolov8n-base",
                    "imagen_procesada": True,
                },
                "intento": 1,
                # No se envía max_intentos, debe usar default 3
            },
        )

        assert response.status_code == 200
        data = response.json()
        assert data["intentos_restantes"] == 2  # 3 - 1 = 2
