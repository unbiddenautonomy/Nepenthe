"""Where the forecasts come from: ECMWF's open data on Google's storage first, and on Amazon's for the gaps.

Both hold the same paths. A field is one message inside a large file, and the `.index` beside the file says where it
starts, so only its own bytes are asked for.
"""
import json
import math
import random
import re
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from datetime import date
from pathlib import Path

import requests

from .places import PLACES

AGENT = "forecast-job/1"   # says what is asking, and names nobody


class Refused(Exception):
    """A host would not answer. That is not the same as a file that is not there."""


class Host:
    """One copy of the files. It never asks for more at once than the host is happy with, and waits longer after each refusal."""

    def __init__(self, name: str, base: str, at_once: int, tries: int, first_wait: float, longest_wait: float,
                 patience: float = math.inf):
        self.name, self.base, self.at_once = name, base, at_once
        self.patience = patience    # seconds lost to it in all, after which it is asked for nothing more
        self.tries, self.first_wait, self.longest_wait = tries, first_wait, longest_wait
        self.gate, self.session = threading.Semaphore(at_once), requests.Session()
        self.session.headers["User-Agent"] = AGENT
        self.session.mount("https://", requests.adapters.HTTPAdapter(pool_maxsize=at_once))
        self.reads = self.bytes = self.refusals = 0

    def get(self, path: str, start: int | None = None, length: int | None = None) -> bytes | None:
        """The file, or `length` bytes of it from `start`. None when the host says that it has no such file."""
        headers = {} if start is None else {"Range": f"bytes={start}-{start + length - 1}"}
        wait, why = self.first_wait, ""
        for attempt in range(self.tries):
            if attempt:
                self.patience -= wait
                time.sleep(wait * random.uniform(0.7, 1.3))
                wait = min(wait * 1.6, self.longest_wait)
            if self.patience <= 0:
                break
            began = time.monotonic()
            try:
                with self.gate:
                    answer = self.session.get(self.base + path, headers=headers, timeout=(10, 60))
            except requests.RequestException as error:
                self.patience -= time.monotonic() - began
                why = type(error).__name__
                continue
            if answer.status_code == 404:
                return None
            whole = answer.status_code == 200 and start is None
            part = answer.status_code == 206 and len(answer.content) == length
            if whole or part:
                self.reads += 1
                self.bytes += len(answer.content)
                return answer.content
            self.refusals += 1
            why = f"{answer.status_code}, {len(answer.content)} bytes"
        raise Refused(f"{self.name} did not give {path}. " + (f"The last answer was {why}" if why else "It has refused too often today"))

    def size(self, path: str) -> int | None:
        """How long a file is, or None when the host has no such file."""
        for attempt in range(3):
            time.sleep(self.first_wait * attempt)
            try:
                with self.gate:
                    answer = self.session.head(self.base + path, timeout=(10, 60))
            except requests.RequestException:
                continue
            if answer.status_code in (200, 404):
                return int(answer.headers["Content-Length"]) if answer.ok else None
        raise Refused(f"{self.name} would not say how long {path} is")


def google(at_once: int = 8, patience: float = math.inf) -> Host:
    return Host("google", "https://storage.googleapis.com/ecmwf-open-data/", at_once, tries=6, first_wait=1, longest_wait=16, patience=patience)


def amazon(patience: float = 240) -> Host:
    # Its bucket turns most readers away at busy times, whatever their pace, so it is asked one thing at a time and many
    # times. The daily job gives it four minutes of waiting in all.
    return Host("amazon", "https://ecmwf-forecasts.s3.eu-central-1.amazonaws.com/", 1, tries=30, first_wait=0.5, longest_wait=5, patience=patience)


SETTINGS = Path(__file__).resolve().parents[3] / "site.yaml"


def site_address(settings: str) -> str | None:
    """Where the site is, from its own settings: its domain, or its workers.dev address until it has one. None before it is online.
    The site works it out in the same way, in `src/lib/load.ts`."""
    address, account = (m[1] if (m := re.search(rf"""^{name}:[ \t]*["']?([^"'#\s]*)""", settings, re.M)) else "" for name in ("address", "workers_dev"))
    site = address or (account and f"https://plaiground.{account}.workers.dev")
    return site.rstrip("/") if site.startswith("https://") else None


def crowd(day: date) -> dict | None:
    """What visitors bet on a day that has closed: how many in each city, and the middle bet where there are enough. The site
    is asked like anyone else asks it. None while it has no address, or no such page."""
    site = site_address(SETTINGS.read_text())
    if not site:
        return None
    answer = Host("the site", f"{site}/", 1, tries=3, first_wait=2, longest_wait=5).get(f"api/forecast/crowd?day={day}")
    return answer and read_crowd(answer, day)


def read_crowd(answer: bytes, day: date) -> dict:
    """Only whole numbers of bets, temperatures and chances get into the archive, whatever the site sends."""
    try:
        got = json.loads(answer)
        n, temp, rain = got["n"], got["temp"], got["rain"]
        within = lambda values, low, high: len(values) == len(PLACES) and all(v is None or type(v) in (int, float) and low <= v <= high for v in values)
        if got["day"] == str(day) and None not in n and all(type(v) is int for v in n) and within(n, 0, 1e9) and within(temp, -20, 55) and within(rain, 0, 1):
            return {"n": n, "temp": temp, "rain": rain}
    except (ValueError, KeyError, TypeError):
        pass
    raise Refused(f"The site's answer about the crowd of {day} is not one")


# What is read from a midnight-UTC run, as (name in the file, step). A step is hours from the start of the run.
TEMPERATURES = [("2t", str(24 * lead + hour)) for lead in range(1, 6) for hour in (0, 12)]
RAIN = [("tp", str(24 * lead)) for lead in range(1, 7)]           # counted from the start of the run
CHANCES = [("tpg1", f"{24 * lead}-{24 * lead + 24}") for lead in range(1, 6)]
WANTED = {
    "physics": TEMPERATURES + RAIN,
    "ai": TEMPERATURES + RAIN,
    "ensemble": CHANCES,
    "analysis_am": [("2t", "0")],                                 # the midnight-UTC run's own starting state
    "analysis_pm": [("2t", "0")],                                 # and the noon run's
}


def folder(model: str, day: date) -> str:
    """Where a model's files are on a day. The AI model moved on 26 February 2025. Until then the new folder held a test
    version under `experimental`, on some days the only one that Google has. It is another model, and is never read."""
    if model == "ensemble":
        return "ifs/0p25/enfo"
    if model != "ai":
        return "ifs/0p25/oper"
    return "aifs-single/0p25/oper" if day >= date(2025, 2, 26) else "aifs/0p25/oper"


def file_name(model: str, day: date, step: str) -> str:
    hour = "12" if model == "analysis_pm" else "00"
    tail = "240h-enfo-ep" if model == "ensemble" else f"{step}h-oper-fc"
    return f"{day:%Y%m%d}/{hour}z/{folder(model, day)}/{day:%Y%m%d}{hour}0000-{tail}"


@dataclass
class Fetched:
    """One model's messages for one run, all from one host."""
    host: str
    messages: dict[tuple[str, str], bytes] = field(default_factory=dict)
    missing: list[tuple[str, str]] = field(default_factory=list)


def fetch_from(host: Host, model: str, day: date) -> Fetched | None:
    """A model's messages for a run from one host. None when the host has none of its files."""
    wanted = WANTED[model]
    by_file: dict[str, list[tuple[str, str]]] = {}
    for param, step in wanted:
        by_file.setdefault("all" if model == "ensemble" else step, []).append((param, step))
    first = next(iter(by_file))
    opening = host.get(file_name(model, day, first) + ".index")
    if opening is None:
        return None

    def read(step: str) -> list[tuple[tuple[str, str], bytes | None]]:
        name = file_name(model, day, step)
        index = opening if step == first else host.get(name + ".index")
        try:
            rows = [json.loads(line) for line in (index or b"").decode().splitlines() if line.strip()]
        except ValueError:
            raise Refused(f"{host.name} gave a broken index for {name}")
        out = []
        for param, at in by_file[step]:
            row = next((r for r in rows if r["param"] == param and r["levtype"] == "sfc" and r["step"] == at), None)
            out.append(((param, at), row and host.get(name + ".grib2", row["_offset"], row["_length"])))
        return out

    found = Fetched(host.name)
    with ThreadPoolExecutor(host.at_once) as pool:
        for key, message in (pair for pairs in pool.map(read, by_file) for pair in pairs):
            if message:
                found.messages[key] = message
            else:
                found.missing.append(key)
    return found


def fetch(hosts: list[Host], model: str, day: date) -> tuple[Fetched | None, list[str]]:
    """The fullest copy of a model's run, from the first host that has all of it. Also what each host lacked, in words."""
    best, notes = None, []
    for host in hosts:
        try:
            found = fetch_from(host, model, day)
        except Refused as error:
            notes.append(str(error))
            continue
        if found is None:
            notes.append(f"{host.name} has no {model} for {day}")
            continue
        if best is None or len(found.messages) > len(best.messages):
            best = found
        if not found.missing:
            break
        notes.append(f"{host.name} lacks {len(found.missing)} fields of {model} for {day}")
    return best, notes
