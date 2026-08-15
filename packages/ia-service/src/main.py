"""
Servicio de IA para reconocimiento visual de items quirúrgicos.
Fase 1: Identificación por modelo YOLOv8 (forma, silueta, lateralidad, medidas).
Fase 2: Lectura de códigos DataMatrix/QR como primario, IA visual como respaldo.
"""

import logging
import os

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from src.routes.analizar import router as analizar_router
from src.routes.comparar import router as comparar_router
from src.routes.evaluar_confianza import router as evaluar_confianza_router
from src.routes.identificar import router as identificar_router
from src.routes.medir_tornillo import router as medir_tornillo_router
from src.services.inference import get_inference_service

# Configurar logging
logging.basicConfig(
    level=os.getenv("LOG_LEVEL", "INFO"),
    format="%(asctime)s - %(name)s - %(levelname)s - %(message)s",
)
logger = logging.getLogger(__name__)

# CORS origins configurables via env var
CORS_ORIGINS = os.getenv("CORS_ORIGINS", "*").split(",")

app = FastAPI(
    title="IA Service - Trazabilidad Quirúrgica",
    description="Servicio de reconocimiento visual e identificación de items quirúrgicos",
    version="0.1.0",
)

# Configurar CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Registrar rutas
app.include_router(analizar_router)
app.include_router(comparar_router)
app.include_router(evaluar_confianza_router)
app.include_router(identificar_router)
app.include_router(medir_tornillo_router)


@app.get("/health")
async def health_check():
    """Health check del servicio de IA."""
    service = get_inference_service()
    return {
        "status": "ok",
        "service": "ia-service",
        "model_loaded": service.is_model_loaded(),
        "model_version": service.model_version,
    }
