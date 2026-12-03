"""Transit & PNR intelligence service (Suite 2)."""

from __future__ import annotations

from typing import Any


class TransitService:
    def __init__(self, session: Any) -> None:
        self.session = session

    async def lookup_pnr(self, pnr: str) -> dict[str, Any]:
        """Simulate or fetch live PNR / flight / train status."""
        # Simulated intelligent PNR status
        pnr_upper = pnr.upper()
        status = "CONFIRMED"
        if "WL" in pnr_upper:
            status = "WAITLISTED"
        elif "CAN" in pnr_upper:
            status = "CANCELLED"

        return {
            "pnr": pnr_upper,
            "status": status,
            "train_or_flight": "AI-101",
            "departure": "DEL",
            "arrival": "BOM",
            "departure_time": "2026-06-01T08:30:00Z",
            "gate": "A4",
            "terminal": "T3",
            "delay_minutes": 0,
            "seat": "12A",
        }