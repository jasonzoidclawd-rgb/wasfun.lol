"""Service-key request headers for server-side Supabase REST callers."""


def supabase_service_headers(key: str) -> dict[str, str]:
    headers = {"apikey": key}
    if not key.startswith("sb_secret_"):
        headers["Authorization"] = f"Bearer {key}"
    return headers
