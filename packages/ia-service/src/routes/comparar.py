"""
Endpoint POST /ia/comparar para comparar registros fotográficos.

Recibe dos conjuntos de items identificados (referencia vs actual) y retorna
las discrepancias detectadas: faltantes, sobrantes, diferencias de lateralidad o medida.
"""

import logging

from fastapi import APIRouter

from src.schemas import (
    ComparacionRequest,
    ComparacionResponse,
    DiscrepanciaSchema,
)
from src.services.comparator import TipoDiscrepancia, get_record_comparator

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/ia", tags=["comparacion"])


@router.post("/comparar", response_model=ComparacionResponse)
async def comparar_registros(request: ComparacionRequest) -> ComparacionResponse:
    """
    Compara dos registros fotográficos de una caja quirúrgica.

    Recibe el registro de referencia (punto de control anterior) y el registro
    actual, detecta discrepancias y retorna evidencia detallada.

    - **ITEM_FALTANTE**: Item en referencia pero no en actual
    - **ITEM_SOBRANTE**: Item en actual pero no en referencia
    - **LATERALIDAD_INCORRECTA**: Item con lateralidad diferente
    - **MEDIDA_INCORRECTA**: Item con medida diferente
    """
    comparator = get_record_comparator()

    resultado = comparator.compare(
        referencia=request.registro_referencia,
        actual=request.registro_actual,
    )

    # Convertir discrepancias a schemas de respuesta
    discrepancias_response = [
        DiscrepanciaSchema(
            tipo=d.tipo.value,
            item_referencia=d.item_referencia,
            item_actual=d.item_actual,
            descripcion=d.descripcion,
        )
        for d in resultado.discrepancias
    ]

    # Conteos por tipo
    total_faltantes = sum(
        1 for d in resultado.discrepancias if d.tipo == TipoDiscrepancia.ITEM_FALTANTE
    )
    total_sobrantes = sum(
        1 for d in resultado.discrepancias if d.tipo == TipoDiscrepancia.ITEM_SOBRANTE
    )

    return ComparacionResponse(
        hay_discrepancia=resultado.hay_discrepancia,
        discrepancias=discrepancias_response,
        total_referencia=len(request.registro_referencia),
        total_actual=len(request.registro_actual),
        total_faltantes=total_faltantes,
        total_sobrantes=total_sobrantes,
    )
