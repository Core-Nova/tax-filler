"""``python -m docscan.api``: run the HTTP API with uvicorn."""

import uvicorn

from docscan.config import Settings


def main() -> None:
    uvicorn.run(
        "docscan.api.app:create_default_app",
        factory=True,
        host="0.0.0.0",
        port=Settings().port,
        log_config=None,
    )


if __name__ == "__main__":
    main()
