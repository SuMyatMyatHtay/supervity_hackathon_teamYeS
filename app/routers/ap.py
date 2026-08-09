import os
import re
# import tempfile
from datetime import datetime
from fastapi import APIRouter, UploadFile, File, HTTPException
from pydantic import BaseModel
from fastapi.responses import StreamingResponse

from app.services.supervity import (
    execute_workflow,
    get_workflow,
    list_workflows,
    execute_insight_workflow, 
    stream_workflow, 
)
from app.services.supabase import (
    select_rows,
    update_rows,
)

router = APIRouter(
    prefix="/ap",
    tags=["Accounts Payable"],
)

class ProcessInvoiceRequest(BaseModel):
    invoice_id: int
    


class PolicyUpdateRequest(BaseModel):
    action: str

class InsightRequest(BaseModel):
    period: str = "7d"



@router.get("/dashboard")
async def get_ap_dashboard():
    invoices = await select_rows(
        "invoices_log",
        {
            "order": "processed_at.desc",
        },
    )

    verification_cases = await select_rows(
        "bank_verification_cases",
        {
            "order": "created_ts.desc",
        },
    )

    total_invoices = len(invoices)

    auto_cleared = sum(
        1
        for invoice in invoices
        if str(invoice.get("verdict", "")).upper()
        in {
            "AUTO_CLEARED",
            "CLEARED",
            "PAY_READY",
            "REJECTED"
        }
    )

    touchless_rate = (
        round((auto_cleared / total_invoices) * 100, 1)
        if total_invoices
        else 0
    )

    pending_exceptions = sum(
        1
        for case in verification_cases
        if str(case.get("status", "")).upper()
        in {
            "PENDING",
            "OPEN",
            "REVIEW_REQUIRED",
        }
    )

    return {
        "kpis": {
            "invoices_processed": total_invoices,
            "touchless_rate": touchless_rate,
            "pending_exceptions": pending_exceptions,
        },
        "recent_invoices": invoices[:10],
        "verification_cases": verification_cases[:10],
    }

@router.post("/process")
async def process_invoice(request: ProcessInvoiceRequest):
    invoices = await select_rows(
        "invoices_log",
        {
            "id": f"eq.{request.invoice_id}",
            "limit": "1",
        },
    )

    if not invoices:
        return {
            "success": False,
            "error": "Invoice not found",
        }

    invoice = invoices[0]

    workflow_inputs = {
        "invoice_id": invoice.get("id"),
        "xblnr": invoice.get("xblnr"),
        "lifnr": invoice.get("lifnr"),
        "ebeln": invoice.get("ebeln"),
        "invoice_date": invoice.get("invoice_date"),
        "amount": invoice.get("amount"),
        "currency": invoice.get("currency"),
        "po_or_nonpo": invoice.get("po_or_nonpo"),
    }

    result = await execute_workflow(workflow_inputs)

    return {
        "success": True,
        "invoice_id": request.invoice_id,
        "workflow_result": result,
    }
    
@router.post("/upload-invoice")
async def upload_invoice(
    file: UploadFile = File(...)
):
    if file.content_type != "application/pdf":
        raise HTTPException(
            status_code=400,
            detail="Only PDF invoices are supported",
        )

    try:
        contents = await file.read()

        if not contents:
            raise HTTPException(
                status_code=400,
                detail="Uploaded PDF is empty",
            )

        result = await execute_workflow(
            file_content=contents,
            file_name=file.filename or "invoice.pdf",
            file_content_type=(
                file.content_type
                or "application/pdf"
            ),
            request_type="invoice",
            request_context=(
                "Submitted from AP Command Center"
            ),
        )

        return {
            "success": True,
            "filename": file.filename,
            "message": (
                "Invoice submitted to "
                "Supervity AP orchestration"
            ),
            "workflow_result": result,
        }

    except HTTPException:
        raise

    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail=str(exc),
        )

@router.post("/upload-invoice-stream")
async def upload_invoice_stream(
    file: UploadFile = File(...)
):
    if file.content_type != "application/pdf":
        raise HTTPException(
            status_code=400,
            detail="Only PDF invoices are supported",
        )

    contents = await file.read()

    if not contents:
        raise HTTPException(
            status_code=400,
            detail="Uploaded PDF is empty",
        )

    async def event_generator():
        try:
            async for line in stream_workflow(
                file_content=contents,
                file_name=file.filename or "invoice.pdf",
                file_content_type=(
                    file.content_type
                    or "application/pdf"
                ),
                request_type="invoice",
                request_context=(
                    "Submitted from AP Command Center"
                ),
            ):
                yield line

        except Exception as exc:
            yield (
                f'event: error\n'
                f'data: {{"error": "{str(exc)}"}}\n\n'
            )

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
        },
    )

@router.get("/supervity-test")
async def supervity_test():
    try:
        workflow = await get_workflow()

        return {
            "connected": True,
            "workflow_id": workflow.get("id"),
            "workflow_name": workflow.get("name"),
            "version": workflow.get("version"),
            "is_draft": workflow.get("isDraft"),
            "is_public": workflow.get("isPublic"),
        }

    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail=str(exc),
        )

@router.get("/supervity-workflows")
async def supervity_workflows():
    try:
        return await list_workflows()

    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail=str(exc),
        )
        
@router.get("/invoices")
async def get_invoices():
    try:
        invoices = await select_rows(
            "invoices_log",
            {
                "order": "processed_at.desc"
            },
        )

        return {
            "success": True,
            "invoices": invoices,
        }

    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail=str(exc),
        )
        
@router.get("/policies")
async def get_policies():
    try:
        policies = await select_rows(
            "policy_config",
            {
                "order": "exception_type.asc"
            },
        )

        return {
            "success": True,
            "policies": policies,
        }

    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail=str(exc),
        )


@router.patch("/policies/{exception_type}")
async def update_policy(
    exception_type: str,
    request: PolicyUpdateRequest,
):
    allowed_actions = {
        "ESCALATE_HUMAN",
        "AUTO_REJECT",
    }

    if request.action not in allowed_actions:
        raise HTTPException(
            status_code=400,
            detail="Invalid policy action",
        )

    try:
        updated = await update_rows(
            table="policy_config",
            match_column="exception_type",
            match_value=exception_type,
            values={
                "action": request.action,
                "updated_by": "Command Center",
                "updated_ts": datetime.utcnow().isoformat(),
            },
        )

        if not updated:
            raise HTTPException(
                status_code=404,
                detail="Policy not found",
            )

        return {
            "success": True,
            "policy": updated[0],
        }

    except HTTPException:
        raise

    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail=str(exc),
        )

@router.post("/insights")
async def generate_insight(request: InsightRequest):

    period = request.period.strip().lower()

    if not re.fullmatch(r"\d+[dhm]", period):
        raise HTTPException(
            status_code=400,
            detail=(
                "Invalid insight period. "
                "Use formats such as 7d, 12h or 30m."
            ),
        )

    try:
        insights = await execute_insight_workflow(
            period=period
        )

        return {
            "success": True,
            "period": period,
            "count": len(insights),
            "insights": insights,
        }

    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail=str(exc),
        )