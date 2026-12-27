"""The archive: one file a run and one file a graded day, on a branch of its own. It is the only source of truth.

A run file is written once and never again, because the date of its commit is what proves that a forecast came before the
weather. A day file is written when the day is first graded, and once more when NOAA's station files settle it.
"""
import json
import os
import subprocess
import tempfile
import time
from datetime import date, datetime, timedelta, timezone
from pathlib import Path


def lines(data: dict, depth: int = 0) -> str:
    """JSON with one line for each forecaster, so that a change can be read as a change."""
    pad, rows = " " * (depth + 1), []
    for key, value in data.items():
        nested = isinstance(value, dict) and any(isinstance(v, list) for v in value.values())
        rows.append(f"{pad}{json.dumps(key)}: {lines(value, depth + 1) if nested else json.dumps(value, ensure_ascii=False, allow_nan=False)}")
    return "{\n" + ",\n".join(rows) + "\n" + " " * depth + "}"


class Archive:
    def __init__(self, root: Path, push: bool = False):
        self.root, self.push = Path(root), push

    def path(self, kind: str, day: date) -> Path:
        return self.root / kind / f"{day.year}" / f"{day}.json"

    def has(self, kind: str, day: date) -> bool:
        return self.path(kind, day).exists()

    def read(self, kind: str, day: date) -> dict | None:
        path = self.path(kind, day)
        return json.loads(path.read_text()) if path.exists() else None

    def all(self, kind: str) -> list[date]:
        return sorted(date.fromisoformat(p.stem) for p in (self.root / kind).glob("*/????-??-??.json"))

    def save_run(self, day: date, data: dict, kind: str = "runs") -> None:
        """`rivals` holds what comes some hours after ECMWF's own files, under the same rule."""
        if self.has(kind, day):
            raise FileExistsError(f"The run of {day} is already saved, and a saved run is never edited")
        self._write(self.path(kind, day), data)

    def save_day(self, day: date, data: dict) -> None:
        before = self.read("days", day)
        if before and not (before["state"] == "early" and data["state"] == "final"):
            raise FileExistsError(f"{day} is already graded as {before['state']}")
        self._write(self.path("days", day), data)

    def spent(self) -> dict[str, list]:
        """What the job has used, by day: how many times it ran, its minutes on GitHub's machines, and the megabytes it read."""
        path = self.root / "ledger.json"
        return json.loads(path.read_text()) if path.exists() else {}

    def spend(self, day: date, minutes: float, megabytes: float) -> None:
        runs, before, read = self.spent().get(str(day), [0, 0, 0])
        self._write(self.root / "ledger.json", self.spent() | {str(day): [runs + 1, round(before + minutes, 1), round(read + megabytes, 1)]})
        self.commit("What the job used")

    def _write(self, path: Path, data: dict) -> None:
        path.parent.mkdir(parents=True, exist_ok=True)
        part = path.with_suffix(".part")
        part.write_text(lines(data) + "\n")
        part.rename(path)

    def git(self, *words: str, **more: str) -> str:
        done = subprocess.run(["git", "-C", str(self.root), *words], capture_output=True, text=True, env=os.environ | more)
        if done.returncode:
            raise RuntimeError(f"git {words[0]}: {done.stderr.strip()}")
        return done.stdout

    def commit(self, message: str) -> None:
        """Commits what was just saved and sends it at once. It only ever adds to the branch."""
        if not self.push:
            return
        self.git("add", "-A")
        if not self.git("status", "--porcelain"):
            return
        self.git("commit", "-q", "-m", message)
        for wait in (2, 5, 15, None):
            try:
                self.git("push", "-q", "origin", "HEAD")
                return
            except RuntimeError:
                if wait is None:
                    raise
                time.sleep(wait)
                self.git("pull", "-q", "--rebase")

    def snapshot_due(self, branch: str, now: datetime, every: timedelta = timedelta(days=6, hours=12)) -> bool:
        """Whether a branch holds no snapshot of the page's files, or one of a week ago."""
        if not self.git("ls-remote", "origin", f"refs/heads/{branch}"):
            return True
        self.git("fetch", "-q", "--depth", "1", "origin", branch)
        return now - datetime.fromtimestamp(int(self.git("show", "-s", "--format=%ct", "FETCH_HEAD")), timezone.utc) >= every

    def snapshot(self, folder: Path, branch: str, now: datetime) -> None:
        """Puts a folder on a branch of its own, as one commit that replaces the last. The branch never grows, and the
        archive's own branch and files are not touched."""
        with tempfile.TemporaryDirectory() as spare:
            index = {"GIT_INDEX_FILE": f"{spare}/index"}
            self.git("--work-tree", str(Path(folder).resolve()), "add", "-A", "--force", ".", **index)
            tree = self.git("write-tree", **index).strip()
        commit = self.git("commit-tree", tree, "-m", f"The page's files on {now:%Y-%m-%d}", GIT_COMMITTER_DATE=now.isoformat(), GIT_AUTHOR_DATE=now.isoformat()).strip()
        self.git("push", "-q", "--force", "origin", f"{commit}:refs/heads/{branch}")
