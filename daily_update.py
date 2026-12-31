#!/usr/bin/env python3
"""Generate a daily GitHub update snapshot for the Chinese workbench.

Usage:
    python3 daily_update.py
    python3 daily_update.py --watchlist /path/to/watchlist.json

The script only reads public GitHub data. Set GITHUB_TOKEN in the environment
when you need a higher API rate limit. The token is never written to disk.
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import os
import pathlib
import sys
import tempfile
import urllib.error
import urllib.parse
import urllib.request
from typing import Any

ROOT = pathlib.Path(__file__).resolve().parent
DEFAULT_WATCHLIST = ROOT / "watchlist.json"
DEFAULT_OUTPUT = ROOT / "daily_snapshot.json"
API_ROOT = "https://api.github.com/repos"


def normalize_repo(value: str) -> str:
    value = value.strip()
    value = value.removeprefix("https://github.com/").removeprefix("http://github.com/")
    value = value.removeprefix("www.github.com/").removesuffix(".git").strip("/")
    parts = [part for part in value.split("/") if part]
    if len(parts) != 2 or any(not part.replace("-", "").replace("_", "").replace(".", "").isalnum() for part in parts):
        raise ValueError(f"仓库格式不正确：{value}")
    return "/".join(parts).lower()


def read_watchlist(path: pathlib.Path) -> list[str]:
    if not path.exists():
        return []
    with path.open("r", encoding="utf-8") as handle:
        source = json.load(handle)
    values = source.get("repos", []) if isinstance(source, dict) else source
    if not isinstance(values, list):
        raise ValueError("watchlist.json 的 repos 必须是数组")
    result: list[str] = []
    for value in values:
        if not isinstance(value, str):
            continue
        repo = normalize_repo(value)
        if repo not in result:
            result.append(repo)
    return result


def fetch_json(url: str) -> Any:
    headers = {
        "Accept": "application/vnd.github+json",
        "User-Agent": "github-chinese-workbench/1.0",
        "X-GitHub-Api-Version": "2022-11-28",
    }
    token = os.environ.get("GITHUB_TOKEN", "").strip()
    if token:
        headers["Authorization"] = f"Bearer {token}"
    request = urllib.request.Request(url, headers=headers)
    with urllib.request.urlopen(request, timeout=30) as response:
        return json.loads(response.read().decode("utf-8"))


def fetch_repo(repo: str) -> dict[str, Any]:
    encoded = urllib.parse.quote(repo, safe="/")
    base = f"{API_ROOT}/{encoded}"
    overview = fetch_json(base)
    commits = fetch_json(f"{base}/commits?per_page=5")
    releases = fetch_json(f"{base}/releases?per_page=3")
    issues = fetch_json(f"{base}/issues?state=open&sort=updated&direction=desc&per_page=5")
    return {
        **overview,
        "commits": commits,
        "releases": [item for item in releases if not item.get("draft")],
        "issues": [item for item in issues if not item.get("pull_request")],
        "fetchedAt": dt.datetime.now(dt.timezone.utc).isoformat(),
    }


def write_json_atomic(path: pathlib.Path, value: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile("w", encoding="utf-8", dir=path.parent, delete=False) as handle:
        json.dump(value, handle, ensure_ascii=False, indent=2)
        handle.write("\n")
        temp_name = handle.name
    pathlib.Path(temp_name).replace(path)


def main() -> int:
    parser = argparse.ArgumentParser(description="生成 GitHub 中文工作台的每日更新快照")
    parser.add_argument("--watchlist", type=pathlib.Path, default=DEFAULT_WATCHLIST)
    parser.add_argument("--output", type=pathlib.Path, default=DEFAULT_OUTPUT)
    args = parser.parse_args()

    try:
        repos = read_watchlist(args.watchlist)
    except (OSError, ValueError, json.JSONDecodeError) as error:
        print(f"读取关注清单失败：{error}", file=sys.stderr)
        return 2

    generated_at = dt.datetime.now(dt.timezone.utc).isoformat()
    snapshot: dict[str, Any] = {
        "generatedAt": generated_at,
        "repos": {},
        "failures": {},
        "source": "GitHub public API",
    }
    if not repos:
        write_json_atomic(args.output, snapshot)
        print("关注清单为空，已生成空快照：", args.output)
        return 0

    print(f"开始更新 {len(repos)} 个仓库…")
    for repo in repos:
        try:
            snapshot["repos"][repo] = fetch_repo(repo)
            print(f"✓ {repo}")
        except (urllib.error.URLError, urllib.error.HTTPError, TimeoutError, ValueError, json.JSONDecodeError) as error:
            snapshot["failures"][repo] = str(error)
            print(f"✗ {repo}：{error}", file=sys.stderr)

    write_json_atomic(args.output, snapshot)
    print("快照已写入：", args.output)
    return 1 if snapshot["failures"] else 0


if __name__ == "__main__":
    raise SystemExit(main())
