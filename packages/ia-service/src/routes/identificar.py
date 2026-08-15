"""
Endpoint POST /ia/identificar para vincular items detectados con catálogo maestro.

Recibe items detectados por IA y el contexto de la caja (catálogo maestro),
ejecuta el matching y retorna items enriquecidos con su vinculación al catálogo.
"""

import logging

from fastapi import APIRouter

from src.schemas import (
    IdentificarRequest,
    IdentificarResponse,
    ItemMatchResult,
)
from src.services.catalog_matcher import get_catalog_matcher

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/ia", tags=["Identificación IA"])


@router.post(
    "/identificar",
    response_model=IdentificarResponse,
    summary="Identificar items detectados contra catálogo maestro",
    description=(
        "Recibe items detectados por el modelo de IA y el contexto de la caja "
        "(items esperados del catálogo maestro). Vincula cada item detectado con "
        "su correspondiente en el catálogo basándose en tipo, lateralidad y medida."
    ),
)
async def identificar_items(request: IdentificarRequest) -> IdentificarResponse:
    """
    Vincula items detectados por IA con el catálogo maestro de la caja.

    - Recibe lista de items detectados (output de /ia/analizar)
    - Recibe contexto con items_esperados del catálogo maestro
    - Ejecuta matching por tipo, lateralidad y medida
    - Retorna items enriquecidos con catalog_item_id y confianza de matching
    """
    matcher = get_catalog_matcher()
    match_results = matcher.match_items(
        items_detectados=request.items_detectados,
        contexto=request.contexto,
    )

    # Construir respuesta
    items_matched: list[ItemMatchResult] = []
    for result in match_results:
        items_matched.append(
            ItemMatchResult(
                item_id=result.item_detectado.item_id,
                tipo=result.item_detectado.tipo,
                confianza_deteccion=result.item_detectado.confianza,
                bounding_box=result.item_detectado.bounding_box,
                lateralidad=result.item_detectado.lateralidad,
                medida=result.item_detectado.medida,
                catalog_item_id=result.catalog_item_id,
                match_confianza=result.match_confianza,
                matched=result.matched,
                motivo_no_match=result.motivo_no_match,
            )
        )

    total_detectados = len(items_matched)
    total_matched = sum(1 for item in items_matched if item.matched)
    cobertura = total_matched / total_detectados if total_detectados > 0 else 0.0

    logger.info(
        "Identificación completada: %d/%d items vinculados (cobertura=%.2f)",
        total_matched,
        total_detectados,
        cobertura,
    )

    return IdentificarResponse(
        items_matched=items_matched,
        total_detectados=total_detectados,
        total_matched=total_matched,
        cobertura=round(cobertura, 4),
    )
