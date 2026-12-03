

from __future__ import annotations

import asyncio
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.core.database import init_db  # noqa: E402


async def _seed() -> None:
    await init_db()
    print("Database schema initialised. No demo data injected.")


def main() -> None:
    asyncio.run(_seed())


if __name__ == "__main__":
    main()
