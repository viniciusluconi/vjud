"""python -m app: o robô num processo só. Dois processos disputariam o mesmo navegador e o mesmo protocolo."""
import os

import uvicorn

if __name__ == "__main__":
    uvicorn.run("app.main:app", host=os.environ.get("VIAJUD_HOST") or "127.0.0.1",
                port=int(os.environ.get("VIAJUD_PORTA") or 8765), workers=1, access_log=False,
                timeout_graceful_shutdown=10)
