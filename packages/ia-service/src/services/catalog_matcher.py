"""
Servicio de matching entre items detectados por IA y catálogo maestro de la caja.

Vincula cada item detectado (tipo, lateralidad, medida) con un item del catálogo
maestro basándose en coincidencia de tipo, lateralidad y rango de medida.
Calcula una confianza de matching combinando la confianza de detección IA
y la proximidad de atributos con el catálogo.
"""

import logging
from dataclasses import dataclass

from src.schemas import ContextoCaja, ItemIdentificado

logger = logging.getLogger(__name__)

# Pesos para cálculo de confianza de matching
PESO_TIPO = 0.5
PESO_LATERALIDAD = 0.25
PESO_MEDIDA = 0.25

# Rangos de medida válidos para tornillos (en mm)
RANGOS_MEDIDA: dict[str, tuple[float, float]] = {
    "6-12mm": (6.0, 12.0),
    "13-20mm": (13.0, 20.0),
    "21-40mm": (21.0, 40.0),
    "42-80mm": (42.0, 80.0),
}


@dataclass
class MatchResult:
    """Resultado de matching de un item detectado con el catálogo."""

    item_detectado: ItemIdentificado
    catalog_item_id: str | None
    match_confianza: float
    matched: bool
    motivo_no_match: str | None = None


class CatalogMatcher:
    """
    Servicio que vincula items detectados por IA con el catálogo maestro de la caja.

    Para cada item detectado, intenta encontrar un item del catálogo que coincida
    en tipo, lateralidad y rango de medida. Si hay match, enriquece el resultado
    con el ID del catálogo y una confianza de matching.
    """

    def __init__(
        self,
        peso_tipo: float = PESO_TIPO,
        peso_lateralidad: float = PESO_LATERALIDAD,
        peso_medida: float = PESO_MEDIDA,
    ):
        """
        Inicializa el matcher con pesos configurables.

        Args:
            peso_tipo: Peso para coincidencia de tipo (default 0.5).
            peso_lateralidad: Peso para coincidencia de lateralidad (default 0.25).
            peso_medida: Peso para coincidencia de medida (default 0.25).
        """
        self.peso_tipo = peso_tipo
        self.peso_lateralidad = peso_lateralidad
        self.peso_medida = peso_medida

    def match_items(
        self,
        items_detectados: list[ItemIdentificado],
        contexto: ContextoCaja,
    ) -> list[MatchResult]:
        """
        Vincula items detectados con items del catálogo maestro.

        Para cada item detectado, busca el mejor match en el catálogo
        basándose en tipo, lateralidad y medida. Cada item del catálogo
        solo puede ser asignado una vez (matching 1:1).

        Args:
            items_detectados: Items identificados por el modelo de IA.
            contexto: Contexto de la caja con items_esperados del catálogo.

        Returns:
            Lista de MatchResult con el resultado de matching por cada item detectado.
        """
        items_esperados = contexto.items_esperados if contexto else []
        resultados: list[MatchResult] = []

        # Track de items del catálogo ya asignados para evitar duplicados
        catalogo_asignados: set[str] = set()

        for item_det in items_detectados:
            mejor_match = self._buscar_mejor_match(
                item_det, items_esperados, catalogo_asignados
            )
            resultados.append(mejor_match)

            if mejor_match.matched and mejor_match.catalog_item_id:
                catalogo_asignados.add(mejor_match.catalog_item_id)

        logger.info(
            "Matching completado: %d/%d items vinculados con catálogo",
            sum(1 for r in resultados if r.matched),
            len(resultados),
        )

        return resultados

    def _buscar_mejor_match(
        self,
        item_detectado: ItemIdentificado,
        items_esperados: list[dict],
        asignados: set[str],
    ) -> MatchResult:
        """
        Busca el mejor match para un item detectado en el catálogo.

        Args:
            item_detectado: Item detectado por IA.
            items_esperados: Lista de items del catálogo maestro.
            asignados: Set de IDs de catálogo ya asignados.

        Returns:
            MatchResult con el mejor match encontrado o sin match.
        """
        if not items_esperados:
            return MatchResult(
                item_detectado=item_detectado,
                catalog_item_id=None,
                match_confianza=0.0,
                matched=False,
                motivo_no_match="Catálogo vacío: no hay items esperados",
            )

        mejor_confianza = 0.0
        mejor_item_id: str | None = None

        for item_cat in items_esperados:
            cat_id = item_cat.get("item_id", "")

            # Saltar items ya asignados
            if cat_id in asignados:
                continue

            # Tipo debe coincidir para considerar el match
            tipo_catalogo = item_cat.get("tipo", "")
            if not tipo_catalogo or item_detectado.tipo.upper() != tipo_catalogo.upper():
                continue

            confianza = self._calcular_confianza_match(item_detectado, item_cat)

            if confianza > mejor_confianza:
                mejor_confianza = confianza
                mejor_item_id = cat_id

        # Umbral mínimo para considerar un match válido
        if mejor_confianza >= 0.4 and mejor_item_id:
            return MatchResult(
                item_detectado=item_detectado,
                catalog_item_id=mejor_item_id,
                match_confianza=round(mejor_confianza, 4),
                matched=True,
            )

        return MatchResult(
            item_detectado=item_detectado,
            catalog_item_id=None,
            match_confianza=round(mejor_confianza, 4),
            matched=False,
            motivo_no_match="No se encontró match con confianza suficiente (>= 0.4)",
        )

    def _calcular_confianza_match(
        self,
        item_detectado: ItemIdentificado,
        item_catalogo: dict,
    ) -> float:
        """
        Calcula la confianza de matching entre un item detectado y un item del catálogo.

        La confianza se compone de:
        - Coincidencia de tipo (peso 0.5): 1.0 si coincide, 0.0 si no
        - Coincidencia de lateralidad (peso 0.25): 1.0 si coincide o N/A, 0.0 si no
        - Coincidencia de medida (peso 0.25): 1.0 si coincide o N/A, score parcial por proximidad

        Args:
            item_detectado: Item identificado por IA.
            item_catalogo: Item del catálogo maestro (dict con tipo, lateralidad, medida, item_id).

        Returns:
            Confianza de matching entre 0.0 y 1.0.
        """
        score_tipo = self._score_tipo(item_detectado.tipo, item_catalogo.get("tipo", ""))
        score_lateralidad = self._score_lateralidad(
            item_detectado.lateralidad, item_catalogo.get("lateralidad")
        )
        score_medida = self._score_medida(
            item_detectado.medida, item_catalogo.get("medida")
        )

        confianza = (
            self.peso_tipo * score_tipo
            + self.peso_lateralidad * score_lateralidad
            + self.peso_medida * score_medida
        )

        return confianza

    def _score_tipo(self, tipo_detectado: str, tipo_catalogo: str) -> float:
        """
        Calcula score de coincidencia de tipo.

        Returns:
            1.0 si coinciden exactamente, 0.0 si no.
        """
        if not tipo_catalogo:
            return 0.0
        return 1.0 if tipo_detectado.upper() == tipo_catalogo.upper() else 0.0

    def _score_lateralidad(
        self,
        lat_detectada: str | None,
        lat_catalogo: str | None,
    ) -> float:
        """
        Calcula score de coincidencia de lateralidad.

        - Si ambos son None (no aplica): 1.0
        - Si uno es None y el otro no: 0.5 (no penalizar completamente)
        - Si ambos tienen valor y coinciden: 1.0
        - Si ambos tienen valor y difieren: 0.0
        """
        if lat_detectada is None and lat_catalogo is None:
            return 1.0
        if lat_detectada is None or lat_catalogo is None:
            return 0.5
        return 1.0 if lat_detectada.upper() == lat_catalogo.upper() else 0.0

    def _score_medida(
        self,
        medida_detectada: str | None,
        medida_catalogo: str | None,
    ) -> float:
        """
        Calcula score de coincidencia de medida.

        - Si ambos son None (no aplica): 1.0
        - Si uno es None y el otro no: 0.5
        - Si medida detectada es un rango y medida catálogo cae dentro: 1.0
        - Si medida detectada es un rango y medida catálogo está adyacente: 0.5
        - Si no coinciden: 0.0
        """
        if medida_detectada is None and medida_catalogo is None:
            return 1.0
        if medida_detectada is None or medida_catalogo is None:
            return 0.5

        # Intentar parsear medida del catálogo como valor numérico (ej: "14mm" → 14.0)
        valor_catalogo = self._parsear_medida_mm(medida_catalogo)

        if valor_catalogo is not None:
            # Medida detectada es un rango (ej: "13-20mm")
            rango = RANGOS_MEDIDA.get(medida_detectada)
            if rango:
                min_val, max_val = rango
                if min_val <= valor_catalogo <= max_val:
                    return 1.0
                # Verificar si está en rango adyacente (tolerancia de 2mm)
                if (min_val - 2) <= valor_catalogo <= (max_val + 2):
                    return 0.5
                return 0.0

        # Comparación directa de strings si no se puede parsear
        return 1.0 if medida_detectada == medida_catalogo else 0.0

    def _parsear_medida_mm(self, medida: str) -> float | None:
        """
        Parsea una medida en formato 'Xmm' a valor numérico.

        Args:
            medida: String como '14mm', '2.7mm', etc.

        Returns:
            Valor numérico en mm, o None si no se puede parsear.
        """
        if not medida:
            return None

        medida_clean = medida.lower().replace("mm", "").strip()
        try:
            return float(medida_clean)
        except ValueError:
            return None


# Singleton del servicio de catalog matching
_catalog_matcher: CatalogMatcher | None = None


def get_catalog_matcher() -> CatalogMatcher:
    """Obtiene la instancia singleton del CatalogMatcher."""
    global _catalog_matcher
    if _catalog_matcher is None:
        _catalog_matcher = CatalogMatcher()
    return _catalog_matcher
