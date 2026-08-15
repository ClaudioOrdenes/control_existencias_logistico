"""
Endpoint POST /ia/analizar para análisis de imágenes de cajas quirúrgicas.

Recibe una imagen (por URL) y contexto de caja, ejecuta inferencia YOLOv8
y retorna items identificados con confianza.
"""

import logging
from io import BytesIO

import cv2
import httpx
import numpy as np
from fastapi import APIRouter, HTTPException, status

from src.schemas import AnalisisRequest, AnalisisResponse
from src.services.inference import get_inference_service

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/ia", tags=["Análisis IA"])


@router.post(
    "/analizar",
    response_model=AnalisisResponse,
    summary="Analizar imagen de caja quirúrgica",
    description=(
        "Recibe URL de imagen y contexto de caja, ejecuta modelo YOLOv8 "
        "y retorna items identificados con nivel de confianza."
    ),
)
async def analizar_imagen(request: AnalisisRequest) -> AnalisisResponse:
    """
    Analiza una imagen de caja quirúrgica para identificar items.

    - Descarga la imagen desde la URL proporcionada
    - Ejecuta inferencia YOLOv8 sobre la imagen
    - Retorna items identificados con confianza y bounding boxes
    - Indica si cumple umbral de confianza (85%)
    """
    # Descargar imagen desde URL
    imagen = await _descargar_imagen(request.imagen_url)

    # Ejecutar inferencia
    service = get_inference_service()
    resultado = service.analizar(imagen=imagen, contexto=request.contexto)

    logger.info(
        "Análisis completado para caja %s: %d items, confianza=%.2f, cumple_umbral=%s",
        request.caja_id,
        len(resultado.items_identificados),
        resultado.confianza_general,
        resultado.cumple_umbral,
    )

    return resultado


async def _descargar_imagen(imagen_url: str) -> np.ndarray:
    """
    Descarga una imagen desde URL y la convierte a array NumPy.

    Args:
        imagen_url: URL de la imagen (presigned URL de S3).

    Returns:
        Imagen como array NumPy en formato BGR (OpenCV).

    Raises:
        HTTPException: Si falla la descarga o la imagen no es válida.
    """
    try:
        async with httpx.AsyncClient(timeout=30.0) as client:
            response = await client.get(imagen_url)
            response.raise_for_status()
    except httpx.HTTPStatusError as e:
        logger.error("Error HTTP al descargar imagen: %s", e)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"No se pudo descargar la imagen: HTTP {e.response.status_code}",
        ) from e
    except httpx.RequestError as e:
        logger.error("Error de conexión al descargar imagen: %s", e)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Error de conexión al descargar imagen: {e}",
        ) from e

    # Decodificar imagen
    image_bytes = response.content
    nparr = np.frombuffer(image_bytes, np.uint8)
    imagen = cv2.imdecode(nparr, cv2.IMREAD_COLOR)

    if imagen is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="La imagen descargada no es válida o no se pudo decodificar",
        )

    return imagen
