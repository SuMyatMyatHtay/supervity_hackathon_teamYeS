import os
import json
import httpx


async def stream_workflow(
    file_content: bytes,
    file_name: str,
    file_content_type: str = "application/pdf",
    request_type: str = "invoice",
    request_context: str = "Submitted from AP Command Center",
):
    if not SUPERVITY_WORKFLOW_ID:
        raise RuntimeError(
            "SUPERVITY_WORKFLOW_ID is not configured"
        )

    supabase_url = os.getenv("SUPABASE_URL")
    supabase_key = os.getenv("SUPABASE_TOKEN")

    if not supabase_url or not supabase_key:
        raise RuntimeError(
            "Supabase environment variables are not configured"
        )

    url = (
        f"{SUPERVITY_BASE_URL}"
        "/api/v1/workflow-runs/execute/stream"
    )

    multipart_data = {
        "workflowId": (
            None,
            SUPERVITY_WORKFLOW_ID,
        ),

        "inputs[request_type]": (
            None,
            request_type,
        ),

        "inputs[request_document]": (
            file_name,
            file_content,
            file_content_type,
        ),

        "inputs[request_context]": (
            None,
            request_context,
        ),

        "envs[SUPABASE_URL]": (
            None,
            supabase_url,
        ),

        "envs[SUPABASE_KEY]": (
            None,
            supabase_key,
        ),
    }

    async with httpx.AsyncClient(
        timeout=None
    ) as client:

        async with client.stream(
            "POST",
            url,
            headers=_headers(),
            files=multipart_data,
        ) as response:

            if response.is_error:
                body = await response.aread()

                raise RuntimeError(
                    f"Supervity returned "
                    f"{response.status_code}: "
                    f"{body.decode(errors='replace')}"
                )

            async for chunk in response.aiter_bytes():
                yield chunk


SUPERVITY_BASE_URL = os.getenv(
    "SUPERVITY_BASE_URL",
    "https://auto-workflow-api.supervity.ai"
)

SUPERVITY_API_KEY = os.getenv("SUPERVITY_API_KEY")
SUPERVITY_WORKFLOW_ID = os.getenv("SUPERVITY_WORKFLOW_ID")
SUPERVITY_ACTIVE_ORG = os.getenv("SUPERVITY_ACTIVE_ORG")
SUPERVITY_INSIGHTS_WORKFLOW_ID = os.getenv("SUPERVITY_INSIGHTS_WORKFLOW_ID")

def _headers():
    if not SUPERVITY_API_KEY:
        raise RuntimeError(
            "SUPERVITY_API_KEY is not configured"
        )

    if not SUPERVITY_ACTIVE_ORG:
        raise RuntimeError(
            "SUPERVITY_ACTIVE_ORG is not configured"
        )

    return {
        "Authorization": (
            f"Bearer {SUPERVITY_API_KEY}"
        ),
        "x-active-org": SUPERVITY_ACTIVE_ORG,
        "x-source": "external",
    }

def extract_insight_results(result: dict):
    """
    Always return a list of insight dictionaries.

    Supports:
    - one insight object
    - a list of insight objects
    - {"insights": [...]}
    - JSON stored inside a workflow activity output
    """

    def normalize(value):
        if isinstance(value, list):
            return [
                item
                for item in value
                if isinstance(item, dict)
                and "title" in item
            ]

        if isinstance(value, dict):
            # Preferred multi-insight format
            if isinstance(value.get("insights"), list):
                return [
                    item
                    for item in value["insights"]
                    if isinstance(item, dict)
                    and "title" in item
                ]

            # Single insight format
            if "title" in value:
                return [value]

        return []


    # 1. Direct response
    direct = normalize(result)

    if direct:
        return direct


    # 2. Wrapped workflow result
    workflow_run = result.get("workflowRun")

    if isinstance(workflow_run, dict):
        activity_runs = workflow_run.get(
            "activityRuns",
            []
        )

        # Read backwards so the final output is checked first
        for activity in reversed(activity_runs):
            outputs = activity.get(
                "outputs",
                {}
            )

            output = outputs.get("output")

            if not output:
                continue

            # Output already JSON/dict/list
            normalized = normalize(output)

            if normalized:
                return normalized

            # Output is JSON string
            if isinstance(output, str):
                try:
                    parsed = json.loads(output)

                    normalized = normalize(parsed)

                    if normalized:
                        return normalized

                except json.JSONDecodeError:
                    continue


    raise RuntimeError(
        "Could not find structured insight output "
        "in Supervity response"
    )


async def execute_workflow(
    file_content: bytes,
    file_name: str,
    file_content_type: str = "application/pdf",
    request_type: str = "invoice",
    request_context: str = "Submitted from AP Command Center",
):
    if not SUPERVITY_WORKFLOW_ID:
        raise RuntimeError(
            "SUPERVITY_WORKFLOW_ID is not configured"
        )

    url = (
        f"{SUPERVITY_BASE_URL}"
        "/api/v1/workflow-runs/execute"
    )

    supabase_url = os.getenv("SUPABASE_URL")
    supabase_key = os.getenv("SUPABASE_TOKEN")

    if not supabase_url or not supabase_key:
        raise RuntimeError(
            "Supabase environment variables are not configured"
        )

    multipart_data = {
        "workflowId": (
            None,
            SUPERVITY_WORKFLOW_ID,
        ),

        "inputs[request_type]": (
            None,
            request_type,
        ),

        "inputs[request_document]": (
            file_name,
            file_content,
            file_content_type,
        ),

        "inputs[request_context]": (
            None,
            request_context,
        ),

        "envs[SUPABASE_URL]": (
            None,
            supabase_url,
        ),

        "envs[SUPABASE_KEY]": (
            None,
            supabase_key,
        ),
    }

    async with httpx.AsyncClient(
        timeout=300.0
    ) as client:
        response = await client.post(
            url,
            headers=_headers(),
            files=multipart_data,
        )

    if response.is_error:
        raise RuntimeError(
            f"Supervity returned "
            f"{response.status_code}: "
            f"{response.text}"
        )

    try:
        return response.json()
    except Exception:
        return {
            "status_code": response.status_code,
            "response": response.text,
        }


async def get_workflow():
    if not SUPERVITY_WORKFLOW_ID:
        raise RuntimeError(
            "SUPERVITY_WORKFLOW_ID is not configured"
        )

    url = (
        f"{SUPERVITY_BASE_URL}"
        f"/api/v1/workflows/"
        f"{SUPERVITY_WORKFLOW_ID}"
    )

    async with httpx.AsyncClient(
        timeout=30.0
    ) as client:
        response = await client.get(
            url,
            headers=_headers(),
        )

    if response.is_error:
        raise RuntimeError(
            f"Supervity workflow lookup failed "
            f"{response.status_code}: "
            f"{response.text}"
        )

    return response.json()

async def list_workflows():
    url = (
        f"{SUPERVITY_BASE_URL}"
        "/api/v1/workflows"
    )

    async with httpx.AsyncClient(timeout=30.0) as client:
        response = await client.get(
            url,
            headers=_headers(),
            params={
                "page": 1,
                "limit": 100,
            },
        )

    if response.is_error:
        raise RuntimeError(
            f"Supervity workflow list failed "
            f"{response.status_code}: "
            f"{response.text}"
        )

    return response.json()

async def update_rows(
    table: str,
    match_column: str,
    match_value,
    values: dict,
):
    url = (
        f"{SUPABASE_URL}/rest/v1/{table}"
    )

    params = {
        match_column: f"eq.{match_value}"
    }

    headers = {
        **_headers(),
        "Prefer": "return=representation",
    }

    async with httpx.AsyncClient(timeout=30.0) as client:
        response = await client.patch(
            url,
            headers=headers,
            params=params,
            json=values,
        )

    if response.is_error:
        raise RuntimeError(
            f"Supabase update failed: "
            f"{response.status_code} {response.text}"
        )

    return response.json()


async def execute_insight_workflow(
    period: str = "1_week",
):
    if not SUPERVITY_INSIGHTS_WORKFLOW_ID:
        raise RuntimeError(
            "SUPERVITY_INSIGHTS_WORKFLOW_ID is not configured"
        )

    supabase_url = os.getenv("SUPABASE_URL")
    supabase_key = os.getenv("SUPABASE_TOKEN")

    if not supabase_url or not supabase_key:
        raise RuntimeError(
            "Supabase environment variables are not configured"
        )

    period_mapping = {
        "1_day": "1d",
        "2_days": "2d",
        "1_week": "7d",
        "1_month": "30d",
    }

    time_range = period_mapping.get(
        period,
        "1 week",
    )

    url = (
        f"{SUPERVITY_BASE_URL}"
        "/api/v1/workflow-runs/execute"
    )

    data = {
        "workflowId": SUPERVITY_INSIGHTS_WORKFLOW_ID,

        # Must match the Supervity input name
        "inputs[time_range]": time_range,

        "envs[SUPABASE_URL]": supabase_url,
        "envs[SUPABASE_KEY]": supabase_key,
    }

    async with httpx.AsyncClient(
        timeout=180.0
    ) as client:
        response = await client.post(
            url,
            headers=_headers(),
            data=data,
        )

    if response.is_error:
        raise RuntimeError(
            f"Supervity returned "
            f"{response.status_code}: "
            f"{response.text}"
        )

    result = response.json()

    return extract_insight_results(result)