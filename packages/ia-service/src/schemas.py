"""
Esquemas Pydantic para el servicio de IA de reconocimiento visual.
"""

from pydantic import BaseModel, Field


class BoundingBox(BaseModel):
    """Coordenadas del bounding box de un item detectado."""

    x_min: float = Field(..., description="Coordenada X mínima (esquina superior izquierda)")
    y_min: float = Field(..., description="Coordenada Y mínima (esquina superior izquierda)")
    x_max: float = Field(..., description="Coordenada X máxima (esquina inferior derecha)")
    y_max: float = Field(..., description="Coordenada Y máxima (esquina inferior derecha)")


class ItemIdentificado(BaseModel):
    """Item individual identificado por el modelo de IA."""

    item_id: str = Field(..., description="Identificador del item detectado")
    tipo: str = Field(
        ...,
        description="Tipo de item: PLACA, TORNILLO, INSTRUMENTO, IMPLANTE, ACCESORIO",
    )
    confianza: float = Field(
        ..., ge=0.0, le=1.0, description="Nivel de confianza de la detección (0.0 - 1.0)"
    )
    bounding_box: BoundingBox = Field(..., description="Coordenadas del bounding box")
    lateralidad: str | None = Field(
        None, description="Lateralidad detectada: DERECHA, IZQUIERDA o null"
    )
    medida: str | None = Field(None, description="Medida estimada (ej: '14mm' para tornillos)")


class ContextoCaja(BaseModel):
    """Contexto de la caja quirúrgica para guiar el análisis IA."""

    items_esperados: list[dict] = Field(
        default_factory=list,
        description="Lista de items esperados en la caja según contenido maestro",
    )
    tipo_caja: str | None = Field(None, description="Tipo de caja quirúrgica")
    punto_control: str | None = Field(
        None,
        description="Punto de control BPMN donde se realiza el análisis",
    )


class AnalisisRequest(BaseModel):
    """Request para el endpoint POST /ia/analizar."""

    imagen_url: str = Field(..., description="URL de la imagen a analizar (presigned URL de S3)")
    caja_id: str = Field(..., description="Identificador de la caja quirúrgica")
    contexto: ContextoCaja = Field(
        default_factory=ContextoCaja,
        description="Contexto de la caja con items esperados",
    )


class AnalisisResponse(BaseModel):
    """Response del endpoint POST /ia/analizar."""

    items_identificados: list[ItemIdentificado] = Field(
        default_factory=list, description="Items identificados por el modelo"
    )
    confianza_general: float = Field(
        ..., ge=0.0, le=1.0, description="Confianza general del análisis (promedio ponderado)"
    )
    cumple_umbral: bool = Field(
        ..., description="True si confianza_general >= umbral (85%)"
    )
    modelo_version: str = Field(..., description="Versión del modelo utilizado")
    imagen_procesada: bool = Field(True, description="Indica si la imagen fue procesada con éxito")


# --- Schemas para identificación con catálogo (Task 6.2) ---


class ItemMatchResult(BaseModel):
    """Resultado de matching de un item detectado con el catálogo maestro."""

    item_id: str = Field(..., description="ID del item detectado por IA")
    tipo: str = Field(..., description="Tipo detectado: PLACA, TORNILLO, INSTRUMENTO, IMPLANTE, ACCESORIO")
    confianza_deteccion: float = Field(
        ..., ge=0.0, le=1.0, description="Confianza de la detección IA original"
    )
    bounding_box: BoundingBox = Field(..., description="Coordenadas del bounding box")
    lateralidad: str | None = Field(None, description="Lateralidad detectada")
    medida: str | None = Field(None, description="Medida estimada")
    catalog_item_id: str | None = Field(
        None, description="ID del item del catálogo maestro vinculado (None si no hay match)"
    )
    match_confianza: float = Field(
        0.0, ge=0.0, le=1.0, description="Confianza del matching con catálogo (0.0 si no hay match)"
    )
    matched: bool = Field(False, description="True si el item fue vinculado con un item del catálogo")
    motivo_no_match: str | None = Field(
        None, description="Razón por la que no se encontró match (si aplica)"
    )


class IdentificarRequest(BaseModel):
    """Request para el endpoint POST /ia/identificar."""

    items_detectados: list[ItemIdentificado] = Field(
        ..., description="Items detectados por el modelo de IA"
    )
    contexto: ContextoCaja = Field(
        ..., description="Contexto de la caja con items_esperados del catálogo maestro"
    )


class IdentificarResponse(BaseModel):
    """Response del endpoint POST /ia/identificar."""

    items_matched: list[ItemMatchResult] = Field(
        default_factory=list, description="Items con resultado de matching"
    )
    total_detectados: int = Field(0, description="Total de items detectados")
    total_matched: int = Field(0, description="Total de items vinculados con catálogo")
    cobertura: float = Field(
        0.0, ge=0.0, le=1.0, description="Proporción de items detectados que fueron vinculados"
    )


# --- Schemas para comparación entre registros fotográficos (Task 6.6) ---


class DiscrepanciaSchema(BaseModel):
    """Una discrepancia detectada entre registros fotográficos."""

    tipo: str = Field(
        ...,
        description=(
            "Tipo de discrepancia: ITEM_FALTANTE, ITEM_SOBRANTE, "
            "LATERALIDAD_INCORRECTA, MEDIDA_INCORRECTA"
        ),
    )
    item_referencia: ItemIdentificado | None = Field(
        None, description="Item del registro de referencia (None si es sobrante)"
    )
    item_actual: ItemIdentificado | None = Field(
        None, description="Item del registro actual (None si es faltante)"
    )
    descripcion: str = Field(..., description="Descripción legible de la discrepancia")


class ComparacionRequest(BaseModel):
    """Request para el endpoint POST /ia/comparar."""

    registro_referencia: list[ItemIdentificado] = Field(
        ..., description="Items identificados en el registro de referencia (punto anterior)"
    )
    registro_actual: list[ItemIdentificado] = Field(
        ..., description="Items identificados en el registro actual"
    )


class ComparacionResponse(BaseModel):
    """Response del endpoint POST /ia/comparar."""

    hay_discrepancia: bool = Field(
        ..., description="True si se detectó al menos una discrepancia"
    )
    discrepancias: list[DiscrepanciaSchema] = Field(
        default_factory=list, description="Lista de discrepancias detectadas con evidencia"
    )
    total_referencia: int = Field(0, description="Total de items en registro de referencia")
    total_actual: int = Field(0, description="Total de items en registro actual")
    total_faltantes: int = Field(0, description="Cantidad de items faltantes")
    total_sobrantes: int = Field(0, description="Cantidad de items sobrantes")
