"""
Evaluador de confianza y lógica de reintentos para análisis IA.

Calcula la confianza general del análisis (promedio ponderado de items),
determina si se debe aceptar, solicitar nueva foto o derivar a revisión manual,
y recomienda ángulo de captura cuando se requiere reintento.

Lógica:
  a. Si confianza >= 0.85 → ACEPTAR
  b. Si confianza < 0.85 y intento < max_intentos → NUEVA_FOTO con ángulo recomendado
  c. Si confianza < 0.85 y intento >= max_intentos → REVISION_MANUAL
"""

from __future__ import annotations

from dataclasses import dataclass
from enum import Enum

from src.schemas import AnalisisResponse, ItemIdentificado


class Recomendacion(str, Enum):
    """Recomendación del evaluador de confianza."""

    ACEPTAR = "ACEPTAR"
    NUEVA_FOTO = "NUEVA_FOTO"
    REVISION_MANUAL = "REVISION_MANUAL"


@dataclass
class EvaluacionConfianza:
    """Resultado de la evaluación de confianza de un análisis IA."""

    confianza_general: float
    cumple_umbral: bool
    recomendacion: Recomendacion
    angulo_recomendado: str | None
    intento_actual: int
    intentos_restantes: int


# Umbral de confianza por defecto (85%)
UMBRAL_CONFIANZA = 0.85

# Máximo de intentos por defecto
MAX_INTENTOS_DEFAULT = 3


class ConfidenceEvaluator:
    """
    Evaluador de confianza para análisis de imágenes IA.

    Determina si un análisis es aceptable o requiere acción adicional
    (nueva foto o revisión manual) basándose en la confianza general
    y el número de intentos realizados.
    """

    def __init__(self, umbral: float = UMBRAL_CONFIANZA):
        """
        Inicializa el evaluador.

        Args:
            umbral: Umbral de confianza mínima para aceptar (default 0.85).
        """
        self._umbral = umbral

    @property
    def umbral(self) -> float:
        """Retorna el umbral de confianza configurado."""
        return self._umbral

    def evaluate(
        self,
        resultado: AnalisisResponse,
        intento: int,
        max_intentos: int = MAX_INTENTOS_DEFAULT,
    ) -> EvaluacionConfianza:
        """
        Evalúa el resultado de un análisis IA y determina la acción a seguir.

        Args:
            resultado: Respuesta del análisis IA con items identificados y confianza.
            intento: Número del intento actual (1-based).
            max_intentos: Máximo de intentos permitidos por sesión fotográfica.

        Returns:
            EvaluacionConfianza con recomendación y detalles.

        Raises:
            ValueError: Si intento < 1 o max_intentos < 1.
        """
        if intento < 1:
            raise ValueError("El intento debe ser >= 1")
        if max_intentos < 1:
            raise ValueError("max_intentos debe ser >= 1")

        confianza = resultado.confianza_general
        cumple = confianza >= self._umbral

        if cumple:
            return EvaluacionConfianza(
                confianza_general=confianza,
                cumple_umbral=True,
                recomendacion=Recomendacion.ACEPTAR,
                angulo_recomendado=None,
                intento_actual=intento,
                intentos_restantes=max(0, max_intentos - intento),
            )

        # No cumple umbral: decidir entre NUEVA_FOTO y REVISION_MANUAL
        if intento < max_intentos:
            angulo = self._recomendar_angulo(resultado.items_identificados)
            return EvaluacionConfianza(
                confianza_general=confianza,
                cumple_umbral=False,
                recomendacion=Recomendacion.NUEVA_FOTO,
                angulo_recomendado=angulo,
                intento_actual=intento,
                intentos_restantes=max_intentos - intento,
            )

        # Agotados los intentos
        return EvaluacionConfianza(
            confianza_general=confianza,
            cumple_umbral=False,
            recomendacion=Recomendacion.REVISION_MANUAL,
            angulo_recomendado=None,
            intento_actual=intento,
            intentos_restantes=0,
        )

    def _recomendar_angulo(self, items: list[ItemIdentificado]) -> str:
        """
        Recomienda el ángulo de captura basándose en qué items tienen baja confianza.

        Estrategia:
          - Si hay placas con baja confianza → "superior" (vista cenital de placas)
          - Si hay tornillos con baja confianza → "lateral" (vista lateral para tornillos)
          - Si ambos tipos tienen baja confianza → "superior_y_lateral"
          - Caso por defecto → "superior"

        Args:
            items: Lista de items identificados con su confianza individual.

        Returns:
            Ángulo recomendado como string.
        """
        if not items:
            return "superior"

        items_baja_confianza = [item for item in items if item.confianza < self._umbral]

        if not items_baja_confianza:
            # Si todos los items individualmente están bien pero la general es baja
            # (caso raro, podría ocurrir con ponderación), recomendar superior
            return "superior"

        tiene_placas_bajas = any(
            item.tipo in ("PLACA", "IMPLANTE") for item in items_baja_confianza
        )
        tiene_tornillos_bajos = any(
            item.tipo == "TORNILLO" for item in items_baja_confianza
        )

        if tiene_placas_bajas and tiene_tornillos_bajos:
            return "superior_y_lateral"
        elif tiene_tornillos_bajos:
            return "lateral"
        else:
            return "superior"
