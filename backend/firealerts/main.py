"""ASGI entry point:  uvicorn firealerts.main:app"""

from .api import create_app
from .security import exit_unless_production_ready

# Before the server starts, so a misconfigured deploy fails with one clear message.
exit_unless_production_ready()
app = create_app()
