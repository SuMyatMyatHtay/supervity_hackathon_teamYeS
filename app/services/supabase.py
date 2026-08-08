import os

import httpx
import uuid 


SUPABASE_URL = os.getenv("SUPABASE_URL")
SUPABASE_TOKEN = os.getenv("SUPABASE_TOKEN")


def _headers():
    if not SUPABASE_URL or not SUPABASE_TOKEN:
        raise RuntimeError("Supabase environment variables are not configured")

    return {
        "apikey": SUPABASE_TOKEN,
        "Authorization": f"Bearer {SUPABASE_TOKEN}",
        "Content-Type": "application/json",
    }


async def select_rows(
    table: str,
    params: dict | None = None,
):
    query_params = {"select": "*"}

    if params:
        query_params.update(params)

    async with httpx.AsyncClient(timeout=30.0) as client:
        response = await client.get(
            f"{SUPABASE_URL}/rest/v1/{table}",
            headers=_headers(),
            params=query_params,
        )

    response.raise_for_status()
    return response.json()


async def upload_invoice_file(
    filename: str,
    content: bytes,
    content_type: str = "application/pdf",
):
    if not SUPABASE_URL or not SUPABASE_TOKEN:
        raise RuntimeError(
            "Supabase environment variables are not configured"
        )

    safe_filename = filename.replace(" ", "_")

    object_path = (
        f"{uuid.uuid4()}-{safe_filename}"
    )

    url = (
        f"{SUPABASE_URL}/storage/v1/object/"
        f"invoice-files/{object_path}"
    )

    headers = {
        "apikey": SUPABASE_TOKEN,
        "Authorization": f"Bearer {SUPABASE_TOKEN}",
        "Content-Type": content_type,
        "x-upsert": "false",
    }

    async with httpx.AsyncClient(timeout=60.0) as client:
        response = await client.post(
            url,
            headers=headers,
            content=content,
        )

    if response.is_error:
        raise RuntimeError(
            f"Supabase Storage upload failed: "
            f"{response.status_code} {response.text}"
        )

    return object_path

async def create_signed_invoice_url(
    object_path: str,
    expires_in: int = 3600,
):
    url = (
        f"{SUPABASE_URL}/storage/v1/object/sign/"
        f"invoice-files/{object_path}"
    )

    headers = {
        "apikey": SUPABASE_TOKEN,
        "Authorization": f"Bearer {SUPABASE_TOKEN}",
        "Content-Type": "application/json",
    }

    payload = {
        "expiresIn": expires_in
    }

    async with httpx.AsyncClient(timeout=30.0) as client:
        response = await client.post(
            url,
            headers=headers,
            json=payload,
        )

    if response.is_error:
        raise RuntimeError(
            f"Signed URL creation failed: "
            f"{response.status_code} {response.text}"
        )

    data = response.json()

    signed_path = data.get("signedURL")

    if not signed_path:
        raise RuntimeError(
            "Supabase did not return a signed URL"
        )

    if signed_path.startswith("http"):
        return signed_path

    return f"{SUPABASE_URL}/storage/v1{signed_path}"

async def update_rows(
    table: str,
    match_column: str,
    match_value,
    values: dict,
):
    url = f"{SUPABASE_URL}/rest/v1/{table}"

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