"""
Endpoint POST /ia/evaluar-confianza para evaluación de confianza con reintentos.

Recibe un resultado de análisis IA junto con el intento actual,
y retorna la evaluación con recomendación (ACEPTAR, NUEVA_FOTO, REVISION_MANUAL).
"""

import logging

from fastapi import APIRouter, HTTPException, status
from pydantic import BaseModel, Field

from src.schemas import AnalisisResponse
from src.services.confidence_evaluator import (
    ConfidenceEvaluator,
    EvaluacionConfianza,
    Recomendacion,
)

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/ia", tags=["Evaluación de Confianza"])


class EvaluarConfianzaRequest(BaseModel):
    """Request para el endpoint POST /ia/evaluar-confianza."""

    resultado: AnalisisResponse = Field(
        ..., description="Resultado del análisis IA a evaluar"
    )
    intento: int = Field(
        ..., ge=1, description="Número del intento actual (1-based)"
    )
    max_intentos: int = Field(
        default=3, ge=1, description="Máximo de intentos permitidos por sesión"
    )


class EvaluarConfianzaResponse(BaseModel):
    """Response del endpoint POST /ia/evaluar-confianza."""

    confianza_general: float = Field(
        ..., ge=0.0, le=1.0, description="Confianza general del análisis"
    )
    cumple_umbral: bool = Field(
        ..., description="True si confianza >= 85%"
    )
    recomendacion: str = Field(
        ..., description="Acción recomendada: ACEPTAR, NUEVA_FOTO, REVISION_MANUAL"
    )
    angulo_recomendado: str | None = Field(
        None,
        description="Ángulo recomendado para nueva foto (superior, lateral, superior_y_lateral)",
    )
    intento_actual: int = Field(
        ..., description="Número del intento actual"
    )
    intentos_restantes: int = Field(
        ..., ge=0, description="Intentos restantes en la sesión"
    )


# Instancia del evaluador
_evaluator = ConfidenceEvaluator()


@router.post(
    "/evaluar-confianza",
    response_model=EvaluarConfianzaResponse,
    summary="Evaluar confianza y determinar acción",
    description=(
        "Evalúa la confianza general de un análisis IA y determina la siguiente acción: "
        "aceptar el resultado, solicitar nueva foto con ángulo recomendado, "
        "o derivar a revisión manual si se agotaron los intentos."
    ),
)
async def evaluar_confianza(request: EvaluarConfianzaRequest) -> EvaluarConfianzaResponse:
    """
    Evalúa la confianza de un análisis IA y retorna recomendación.

    - Si confianza >= 85%: ACEPTAR
    - Si confianza < 85% y quedan intentos: NUEVA_FOTO con ángulo recomendado
    - Si confianza < 85% y no quedan intentos: REVISION_MANUAL
    """
    try:
        evaluacion = _evaluator.evaluate(
            resultado=request.resultado,
            intento=request.intento,
            max_intentos=request.max_intentos,
        )
    except ValueError as e:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(e),
        ) from e

    logger.info(
        "Evaluación de confianza: confianza=%.2f, intento=%d/%d, recomendación=%s, ángulo=%s",
        evaluacion.confianza_general,
        evaluacion.intento_actual,
        request.max_intentos,
        evaluacion.recomendacion.value,
        evaluacion.angulo_recomendado,
    )

    return EvaluarConfianzaResponse(
        confianza_general=evaluacion.confianza_general,
        cumple_umbral=evaluacion.cumple_umbral,
        recomendacion=evaluacion.recomendacion.value,
        angulo_recomendado=evaluacion.angulo_recomendado,
        intento_actual=evaluacion.intento_actual,
        intentos_restantes=evaluacion.intentos_restantes,
    )
