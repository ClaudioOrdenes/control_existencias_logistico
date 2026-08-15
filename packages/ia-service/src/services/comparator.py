"""
Servicio de comparación entre registros fotográficos.

Compara dos conjuntos de items identificados (referencia vs actual) y detecta
discrepancias: faltantes, sobrantes, diferencias de lateralidad o medida.

Usado en cada punto de control BPMN para verificar que el contenido de la caja
coincide con el registro del punto anterior.
"""

import logging
from dataclasses import dataclass, field
from enum import Enum

from src.schemas import ItemIdentificado

logger = logging.getLogger(__name__)

# Umbral de proximidad de posición (en unidades de bounding box normalizado)
# para considerar dos items como "el mismo" basándose en posición
UMBRAL_PROXIMIDAD_POSICION = 0.15


class TipoDiscrepancia(str, Enum):
    """Tipos de discrepancia detectados en la comparación."""

    ITEM_FALTANTE = "ITEM_FALTANTE"
    ITEM_SOBRANTE = "ITEM_SOBRANTE"
    LATERALIDAD_INCORRECTA = "LATERALIDAD_INCORRECTA"
    MEDIDA_INCORRECTA = "MEDIDA_INCORRECTA"


@dataclass
class DiscrepanciaDetectada:
    """Una discrepancia detectada entre el registro de referencia y el actual."""

    tipo: TipoDiscrepancia
    item_referencia: ItemIdentificado | None
    item_actual: ItemIdentificado | None
    descripcion: str


@dataclass
class ComparacionResult:
    """Resultado de la comparación entre dos registros fotográficos."""

    hay_discrepancia: bool
    discrepancias: list[DiscrepanciaDetectada] = field(default_factory=list)


class RecordComparator:
    """
    Compara dos conjuntos de items identificados (referencia vs actual).

    Lógica de comparación:
      a. Match items entre referencia y actual por tipo + proximidad de posición
      b. Items en referencia pero no en actual → ITEM_FALTANTE
      c. Items en actual pero no en referencia → ITEM_SOBRANTE
      d. Items matched con lateralidad diferente → LATERALIDAD_INCORRECTA
      e. Items matched con medida diferente → MEDIDA_INCORRECTA
    """

    def __init__(self, umbral_proximidad: float = UMBRAL_PROXIMIDAD_POSICION):
        """
        Inicializa el comparador.

        Args:
            umbral_proximidad: Distancia máxima normalizada entre centros de
                bounding boxes para considerar dos items como match posicional.
        """
        self.umbral_proximidad = umbral_proximidad

    def compare(
        self,
        referencia: list[ItemIdentificado],
        actual: list[ItemIdentificado],
    ) -> ComparacionResult:
        """
        Compara un registro de referencia contra el registro actual.

        Args:
            referencia: Items identificados en el registro de referencia (punto anterior).
            actual: Items identificados en el registro actual.

        Returns:
            ComparacionResult con indicador de discrepancia y lista de discrepancias.
        """
        discrepancias: list[DiscrepanciaDetectada] = []

        # Paso 1: Emparejar items entre referencia y actual
        matches, no_match_ref, no_match_actual = self._emparejar_items(referencia, actual)

        # Paso 2: Items en referencia sin match → FALTANTE
        for item_ref in no_match_ref:
            discrepancias.append(
                DiscrepanciaDetectada(
                    tipo=TipoDiscrepancia.ITEM_FALTANTE,
                    item_referencia=item_ref,
                    item_actual=None,
                    descripcion=(
                        f"Item '{item_ref.tipo}' (ID: {item_ref.item_id}) presente en "
                        f"registro de referencia pero ausente en registro actual"
                    ),
                )
            )

        # Paso 3: Items en actual sin match → SOBRANTE
        for item_act in no_match_actual:
            discrepancias.append(
                DiscrepanciaDetectada(
                    tipo=TipoDiscrepancia.ITEM_SOBRANTE,
                    item_referencia=None,
                    item_actual=item_act,
                    descripcion=(
                        f"Item '{item_act.tipo}' (ID: {item_act.item_id}) presente en "
                        f"registro actual pero ausente en registro de referencia"
                    ),
                )
            )

        # Paso 4: Items matched - verificar lateralidad y medida
        for item_ref, item_act in matches:
            # Verificar lateralidad
            if (
                item_ref.lateralidad is not None
                and item_act.lateralidad is not None
                and item_ref.lateralidad.upper() != item_act.lateralidad.upper()
            ):
                discrepancias.append(
                    DiscrepanciaDetectada(
                        tipo=TipoDiscrepancia.LATERALIDAD_INCORRECTA,
                        item_referencia=item_ref,
                        item_actual=item_act,
                        descripcion=(
                            f"Item '{item_ref.tipo}' (ID: {item_ref.item_id}) tiene "
                            f"lateralidad '{item_ref.lateralidad}' en referencia pero "
                            f"'{item_act.lateralidad}' en actual"
                        ),
                    )
                )

            # Verificar medida
            if (
                item_ref.medida is not None
                and item_act.medida is not None
                and item_ref.medida.lower() != item_act.medida.lower()
            ):
                discrepancias.append(
                    DiscrepanciaDetectada(
                        tipo=TipoDiscrepancia.MEDIDA_INCORRECTA,
                        item_referencia=item_ref,
                        item_actual=item_act,
                        descripcion=(
                            f"Item '{item_ref.tipo}' (ID: {item_ref.item_id}) tiene "
                            f"medida '{item_ref.medida}' en referencia pero "
                            f"'{item_act.medida}' en actual"
                        ),
                    )
                )

        hay_discrepancia = len(discrepancias) > 0

        logger.info(
            "Comparación completada: %d discrepancias detectadas "
            "(faltantes=%d, sobrantes=%d, lateralidad=%d, medida=%d)",
            len(discrepancias),
            sum(1 for d in discrepancias if d.tipo == TipoDiscrepancia.ITEM_FALTANTE),
            sum(1 for d in discrepancias if d.tipo == TipoDiscrepancia.ITEM_SOBRANTE),
            sum(1 for d in discrepancias if d.tipo == TipoDiscrepancia.LATERALIDAD_INCORRECTA),
            sum(1 for d in discrepancias if d.tipo == TipoDiscrepancia.MEDIDA_INCORRECTA),
        )

        return ComparacionResult(
            hay_discrepancia=hay_discrepancia,
            discrepancias=discrepancias,
        )

    def _emparejar_items(
        self,
        referencia: list[ItemIdentificado],
        actual: list[ItemIdentificado],
    ) -> tuple[
        list[tuple[ItemIdentificado, ItemIdentificado]],
        list[ItemIdentificado],
        list[ItemIdentificado],
    ]:
        """
        Empareja items entre referencia y actual por tipo + proximidad de posición.

        Algoritmo greedy: para cada item de referencia, busca el mejor candidato
        en actual (mismo tipo + menor distancia posicional). Cada item solo puede
        ser emparejado una vez.

        Args:
            referencia: Items del registro de referencia.
            actual: Items del registro actual.

        Returns:
            Tupla de (matches, no_match_referencia, no_match_actual).
        """
        matches: list[tuple[ItemIdentificado, ItemIdentificado]] = []
        actual_disponibles = list(range(len(actual)))
        ref_emparejados: set[int] = set()

        # Para cada item de referencia, buscar mejor match en actual
        for i, item_ref in enumerate(referencia):
            mejor_idx: int | None = None
            mejor_distancia = float("inf")

            for j in actual_disponibles:
                item_act = actual[j]

                # Tipo debe coincidir
                if item_ref.tipo.upper() != item_act.tipo.upper():
                    continue

                # Calcular distancia posicional entre centros de bounding boxes
                distancia = self._distancia_posicional(item_ref, item_act)

                if distancia <= self.umbral_proximidad and distancia < mejor_distancia:
                    mejor_distancia = distancia
                    mejor_idx = j

            if mejor_idx is not None:
                matches.append((item_ref, actual[mejor_idx]))
                actual_disponibles.remove(mejor_idx)
                ref_emparejados.add(i)

        # Items sin match
        no_match_ref = [
            referencia[i] for i in range(len(referencia)) if i not in ref_emparejados
        ]
        no_match_actual = [actual[j] for j in actual_disponibles]

        return matches, no_match_ref, no_match_actual

    def _distancia_posicional(
        self,
        item_a: ItemIdentificado,
        item_b: ItemIdentificado,
    ) -> float:
        """
        Calcula la distancia euclidiana normalizada entre los centros de los bounding boxes.

        Se asume que las coordenadas están normalizadas (0.0 - 1.0) respecto al
        tamaño de la imagen. Si no lo están, la distancia se calcula igualmente
        pero el umbral de proximidad deberá ajustarse.

        Args:
            item_a: Primer item.
            item_b: Segundo item.

        Returns:
            Distancia euclidiana entre centros de bounding boxes.
        """
        bb_a = item_a.bounding_box
        bb_b = item_b.bounding_box

        centro_a_x = (bb_a.x_min + bb_a.x_max) / 2
        centro_a_y = (bb_a.y_min + bb_a.y_max) / 2
        centro_b_x = (bb_b.x_min + bb_b.x_max) / 2
        centro_b_y = (bb_b.y_min + bb_b.y_max) / 2

        distancia = (
            (centro_a_x - centro_b_x) ** 2 + (centro_a_y - centro_b_y) ** 2
        ) ** 0.5

        return distancia


# Singleton del servicio de comparación
_comparator: RecordComparator | None = None


def get_record_comparator() -> RecordComparator:
    """Obtiene la instancia singleton del RecordComparator."""
    global _comparator
    if _comparator is None:
        _comparator = RecordComparator()
    return _comparator
