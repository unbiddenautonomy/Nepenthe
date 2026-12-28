"""The site's own store on Cloudflare. The job fills it after every run, so that a new forecast is on the page within a minute
and without a new build of the site.

It takes the two secrets that the site is deployed with, and the store itself, which the site's first deploy makes. Until
both are there nothing is sent, and the page uses the copy that was built into the site.
"""
import base64
import json
import os
import time
from collections.abc import Callable
from datetime import date
from pathlib import Path

import requests

from . import wide
from .archive import Archive
from .sources import AGENT, Refused

NAME = "plaiground-forecast"     # what a deploy calls it: the site's Worker, and then the binding in wrangler.jsonc
DECIDES = "today.json"           # the page asks for this one first, and takes all the others from the same place
WHOLE = "forecast.json"


class Store:
    def __init__(self, account: str, token: str, session: requests.Session | None = None, wait: float = 3):
        self.at, self.session, self.wait = f"https://api.cloudflare.com/client/v4/accounts/{account}/storage/kv/namespaces", session or requests.Session(), wait
        self.session.headers.update({"User-Agent": AGENT, "Authorization": f"Bearer {token}"})

    def _ask(self, method: str, path: str = "", **more) -> requests.Response:
        """Three tries. What went wrong is told without the address, which has the account's number in it."""
        for attempt in range(3):
            time.sleep(self.wait * attempt)
            try:
                answer = self.session.request(method, self.at + path, timeout=(10, 120), **more)
            except requests.RequestException as error:
                why = type(error).__name__
                continue
            if answer.ok or answer.status_code == 404:
                return answer
            why = str(answer.status_code)
            if answer.status_code < 500 and answer.status_code != 429:
                break
        raise Refused(f"Cloudflare did not take the job's request. The last answer was {why}")

    def open(self) -> bool:
        """Finds the store by its name. False when the site has not made it yet."""
        page, found = 1, []
        while True:
            some = self._ask("GET", params={"per_page": 100, "page": page}).json()["result"] or []
            found += [each["id"] for each in some if each["title"] == NAME]
            if found or len(some) < 100:
                break
            page += 1
        self.at += f"/{found[0]}" if found else ""
        return bool(found)

    def read(self, name: str) -> bytes | None:
        answer = self._ask("GET", f"/values/{requests.utils.quote(name, safe='')}")
        return None if answer.status_code == 404 else answer.content

    def write(self, files: dict[str, bytes]) -> None:
        pairs = [{"key": name, "value": base64.b64encode(data).decode(), "base64": True} for name, data in files.items()]
        while pairs:
            got = self._ask("PUT", "/bulk", json=pairs).json()["result"] or {}
            left = [pair for pair in pairs if pair["key"] in (got.get("unsuccessful_keys") or [])]
            if len(left) == len(pairs):
                raise Refused(f"Cloudflare did not keep {left[0]['key']}")
            pairs = left


def from_environment() -> Store | None:
    account, token = (os.environ.get(f"CLOUDFLARE_{name}", "").strip() for name in ("ACCOUNT_ID", "API_TOKEN"))
    return Store(account, token) if account and token else None


def fill(store: Store, archive: Archive, site: Path, make: Callable[[date, Path], bool] = wide.make) -> str:
    """Sends the page's files, and says what it did. The whole forecast is read once for each run, when all of it is out."""
    if not store.open():
        return "The site has no store yet, so the page uses the copy that was built into it"
    runs = archive.all("runs")
    if not runs:
        return "No forecast is saved yet, so the site's store stays empty for now"
    of = lambda text: json.loads(text or "{}").get("run")
    newest, mine = runs[-1], site / WHOLE
    there = of(store.read(WHOLE))
    if str(newest) not in (there, of(mine.read_text() if mine.exists() else None)):
        make(newest, site)
    if there is None and not mine.exists():
        return "The whole forecast is not out yet, so the site's store stays empty for now"
    files = {path.relative_to(site).as_posix(): path.read_bytes() for path in sorted(site.rglob("*")) if path.suffix in (".json", ".bin")}
    last = files.pop(DECIDES)
    store.write(files)
    # Only now, so that a new forecast never stands beside an old league.
    store.write({DECIDES: last})
    return f"Put {len(files) + 1} files into the site's store"
