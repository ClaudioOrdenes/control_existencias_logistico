"""
Endpoint POST /ia/medir-tornillo para medición calibrada de tornillos.

Recibe un crop de imagen de un tornillo y opcionalmente datos de calibración,
retorna la medición estimada con margen de error y clasificación de rango.
"""

import logging
from io import BytesIO

import cv2
import numpy as np
from fastapi import APIRouter, File, Form, HTTPException, UploadFile, status
from pydantic import BaseModel, Field

from src.services.screw_measurement import ScrewMeasurement, get_screw_measurement_service

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/ia", tags=["Medición de Tornillos"])


class MedirTornilloRequest(BaseModel):
    """Request para medir tornillo via JSON (con imagen como URL)."""

    imagen_url: str = Field(..., description="URL de la imagen crop del tornillo")
    bounding_box: dict | None = Field(
        None,
        description="Bounding box original: {x_min, y_min, x_max, y_max}",
    )
    calibration: dict | None = Field(
        None,
        description=(
            "Datos de calibración: {pixels_per_mm: float, "
            "reference_source: str, confidence: float}"
        ),
    )


class MedirTornilloResponse(BaseModel):
    """Response con resultado de medición de tornillo."""

    longitud_estimada_mm: float = Field(
        ..., description="Longitud estimada del tornillo en milímetros"
    )
    diametro_estimado_mm: float | None = Field(
        None, description="Diámetro estimado en milímetros (si medible)"
    )
    margen_error_mm: float = Field(
        ..., description="Margen de error de la medición en milímetros"
    )
    rango_clasificacion: str = Field(
        ...,
        description="Clasificación: CORTO (6-12mm), MEDIO (13-20mm), LARGO (21-40mm), EXTRA_LARGO (42-80mm)",
    )
    confianza: float = Field(
        ..., ge=0.0, le=1.0, description="Confianza de la medición (0.0 - 1.0)"
    )


@router.post(
    "/medir-tornillo",
    response_model=MedirTornilloResponse,
    summary="Medir longitud y diámetro de un tornillo",
    description=(
        "Recibe un crop de imagen de un tornillo (como URL o upload), "
        "aplica medición por visión calibrada y retorna estimaciones "
        "de longitud, diámetro y rango de clasificación con margen de error."
    ),
)
async def medir_tornillo(request: MedirTornilloRequest) -> MedirTornilloResponse:
    """
    Mide un tornillo quirúrgico a partir de su imagen crop.

    - Descarga imagen desde URL
    - Aplica análisis de contornos (PCA/momentos)
    - Convierte a mm usando calibración disponible
    - Retorna clasificación en rango (CORTO, MEDIO, LARGO, EXTRA_LARGO)
    """
    import httpx

    # Descargar imagen
    try:
        async with httpx.AsyncClient(timeout=30.0) as client:
            response = await client.get(request.imagen_url)
            response.raise_for_status()
    except httpx.HTTPStatusError as e:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"No se pudo descargar la imagen: HTTP {e.response.status_code}",
        ) from e
    except httpx.RequestError as e:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Error de conexión al descargar imagen: {e}",
        ) from e

    # Decodificar imagen
    nparr = np.frombuffer(response.content, np.uint8)
    imagen = cv2.imdecode(nparr, cv2.IMREAD_COLOR)

    if imagen is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="La imagen no es válida o no se pudo decodificar",
        )

    # Medir
    service = get_screw_measurement_service()
    measurement = service.measure(
        image_crop=imagen,
        bounding_box=request.bounding_box,
        calibration=request.calibration,
    )

    logger.info(
        "Medición de tornillo: %.1fmm ± %.1fmm, rango=%s, confianza=%.2f",
        measurement.longitud_estimada_mm,
        measurement.margen_error_mm,
        measurement.rango_clasificacion,
        measurement.confianza,
    )

    return MedirTornilloResponse(
        longitud_estimada_mm=measurement.longitud_estimada_mm,
        diametro_estimado_mm=measurement.diametro_estimado_mm,
        margen_error_mm=measurement.margen_error_mm,
        rango_clasificacion=measurement.rango_clasificacion,
        confianza=measurement.confianza,
    )


@router.post(
    "/medir-tornillo/upload",
    response_model=MedirTornilloResponse,
    summary="Medir tornillo desde imagen subida directamente",
    description="Alternativa que acepta la imagen como upload multipart.",
)
async def medir_tornillo_upload(
    file: UploadFile = File(..., description="Imagen crop del tornillo"),
    bounding_box_json: str | None = Form(None, description="JSON del bounding box"),
    calibration_json: str | None = Form(None, description="JSON de calibración"),
) -> MedirTornilloResponse:
    """Mide un tornillo desde una imagen subida directamente."""
    import json

    # Leer imagen
    content = await file.read()
    nparr = np.frombuffer(content, np.uint8)
    imagen = cv2.imdecode(nparr, cv2.IMREAD_COLOR)

    if imagen is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="La imagen subida no es válida o no se pudo decodificar",
        )

    # Parsear parámetros opcionales
    bounding_box = None
    calibration = None

    if bounding_box_json:
        try:
            bounding_box = json.loads(bounding_box_json)
        except json.JSONDecodeError:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="bounding_box_json no es JSON válido",
            )

    if calibration_json:
        try:
            calibration = json.loads(calibration_json)
        except json.JSONDecodeError:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="calibration_json no es JSON válido",
            )

    # Medir
    service = get_screw_measurement_service()
    measurement = service.measure(
        image_crop=imagen,
        bounding_box=bounding_box,
        calibration=calibration,
    )

    return MedirTornilloResponse(
        longitud_estimada_mm=measurement.longitud_estimada_mm,
        diametro_estimado_mm=measurement.diametro_estimado_mm,
        margen_error_mm=measurement.margen_error_mm,
        rango_clasificacion=measurement.rango_clasificacion,
        confianza=measurement.confianza,
    )
