"""
Configuración compartida de pytest para el servicio de IA.
"""

import pytest


@pytest.fixture(autouse=True)
def reset_inference_singleton():
    """Reset del singleton del servicio de inferencia entre tests."""
    import src.services.inference as inference_module

    inference_module._inference_service = None
    yield
    inference_module._inference_service = None
