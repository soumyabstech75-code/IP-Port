"""ASGI entrypoint alias when running from the backend directory (`uvicorn app:app`)."""

import os
from main import app  # noqa: F401

if __name__ == "__main__":
    import uvicorn
    from config import HOST, PORT

    is_reload = os.getenv("RENDER") is None and os.getenv("ENVIRONMENT") != "production"
    uvicorn.run("app:app", host=HOST, port=PORT, reload=is_reload)

