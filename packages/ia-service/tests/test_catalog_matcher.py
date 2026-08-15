"""
Tests para el servicio de catalog matching y el endpoint POST /ia/identificar.

Verifica que items detectados por IA se vinculan correctamente con el catálogo
maestro de la caja basándose en tipo, lateralidad y medida.
"""

import pytest
from fastapi.testclient import TestClient

from src.main import app
from src.schemas import (
    BoundingBox,
    ContextoCaja,
    IdentificarResponse,
    ItemIdentificado,
    ItemMatchResult,
)
from src.services.catalog_matcher import CatalogMatcher, MatchResult


@pytest.fixture
def client():
    """TestClient para la aplicación FastAPI."""
    return TestClient(app)


@pytest.fixture
def matcher():
    """Instancia de CatalogMatcher para tests unitarios."""
    return CatalogMatcher()


@pytest.fixture
def items_detectados_basico():
    """Items detectados de ejemplo: una placa y un tornillo."""
    return [
        ItemIdentificado(
            item_id="det_000_placa",
            tipo="PLACA",
            confianza=0.92,
            bounding_box=BoundingBox(x_min=10, y_min=20, x_max=80, y_max=60),
            lateralidad="DERECHA",
            medida=None,
        ),
        ItemIdentificado(
            item_id="det_001_tornillo",
            tipo="TORNILLO",
            confianza=0.88,
            bounding_box=BoundingBox(x_min=50, y_min=70, x_max=65, y_max=120),
            lateralidad=None,
            medida="13-20mm",
        ),
    ]


@pytest.fixture
def catalogo_basico():
    """Catálogo maestro con items esperados que coinciden con los detectados."""
    return [
        {
            "item_id": "cat_placa_001",
            "tipo": "PLACA",
            "lateralidad": "DERECHA",
            "medida": None,
        },
        {
            "item_id": "cat_tornillo_001",
            "tipo": "TORNILLO",
            "lateralidad": None,
            "medida": "14mm",
        },
        {
            "item_id": "cat_instrumento_001",
            "tipo": "INSTRUMENTO",
            "lateralidad": None,
            "medida": None,
        },
    ]


class TestCatalogMatcherUnit:
    """Tests unitarios del CatalogMatcher."""

    def test_match_tipo_coincidente(self, matcher):
        """Verifica que items con tipo coincidente hacen match."""
        items = [
            ItemIdentificado(
                item_id="det_000_placa",
                tipo="PLACA",
                confianza=0.90,
                bounding_box=BoundingBox(x_min=10, y_min=20, x_max=80, y_max=60),
                lateralidad=None,
                medida=None,
            )
        ]
        contexto = ContextoCaja(
            items_esperados=[{"item_id": "cat_001", "tipo": "PLACA", "lateralidad": None, "medida": None}]
        )

        resultados = matcher.match_items(items, contexto)

        assert len(resultados) == 1
        assert resultados[0].matched is True
        assert resultados[0].catalog_item_id == "cat_001"

    def test_match_tipo_no_coincidente(self, matcher):
        """Verifica que items con tipo diferente no hacen match."""
        items = [
            ItemIdentificado(
                item_id="det_000_placa",
                tipo="PLACA",
                confianza=0.90,
                bounding_box=BoundingBox(x_min=10, y_min=20, x_max=80, y_max=60),
                lateralidad=None,
                medida=None,
            )
        ]
        contexto = ContextoCaja(
            items_esperados=[{"item_id": "cat_001", "tipo": "TORNILLO", "lateralidad": None, "medida": None}]
        )

        resultados = matcher.match_items(items, contexto)

        assert len(resultados) == 1
        assert resultados[0].matched is False

    def test_match_con_lateralidad_coincidente(self, matcher):
        """Verifica match cuando tipo y lateralidad coinciden."""
        items = [
            ItemIdentificado(
                item_id="det_000_placa",
                tipo="PLACA",
                confianza=0.90,
                bounding_box=BoundingBox(x_min=10, y_min=20, x_max=80, y_max=60),
                lateralidad="DERECHA",
                medida=None,
            )
        ]
        contexto = ContextoCaja(
            items_esperados=[
                {"item_id": "cat_001", "tipo": "PLACA", "lateralidad": "DERECHA", "medida": None},
            ]
        )

        resultados = matcher.match_items(items, contexto)

        assert resultados[0].matched is True
        assert resultados[0].match_confianza >= 0.75  # tipo(0.5) + lat(0.25)

    def test_match_con_lateralidad_diferente(self, matcher):
        """Verifica que lateralidad diferente reduce confianza de match."""
        items = [
            ItemIdentificado(
                item_id="det_000_placa",
                tipo="PLACA",
                confianza=0.90,
                bounding_box=BoundingBox(x_min=10, y_min=20, x_max=80, y_max=60),
                lateralidad="DERECHA",
                medida=None,
            )
        ]
        contexto = ContextoCaja(
            items_esperados=[
                {"item_id": "cat_001", "tipo": "PLACA", "lateralidad": "IZQUIERDA", "medida": None},
            ]
        )

        resultados = matcher.match_items(items, contexto)

        # Tipo coincide (0.5) + lateralidad no (0.0) + medida ambos None (0.25) = 0.75
        assert resultados[0].matched is True
        assert resultados[0].match_confianza == 0.75

    def test_match_tornillo_medida_en_rango(self, matcher):
        """Verifica match de tornillo cuando medida catálogo está en rango detectado."""
        items = [
            ItemIdentificado(
                item_id="det_000_tornillo",
                tipo="TORNILLO",
                confianza=0.88,
                bounding_box=BoundingBox(x_min=50, y_min=70, x_max=65, y_max=120),
                lateralidad=None,
                medida="13-20mm",
            )
        ]
        contexto = ContextoCaja(
            items_esperados=[
                {"item_id": "cat_torn_001", "tipo": "TORNILLO", "lateralidad": None, "medida": "14mm"},
            ]
        )

        resultados = matcher.match_items(items, contexto)

        assert resultados[0].matched is True
        assert resultados[0].catalog_item_id == "cat_torn_001"
        # tipo(0.5) + lat ambos None(0.25) + medida en rango(0.25) = 1.0
        assert resultados[0].match_confianza == 1.0

    def test_match_tornillo_medida_fuera_de_rango(self, matcher):
        """Verifica que tornillo con medida fuera de rango no hace match perfecto."""
        items = [
            ItemIdentificado(
                item_id="det_000_tornillo",
                tipo="TORNILLO",
                confianza=0.88,
                bounding_box=BoundingBox(x_min=50, y_min=70, x_max=65, y_max=120),
                lateralidad=None,
                medida="6-12mm",
            )
        ]
        contexto = ContextoCaja(
            items_esperados=[
                {"item_id": "cat_torn_001", "tipo": "TORNILLO", "lateralidad": None, "medida": "30mm"},
            ]
        )

        resultados = matcher.match_items(items, contexto)

        # tipo(0.5) + lat(0.25) + medida fuera de rango(0.0) = 0.75
        assert resultados[0].matched is True
        assert resultados[0].match_confianza == 0.75

    def test_match_catalogo_vacio(self, matcher):
        """Verifica que catálogo vacío no produce matches."""
        items = [
            ItemIdentificado(
                item_id="det_000_placa",
                tipo="PLACA",
                confianza=0.90,
                bounding_box=BoundingBox(x_min=10, y_min=20, x_max=80, y_max=60),
                lateralidad=None,
                medida=None,
            )
        ]
        contexto = ContextoCaja(items_esperados=[])

        resultados = matcher.match_items(items, contexto)

        assert len(resultados) == 1
        assert resultados[0].matched is False
        assert "Catálogo vacío" in resultados[0].motivo_no_match

    def test_match_asignacion_uno_a_uno(self, matcher):
        """Verifica que cada item del catálogo se asigna solo una vez."""
        # Dos placas detectadas, pero solo una placa en catálogo
        items = [
            ItemIdentificado(
                item_id="det_000_placa",
                tipo="PLACA",
                confianza=0.92,
                bounding_box=BoundingBox(x_min=10, y_min=20, x_max=80, y_max=60),
                lateralidad="DERECHA",
                medida=None,
            ),
            ItemIdentificado(
                item_id="det_001_placa",
                tipo="PLACA",
                confianza=0.85,
                bounding_box=BoundingBox(x_min=100, y_min=20, x_max=170, y_max=60),
                lateralidad="DERECHA",
                medida=None,
            ),
        ]
        contexto = ContextoCaja(
            items_esperados=[
                {"item_id": "cat_placa_001", "tipo": "PLACA", "lateralidad": "DERECHA", "medida": None},
            ]
        )

        resultados = matcher.match_items(items, contexto)

        matched_ids = [r.catalog_item_id for r in resultados if r.matched]
        assert len(matched_ids) == 1
        assert matched_ids[0] == "cat_placa_001"
        # Segunda placa no tiene match
        assert any(not r.matched for r in resultados)

    def test_match_multiple_items_correctos(self, matcher, items_detectados_basico, catalogo_basico):
        """Verifica matching correcto con múltiples items."""
        contexto = ContextoCaja(items_esperados=catalogo_basico)

        resultados = matcher.match_items(items_detectados_basico, contexto)

        assert len(resultados) == 2
        # La placa debe hacer match con cat_placa_001
        placa_result = next(r for r in resultados if r.item_detectado.tipo == "PLACA")
        assert placa_result.matched is True
        assert placa_result.catalog_item_id == "cat_placa_001"

        # El tornillo debe hacer match con cat_tornillo_001
        tornillo_result = next(r for r in resultados if r.item_detectado.tipo == "TORNILLO")
        assert tornillo_result.matched is True
        assert tornillo_result.catalog_item_id == "cat_tornillo_001"

    def test_match_items_detectados_vacio(self, matcher):
        """Verifica que lista vacía de items detectados retorna vacío."""
        contexto = ContextoCaja(
            items_esperados=[{"item_id": "cat_001", "tipo": "PLACA"}]
        )

        resultados = matcher.match_items([], contexto)

        assert resultados == []

    def test_match_medida_adyacente_score_parcial(self, matcher):
        """Verifica score parcial cuando medida está en rango adyacente (tolerancia ±2mm)."""
        items = [
            ItemIdentificado(
                item_id="det_000_tornillo",
                tipo="TORNILLO",
                confianza=0.88,
                bounding_box=BoundingBox(x_min=50, y_min=70, x_max=65, y_max=120),
                lateralidad=None,
                medida="13-20mm",
            )
        ]
        # 12mm está a 1mm del rango 13-20mm (dentro de tolerancia ±2mm)
        contexto = ContextoCaja(
            items_esperados=[
                {"item_id": "cat_torn_001", "tipo": "TORNILLO", "lateralidad": None, "medida": "12mm"},
            ]
        )

        resultados = matcher.match_items(items, contexto)

        # tipo(0.5) + lat(0.25) + medida adyacente(0.125) = 0.875
        assert resultados[0].matched is True
        assert resultados[0].match_confianza > 0.8


class TestScoreMethods:
    """Tests para los métodos de cálculo de score del CatalogMatcher."""

    def test_score_tipo_match(self, matcher):
        assert matcher._score_tipo("PLACA", "PLACA") == 1.0

    def test_score_tipo_case_insensitive(self, matcher):
        assert matcher._score_tipo("placa", "PLACA") == 1.0

    def test_score_tipo_no_match(self, matcher):
        assert matcher._score_tipo("PLACA", "TORNILLO") == 0.0

    def test_score_tipo_catalogo_vacio(self, matcher):
        assert matcher._score_tipo("PLACA", "") == 0.0

    def test_score_lateralidad_ambos_none(self, matcher):
        assert matcher._score_lateralidad(None, None) == 1.0

    def test_score_lateralidad_match(self, matcher):
        assert matcher._score_lateralidad("DERECHA", "DERECHA") == 1.0

    def test_score_lateralidad_no_match(self, matcher):
        assert matcher._score_lateralidad("DERECHA", "IZQUIERDA") == 0.0

    def test_score_lateralidad_uno_none(self, matcher):
        assert matcher._score_lateralidad("DERECHA", None) == 0.5
        assert matcher._score_lateralidad(None, "IZQUIERDA") == 0.5

    def test_score_medida_ambos_none(self, matcher):
        assert matcher._score_medida(None, None) == 1.0

    def test_score_medida_uno_none(self, matcher):
        assert matcher._score_medida("13-20mm", None) == 0.5
        assert matcher._score_medida(None, "14mm") == 0.5

    def test_score_medida_en_rango(self, matcher):
        assert matcher._score_medida("13-20mm", "14mm") == 1.0
        assert matcher._score_medida("6-12mm", "8mm") == 1.0
        assert matcher._score_medida("21-40mm", "30mm") == 1.0
        assert matcher._score_medida("42-80mm", "60mm") == 1.0

    def test_score_medida_fuera_rango(self, matcher):
        # 30mm no está en rango 6-12mm ni adyacente
        assert matcher._score_medida("6-12mm", "30mm") == 0.0

    def test_score_medida_adyacente(self, matcher):
        # 12mm está a 1mm del rango 13-20mm → adyacente (tolerancia 2mm)
        assert matcher._score_medida("13-20mm", "12mm") == 0.5

    def test_parsear_medida_valida(self, matcher):
        assert matcher._parsear_medida_mm("14mm") == 14.0
        assert matcher._parsear_medida_mm("2.7mm") == 2.7
        assert matcher._parsear_medida_mm("80mm") == 80.0

    def test_parsear_medida_invalida(self, matcher):
        assert matcher._parsear_medida_mm("") is None
        assert matcher._parsear_medida_mm("abc") is None

    def test_parsear_medida_none(self, matcher):
        assert matcher._parsear_medida_mm(None) is None


class TestIdentificarEndpoint:
    """Tests para el endpoint POST /ia/identificar."""

    def test_identificar_exitoso(self, client):
        """Verifica el endpoint con datos válidos."""
        response = client.post(
            "/ia/identificar",
            json={
                "items_detectados": [
                    {
                        "item_id": "det_000_placa",
                        "tipo": "PLACA",
                        "confianza": 0.92,
                        "bounding_box": {"x_min": 10, "y_min": 20, "x_max": 80, "y_max": 60},
                        "lateralidad": "DERECHA",
                        "medida": None,
                    }
                ],
                "contexto": {
                    "items_esperados": [
                        {"item_id": "cat_001", "tipo": "PLACA", "lateralidad": "DERECHA", "medida": None}
                    ],
                    "tipo_caja": "EVOS_MINI",
                    "punto_control": "BODEGA_SALIDA",
                },
            },
        )

        assert response.status_code == 200
        data = response.json()
        assert data["total_detectados"] == 1
        assert data["total_matched"] == 1
        assert data["cobertura"] == 1.0
        assert data["items_matched"][0]["matched"] is True
        assert data["items_matched"][0]["catalog_item_id"] == "cat_001"

    def test_identificar_sin_match(self, client):
        """Verifica el endpoint cuando no hay match posible."""
        response = client.post(
            "/ia/identificar",
            json={
                "items_detectados": [
                    {
                        "item_id": "det_000_placa",
                        "tipo": "PLACA",
                        "confianza": 0.92,
                        "bounding_box": {"x_min": 10, "y_min": 20, "x_max": 80, "y_max": 60},
                        "lateralidad": "DERECHA",
                        "medida": None,
                    }
                ],
                "contexto": {
                    "items_esperados": [
                        {"item_id": "cat_001", "tipo": "TORNILLO", "lateralidad": None, "medida": "14mm"}
                    ],
                },
            },
        )

        assert response.status_code == 200
        data = response.json()
        assert data["total_matched"] == 0
        assert data["cobertura"] == 0.0
        assert data["items_matched"][0]["matched"] is False

    def test_identificar_catalogo_vacio(self, client):
        """Verifica el endpoint con catálogo vacío."""
        response = client.post(
            "/ia/identificar",
            json={
                "items_detectados": [
                    {
                        "item_id": "det_000_placa",
                        "tipo": "PLACA",
                        "confianza": 0.92,
                        "bounding_box": {"x_min": 10, "y_min": 20, "x_max": 80, "y_max": 60},
                    }
                ],
                "contexto": {"items_esperados": []},
            },
        )

        assert response.status_code == 200
        data = response.json()
        assert data["total_matched"] == 0
        assert data["items_matched"][0]["motivo_no_match"] is not None

    def test_identificar_items_vacios(self, client):
        """Verifica el endpoint con lista de items vacía."""
        response = client.post(
            "/ia/identificar",
            json={
                "items_detectados": [],
                "contexto": {
                    "items_esperados": [
                        {"item_id": "cat_001", "tipo": "PLACA"}
                    ],
                },
            },
        )

        assert response.status_code == 200
        data = response.json()
        assert data["total_detectados"] == 0
        assert data["total_matched"] == 0
        assert data["cobertura"] == 0.0

    def test_identificar_multiple_items(self, client):
        """Verifica matching con múltiples items detectados y catálogo."""
        response = client.post(
            "/ia/identificar",
            json={
                "items_detectados": [
                    {
                        "item_id": "det_000_placa",
                        "tipo": "PLACA",
                        "confianza": 0.92,
                        "bounding_box": {"x_min": 10, "y_min": 20, "x_max": 80, "y_max": 60},
                        "lateralidad": "DERECHA",
                        "medida": None,
                    },
                    {
                        "item_id": "det_001_tornillo",
                        "tipo": "TORNILLO",
                        "confianza": 0.88,
                        "bounding_box": {"x_min": 50, "y_min": 70, "x_max": 65, "y_max": 120},
                        "lateralidad": None,
                        "medida": "13-20mm",
                    },
                    {
                        "item_id": "det_002_instrumento",
                        "tipo": "INSTRUMENTO",
                        "confianza": 0.95,
                        "bounding_box": {"x_min": 100, "y_min": 10, "x_max": 200, "y_max": 50},
                        "lateralidad": None,
                        "medida": None,
                    },
                ],
                "contexto": {
                    "items_esperados": [
                        {"item_id": "cat_placa_001", "tipo": "PLACA", "lateralidad": "DERECHA", "medida": None},
                        {"item_id": "cat_torn_001", "tipo": "TORNILLO", "lateralidad": None, "medida": "15mm"},
                        {"item_id": "cat_instr_001", "tipo": "INSTRUMENTO", "lateralidad": None, "medida": None},
                    ],
                    "tipo_caja": "EVOS_MINI",
                },
            },
        )

        assert response.status_code == 200
        data = response.json()
        assert data["total_detectados"] == 3
        assert data["total_matched"] == 3
        assert data["cobertura"] == 1.0

    def test_identificar_request_invalido_sin_items(self, client):
        """Verifica validación cuando falta items_detectados."""
        response = client.post(
            "/ia/identificar",
            json={
                "contexto": {"items_esperados": []},
            },
        )

        assert response.status_code == 422

    def test_identificar_request_invalido_sin_contexto(self, client):
        """Verifica validación cuando falta contexto."""
        response = client.post(
            "/ia/identificar",
            json={
                "items_detectados": [],
            },
        )

        assert response.status_code == 422
