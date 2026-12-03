"""Settlement & FinTech endpoints (Suite 1)."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user, require_role
from app.core.database import get_db
from app.models.members import MemberRole
from app.models.users import User
from app.services.receipt_ocr_service import ReceiptOCRService
from app.services.settlement_service import SettlementService

router = APIRouter()


@router.post(
    "/{trip_id}/expenses/{expense_id}/ocr-parse",
    response_model=dict[str, Any],
    summary="Parse receipt via OCR and save itemized splits",
    dependencies=[Depends(require_role(MemberRole.EDITOR))],
)
async def ocr_parse_receipt(
    trip_id: str,
    expense_id: str,
    body: dict[str, Any],
    db: AsyncSession = Depends(get_db),
) -> Any:
    receipt_text = body.get("receipt_text", "")
    ocr_svc = ReceiptOCRService(db)
    parsed = await ocr_svc.parse_receipt(receipt_text)
    items = await ocr_svc.save_items(expense_id, parsed.get("items", []))
    await db.commit()
    return {
        "expense_id": expense_id,
        "merchant": parsed.get("merchant"),
        "total_minor": parsed.get("total_minor"),
        "items": [
            {
                "id": i.id,
                "name": i.name,
                "quantity": i.quantity,
                "price_minor": i.price_minor,
                "total_price_minor": i.total_price_minor,
                "ocr_confidence": i.ocr_confidence,
            }
            for i in items
        ],
    }


@router.get(
    "/{trip_id}/settlement/upi-uri",
    response_model=dict[str, Any],
    summary="Get UPI payment deep links for settlement transfers",
    dependencies=[Depends(require_role(MemberRole.VIEWER))],
)
async def get_upi_uris(
    trip_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Any:
    settlement_svc = SettlementService(db)
    result = await settlement_svc.compute(trip_id)
    transfers = result.get("transfers", [])

    # Enrich transfers with UPI URIs if creditor has UPI ID
    enriched = []
    for t in transfers:
        creditor = await db.get(User, t["to_user_id"])
        upi_id = creditor.upi_id if creditor else None
        payee_name = creditor.display_name if creditor else "Travel Marga User"
        uri = (
            settlement_svc.generate_upi_uri(upi_id, payee_name, t["amount_minor"], f"Trip settlement #{trip_id[:8]}")
            if upi_id
            else None
        )
        enriched.append({
            **t,
            "creditor_upi_id": upi_id,
            "creditor_name": payee_name,
            "upi_uri": uri,
        })

    return {
        "trip_id": trip_id,
        "net_balances": result.get("net_balances"),
        "transfers": enriched,
    }