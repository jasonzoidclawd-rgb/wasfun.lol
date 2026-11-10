"""HTTP transport for AramHex's public statistics files (keyless, GitHub raw).

`fetch_version_payload` reads latest.json from `main` once and pins the refresh
to that release's tag (`data-v<seq>`): every other file comes from the tag, so a
release published mid-refresh can never mix into this one. Each file is checked
against the SHA-256 latest.json lists for it before it is parsed.

hero_augments.json carries every champion's rows (about 2 MB), so it is read
once with the global payload and each champion's payload is a slice of it:
the per-champion loop makes no requests.

Failure policy (the lane promotes nothing when any request ultimately fails)
is AramkitHttpClient's: 403/429 at once, 5xx and timeouts with bounded
backoff, other 4xx at once, non-JSON at once. A checksum mismatch is a
MalformedResponse.
"""

from __future__ import annotations

import hashlib
import json

from aramgg_client import MalformedResponse
from aramhex_contract import LATEST_URL, RAW_HOST, REPO
from aramkit_client import AramkitHttpClient

FILES = ("augments.json", "hero_augments.json", "heroes.json", "hero_spells.json")


class AramhexHttpClient(AramkitHttpClient):
    """`AramggRawClient` over raw.githubusercontent.com/czgreat/aramhex-data."""

    def __init__(self, **kwargs) -> None:
        kwargs.setdefault("high_bracket", None)
        super().__init__(**kwargs)
        self.release: dict | None = None
        self._files: dict[str, object] = {}

    # ── the four capabilities (AramggRawClient) ────────────────────────────
    def fetch_version_payload(self) -> object:
        """latest.json. The first call pins the refresh; later calls (the lane re-reads the release
        after the per-champion loop) return the pinned release, which the tag keeps unchanged."""
        if self.release is None:
            latest = self._get(LATEST_URL)
            if not isinstance(latest, dict):
                raise MalformedResponse(f"{LATEST_URL}: not an object")
            self.release = latest
        return self.release

    def fetch_global_augment_payload(self) -> object:
        return {"augments": self._file("augments.json"), "heroAugments": self._file("hero_augments.json")}

    def fetch_champion_index_payload(self) -> object:
        return self._file("heroes.json")

    def fetch_champion_detail_payload(self, source_champion_id: str) -> object:
        cid = str(source_champion_id)
        if not cid.isdigit():
            raise ValueError(f"champion id {source_champion_id!r} is not a Riot numeric key")
        augments = self._file("hero_augments.json")
        spells = self._file("hero_spells.json")
        return {"champion": cid,
                "augments": augments.get(cid) if isinstance(augments, dict) else None,
                "spells": spells.get(cid) if isinstance(spells, dict) else None}

    # ── transport ──────────────────────────────────────────────────────────
    def file_url(self, name: str) -> str:
        if self.release is None:
            raise RuntimeError("fetch_version_payload must run first: no release pinned")
        return f"{RAW_HOST}/{REPO}/data-v{self.release.get('seq')}/{self.release.get('path')}/{name}"

    def _file(self, name: str) -> object:
        if name not in self._files:
            url = self.file_url(name)
            text = self._get(url, parse=False)
            want = ((self.release or {}).get("files") or {}).get(name, {}).get("sha256")
            got = hashlib.sha256(text.encode("utf-8")).hexdigest()
            if not want or got != want:
                raise MalformedResponse(f"{url}: SHA-256 {got[:12]} does not match latest.json ({str(want)[:12]})")
            try:
                self._files[name] = json.loads(text)
            except ValueError:
                raise MalformedResponse(f"{url}: response is not JSON") from None
        return self._files[name]
