"""Root ASGI entrypoint for Render and uvicorn (`uvicorn app:app`)."""

import os
import sys
from pathlib import Path

backend_dir = Path(__file__).resolve().parent / "backend"
if str(backend_dir) not in sys.path:
    sys.path.insert(0, str(backend_dir))

from main import app  # noqa: E402, F401

if __name__ == "__main__":
    import uvicorn
    from config import HOST, PORT

    is_reload = os.getenv("RENDER") is None and os.getenv("ENVIRONMENT") != "production"
    uvicorn.run("app:app", host=HOST, port=PORT, reload=is_reload)

