"""
Tests para el servicio de comparación entre registros fotográficos (Task 6.6).

Verifica la lógica de comparación: matching por tipo + posición, detección
de faltantes, sobrantes, diferencias de lateralidad y medida.
"""

import pytest
from httpx import ASGITransport, AsyncClient

from src.schemas import BoundingBox, ItemIdentificado
from src.services.comparator import (
    ComparacionResult,
    DiscrepanciaDetectada,
    RecordComparator,
    TipoDiscrepancia,
)


# --- Helpers para crear items de prueba ---


def make_item(
    item_id: str = "item-1",
    tipo: str = "PLACA",
    confianza: float = 0.9,
    x_min: float = 0.1,
    y_min: float = 0.1,
    x_max: float = 0.2,
    y_max: float = 0.2,
    lateralidad: str | None = None,
    medida: str | None = None,
) -> ItemIdentificado:
    """Helper para crear un ItemIdentificado con valores por defecto."""
    return ItemIdentificado(
        item_id=item_id,
        tipo=tipo,
        confianza=confianza,
        bounding_box=BoundingBox(x_min=x_min, y_min=y_min, x_max=x_max, y_max=y_max),
        lateralidad=lateralidad,
        medida=medida,
    )


# --- Tests unitarios del RecordComparator ---


class TestRecordComparatorBasic:
    """Tests básicos del comparador."""

    def setup_method(self):
        self.comparator = RecordComparator()

    def test_registros_vacios_sin_discrepancia(self):
        """Dos listas vacías no producen discrepancias."""
        result = self.comparator.compare(referencia=[], actual=[])
        assert result.hay_discrepancia is False
        assert result.discrepancias == []

    def test_registros_identicos_sin_discrepancia(self):
        """Items idénticos en referencia y actual no producen discrepancias."""
        items = [
            make_item("placa-1", "PLACA", x_min=0.1, y_min=0.1, x_max=0.2, y_max=0.2),
            make_item("tornillo-1", "TORNILLO", x_min=0.3, y_min=0.3, x_max=0.4, y_max=0.4),
        ]
        result = self.comparator.compare(referencia=items, actual=items)
        assert result.hay_discrepancia is False
        assert result.discrepancias == []


class TestItemFaltante:
    """Tests para detección de items faltantes."""

    def setup_method(self):
        self.comparator = RecordComparator()

    def test_item_en_referencia_no_en_actual_es_faltante(self):
        """Un item en referencia que no está en actual genera ITEM_FALTANTE."""
        referencia = [
            make_item("placa-1", "PLACA", x_min=0.1, y_min=0.1, x_max=0.2, y_max=0.2),
        ]
        actual: list[ItemIdentificado] = []

        result = self.comparator.compare(referencia=referencia, actual=actual)

        assert result.hay_discrepancia is True
        assert len(result.discrepancias) == 1
        assert result.discrepancias[0].tipo == TipoDiscrepancia.ITEM_FALTANTE
        assert result.discrepancias[0].item_referencia == referencia[0]
        assert result.discrepancias[0].item_actual is None

    def test_multiples_faltantes(self):
        """Múltiples items ausentes generan múltiples ITEM_FALTANTE."""
        referencia = [
            make_item("placa-1", "PLACA", x_min=0.1, y_min=0.1, x_max=0.2, y_max=0.2),
            make_item("tornillo-1", "TORNILLO", x_min=0.3, y_min=0.3, x_max=0.4, y_max=0.4),
            make_item("inst-1", "INSTRUMENTO", x_min=0.5, y_min=0.5, x_max=0.6, y_max=0.6),
        ]
        actual: list[ItemIdentificado] = []

        result = self.comparator.compare(referencia=referencia, actual=actual)

        assert result.hay_discrepancia is True
        faltantes = [d for d in result.discrepancias if d.tipo == TipoDiscrepancia.ITEM_FALTANTE]
        assert len(faltantes) == 3


class TestItemSobrante:
    """Tests para detección de items sobrantes."""

    def setup_method(self):
        self.comparator = RecordComparator()

    def test_item_en_actual_no_en_referencia_es_sobrante(self):
        """Un item en actual que no está en referencia genera ITEM_SOBRANTE."""
        referencia: list[ItemIdentificado] = []
        actual = [
            make_item("placa-extra", "PLACA", x_min=0.1, y_min=0.1, x_max=0.2, y_max=0.2),
        ]

        result = self.comparator.compare(referencia=referencia, actual=actual)

        assert result.hay_discrepancia is True
        assert len(result.discrepancias) == 1
        assert result.discrepancias[0].tipo == TipoDiscrepancia.ITEM_SOBRANTE
        assert result.discrepancias[0].item_referencia is None
        assert result.discrepancias[0].item_actual == actual[0]

    def test_item_tipo_distinto_no_matchea_genera_sobrante_y_faltante(self):
        """Un item con tipo distinto no se empareja: genera faltante + sobrante."""
        referencia = [
            make_item("placa-1", "PLACA", x_min=0.1, y_min=0.1, x_max=0.2, y_max=0.2),
        ]
        actual = [
            make_item("tornillo-x", "TORNILLO", x_min=0.1, y_min=0.1, x_max=0.2, y_max=0.2),
        ]

        result = self.comparator.compare(referencia=referencia, actual=actual)

        assert result.hay_discrepancia is True
        tipos = {d.tipo for d in result.discrepancias}
        assert TipoDiscrepancia.ITEM_FALTANTE in tipos
        assert TipoDiscrepancia.ITEM_SOBRANTE in tipos


class TestLateralidadIncorrecta:
    """Tests para detección de lateralidad incorrecta."""

    def setup_method(self):
        self.comparator = RecordComparator()

    def test_lateralidad_diferente_genera_discrepancia(self):
        """Items matched con lateralidad distinta generan LATERALIDAD_INCORRECTA."""
        referencia = [
            make_item(
                "placa-1", "PLACA",
                x_min=0.1, y_min=0.1, x_max=0.2, y_max=0.2,
                lateralidad="DERECHA",
            ),
        ]
        actual = [
            make_item(
                "placa-1", "PLACA",
                x_min=0.1, y_min=0.1, x_max=0.2, y_max=0.2,
                lateralidad="IZQUIERDA",
            ),
        ]

        result = self.comparator.compare(referencia=referencia, actual=actual)

        assert result.hay_discrepancia is True
        assert len(result.discrepancias) == 1
        assert result.discrepancias[0].tipo == TipoDiscrepancia.LATERALIDAD_INCORRECTA

    def test_lateralidad_none_no_genera_discrepancia(self):
        """Si alguno de los items no tiene lateralidad, no se reporta discrepancia."""
        referencia = [
            make_item(
                "placa-1", "PLACA",
                x_min=0.1, y_min=0.1, x_max=0.2, y_max=0.2,
                lateralidad="DERECHA",
            ),
        ]
        actual = [
            make_item(
                "placa-1", "PLACA",
                x_min=0.1, y_min=0.1, x_max=0.2, y_max=0.2,
                lateralidad=None,
            ),
        ]

        result = self.comparator.compare(referencia=referencia, actual=actual)
        assert result.hay_discrepancia is False

    def test_lateralidad_case_insensitive(self):
        """La comparación de lateralidad es case-insensitive."""
        referencia = [
            make_item(
                "placa-1", "PLACA",
                x_min=0.1, y_min=0.1, x_max=0.2, y_max=0.2,
                lateralidad="derecha",
            ),
        ]
        actual = [
            make_item(
                "placa-1", "PLACA",
                x_min=0.1, y_min=0.1, x_max=0.2, y_max=0.2,
                lateralidad="DERECHA",
            ),
        ]

        result = self.comparator.compare(referencia=referencia, actual=actual)
        assert result.hay_discrepancia is False


class TestMedidaIncorrecta:
    """Tests para detección de medida incorrecta."""

    def setup_method(self):
        self.comparator = RecordComparator()

    def test_medida_diferente_genera_discrepancia(self):
        """Items matched con medida distinta generan MEDIDA_INCORRECTA."""
        referencia = [
            make_item(
                "tornillo-1", "TORNILLO",
                x_min=0.3, y_min=0.3, x_max=0.4, y_max=0.4,
                medida="14mm",
            ),
        ]
        actual = [
            make_item(
                "tornillo-1", "TORNILLO",
                x_min=0.3, y_min=0.3, x_max=0.4, y_max=0.4,
                medida="16mm",
            ),
        ]

        result = self.comparator.compare(referencia=referencia, actual=actual)

        assert result.hay_discrepancia is True
        assert len(result.discrepancias) == 1
        assert result.discrepancias[0].tipo == TipoDiscrepancia.MEDIDA_INCORRECTA

    def test_medida_none_no_genera_discrepancia(self):
        """Si alguno de los items no tiene medida, no se reporta discrepancia."""
        referencia = [
            make_item(
                "tornillo-1", "TORNILLO",
                x_min=0.3, y_min=0.3, x_max=0.4, y_max=0.4,
                medida="14mm",
            ),
        ]
        actual = [
            make_item(
                "tornillo-1", "TORNILLO",
                x_min=0.3, y_min=0.3, x_max=0.4, y_max=0.4,
                medida=None,
            ),
        ]

        result = self.comparator.compare(referencia=referencia, actual=actual)
        assert result.hay_discrepancia is False

    def test_medida_case_insensitive(self):
        """La comparación de medida es case-insensitive."""
        referencia = [
            make_item(
                "tornillo-1", "TORNILLO",
                x_min=0.3, y_min=0.3, x_max=0.4, y_max=0.4,
                medida="14MM",
            ),
        ]
        actual = [
            make_item(
                "tornillo-1", "TORNILLO",
                x_min=0.3, y_min=0.3, x_max=0.4, y_max=0.4,
                medida="14mm",
            ),
        ]

        result = self.comparator.compare(referencia=referencia, actual=actual)
        assert result.hay_discrepancia is False


class TestMatchingPorProximidad:
    """Tests para el matching basado en proximidad posicional."""

    def setup_method(self):
        self.comparator = RecordComparator()

    def test_items_lejanos_mismo_tipo_no_matchean(self):
        """Items del mismo tipo pero muy lejos posicionalmente no se emparejan."""
        referencia = [
            make_item("placa-1", "PLACA", x_min=0.0, y_min=0.0, x_max=0.1, y_max=0.1),
        ]
        actual = [
            make_item("placa-2", "PLACA", x_min=0.8, y_min=0.8, x_max=0.9, y_max=0.9),
        ]

        result = self.comparator.compare(referencia=referencia, actual=actual)

        # Deben generar faltante + sobrante porque no matchean
        assert result.hay_discrepancia is True
        tipos = {d.tipo for d in result.discrepancias}
        assert TipoDiscrepancia.ITEM_FALTANTE in tipos
        assert TipoDiscrepancia.ITEM_SOBRANTE in tipos

    def test_items_cercanos_mismo_tipo_matchean(self):
        """Items del mismo tipo en posición cercana se emparejan correctamente."""
        referencia = [
            make_item("placa-1", "PLACA", x_min=0.10, y_min=0.10, x_max=0.20, y_max=0.20),
        ]
        actual = [
            make_item("placa-1", "PLACA", x_min=0.11, y_min=0.11, x_max=0.21, y_max=0.21),
        ]

        result = self.comparator.compare(referencia=referencia, actual=actual)
        assert result.hay_discrepancia is False

    def test_matching_multiple_items_mismo_tipo(self):
        """Múltiples items del mismo tipo se emparejan 1:1 por proximidad."""
        referencia = [
            make_item("torn-1", "TORNILLO", x_min=0.1, y_min=0.1, x_max=0.15, y_max=0.15),
            make_item("torn-2", "TORNILLO", x_min=0.5, y_min=0.5, x_max=0.55, y_max=0.55),
        ]
        actual = [
            make_item("torn-a", "TORNILLO", x_min=0.5, y_min=0.5, x_max=0.55, y_max=0.55),
            make_item("torn-b", "TORNILLO", x_min=0.1, y_min=0.1, x_max=0.15, y_max=0.15),
        ]

        result = self.comparator.compare(referencia=referencia, actual=actual)
        assert result.hay_discrepancia is False


class TestCombinedDiscrepancies:
    """Tests para escenarios con múltiples tipos de discrepancia."""

    def setup_method(self):
        self.comparator = RecordComparator()

    def test_faltante_y_lateralidad_incorrecta_juntos(self):
        """Un item faltante y otro con lateralidad incorrecta generan ambas discrepancias."""
        referencia = [
            make_item(
                "placa-1", "PLACA",
                x_min=0.1, y_min=0.1, x_max=0.2, y_max=0.2,
                lateralidad="DERECHA",
            ),
            make_item(
                "instrumento-1", "INSTRUMENTO",
                x_min=0.4, y_min=0.4, x_max=0.5, y_max=0.5,
            ),
        ]
        actual = [
            make_item(
                "placa-1", "PLACA",
                x_min=0.1, y_min=0.1, x_max=0.2, y_max=0.2,
                lateralidad="IZQUIERDA",
            ),
            # instrumento-1 ausente
        ]

        result = self.comparator.compare(referencia=referencia, actual=actual)

        assert result.hay_discrepancia is True
        tipos = [d.tipo for d in result.discrepancias]
        assert TipoDiscrepancia.LATERALIDAD_INCORRECTA in tipos
        assert TipoDiscrepancia.ITEM_FALTANTE in tipos

    def test_escenario_completo_mixto(self):
        """Escenario complejo con faltante, sobrante, lateralidad y medida incorrectas."""
        referencia = [
            make_item(
                "placa-1", "PLACA",
                x_min=0.1, y_min=0.1, x_max=0.2, y_max=0.2,
                lateralidad="DERECHA",
            ),
            make_item(
                "tornillo-1", "TORNILLO",
                x_min=0.3, y_min=0.3, x_max=0.4, y_max=0.4,
                medida="14mm",
            ),
            make_item(
                "instrumento-1", "INSTRUMENTO",
                x_min=0.5, y_min=0.5, x_max=0.6, y_max=0.6,
            ),
        ]
        actual = [
            make_item(
                "placa-1", "PLACA",
                x_min=0.1, y_min=0.1, x_max=0.2, y_max=0.2,
                lateralidad="IZQUIERDA",  # Lateralidad incorrecta
            ),
            make_item(
                "tornillo-1", "TORNILLO",
                x_min=0.3, y_min=0.3, x_max=0.4, y_max=0.4,
                medida="18mm",  # Medida incorrecta
            ),
            # instrumento-1 faltante
            make_item(
                "accesorio-x", "ACCESORIO",
                x_min=0.7, y_min=0.7, x_max=0.8, y_max=0.8,  # Sobrante
            ),
        ]

        result = self.comparator.compare(referencia=referencia, actual=actual)

        assert result.hay_discrepancia is True
        tipos = [d.tipo for d in result.discrepancias]
        assert TipoDiscrepancia.LATERALIDAD_INCORRECTA in tipos
        assert TipoDiscrepancia.MEDIDA_INCORRECTA in tipos
        assert TipoDiscrepancia.ITEM_FALTANTE in tipos
        assert TipoDiscrepancia.ITEM_SOBRANTE in tipos


# --- Tests de integración del endpoint /ia/comparar ---


@pytest.mark.asyncio
class TestCompararEndpoint:
    """Tests de integración para el endpoint POST /ia/comparar."""

    async def test_comparar_sin_discrepancias(self):
        """Endpoint retorna hay_discrepancia=False cuando registros coinciden."""
        from src.main import app

        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://test"
        ) as client:
            response = await client.post(
                "/ia/comparar",
                json={
                    "registro_referencia": [
                        {
                            "item_id": "placa-1",
                            "tipo": "PLACA",
                            "confianza": 0.9,
                            "bounding_box": {
                                "x_min": 0.1, "y_min": 0.1, "x_max": 0.2, "y_max": 0.2
                            },
                            "lateralidad": "DERECHA",
                            "medida": None,
                        }
                    ],
                    "registro_actual": [
                        {
                            "item_id": "placa-1",
                            "tipo": "PLACA",
                            "confianza": 0.92,
                            "bounding_box": {
                                "x_min": 0.1, "y_min": 0.1, "x_max": 0.2, "y_max": 0.2
                            },
                            "lateralidad": "DERECHA",
                            "medida": None,
                        }
                    ],
                },
            )

        assert response.status_code == 200
        data = response.json()
        assert data["hay_discrepancia"] is False
        assert data["discrepancias"] == []
        assert data["total_referencia"] == 1
        assert data["total_actual"] == 1

    async def test_comparar_con_faltante(self):
        """Endpoint detecta item faltante correctamente."""
        from src.main import app

        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://test"
        ) as client:
            response = await client.post(
                "/ia/comparar",
                json={
                    "registro_referencia": [
                        {
                            "item_id": "placa-1",
                            "tipo": "PLACA",
                            "confianza": 0.9,
                            "bounding_box": {
                                "x_min": 0.1, "y_min": 0.1, "x_max": 0.2, "y_max": 0.2
                            },
                            "lateralidad": None,
                            "medida": None,
                        }
                    ],
                    "registro_actual": [],
                },
            )

        assert response.status_code == 200
        data = response.json()
        assert data["hay_discrepancia"] is True
        assert data["total_faltantes"] == 1
        assert data["total_sobrantes"] == 0
        assert len(data["discrepancias"]) == 1
        assert data["discrepancias"][0]["tipo"] == "ITEM_FALTANTE"

    async def test_comparar_con_sobrante(self):
        """Endpoint detecta item sobrante correctamente."""
        from src.main import app

        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://test"
        ) as client:
            response = await client.post(
                "/ia/comparar",
                json={
                    "registro_referencia": [],
                    "registro_actual": [
                        {
                            "item_id": "extra-1",
                            "tipo": "ACCESORIO",
                            "confianza": 0.88,
                            "bounding_box": {
                                "x_min": 0.5, "y_min": 0.5, "x_max": 0.6, "y_max": 0.6
                            },
                            "lateralidad": None,
                            "medida": None,
                        }
                    ],
                },
            )

        assert response.status_code == 200
        data = response.json()
        assert data["hay_discrepancia"] is True
        assert data["total_sobrantes"] == 1
        assert data["total_faltantes"] == 0
        assert data["discrepancias"][0]["tipo"] == "ITEM_SOBRANTE"

    async def test_comparar_lateralidad_incorrecta(self):
        """Endpoint detecta lateralidad incorrecta."""
        from src.main import app

        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://test"
        ) as client:
            response = await client.post(
                "/ia/comparar",
                json={
                    "registro_referencia": [
                        {
                            "item_id": "placa-1",
                            "tipo": "PLACA",
                            "confianza": 0.9,
                            "bounding_box": {
                                "x_min": 0.1, "y_min": 0.1, "x_max": 0.2, "y_max": 0.2
                            },
                            "lateralidad": "DERECHA",
                            "medida": None,
                        }
                    ],
                    "registro_actual": [
                        {
                            "item_id": "placa-1",
                            "tipo": "PLACA",
                            "confianza": 0.91,
                            "bounding_box": {
                                "x_min": 0.1, "y_min": 0.1, "x_max": 0.2, "y_max": 0.2
                            },
                            "lateralidad": "IZQUIERDA",
                            "medida": None,
                        }
                    ],
                },
            )

        assert response.status_code == 200
        data = response.json()
        assert data["hay_discrepancia"] is True
        assert data["discrepancias"][0]["tipo"] == "LATERALIDAD_INCORRECTA"

    async def test_comparar_registros_vacios(self):
        """Endpoint maneja correctamente dos registros vacíos."""
        from src.main import app

        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://test"
        ) as client:
            response = await client.post(
                "/ia/comparar",
                json={
                    "registro_referencia": [],
                    "registro_actual": [],
                },
            )

        assert response.status_code == 200
        data = response.json()
        assert data["hay_discrepancia"] is False
        assert data["total_referencia"] == 0
        assert data["total_actual"] == 0
