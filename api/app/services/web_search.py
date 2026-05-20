from __future__ import annotations

import re
import asyncio
from urllib.parse import parse_qs, urlencode, unquote, urlparse
import urllib.request

from pydantic import BaseModel
import httpx


class WebSearchResult(BaseModel):
    title: str
    url: str
    content: str


def _compact(value: str, limit: int = 260) -> str:
    normalized = " ".join(value.split())
    if len(normalized) <= limit:
        return normalized
    return f"{normalized[:limit]}..."


def _decode_duckduckgo_url(value: str) -> str:
    parsed = urlparse(value)
    if "duckduckgo.com" not in parsed.netloc or parsed.path != "/l/":
        return value

    target = parse_qs(parsed.query).get("uddg", [""])[0]
    return unquote(target) if target else value


def _parse_jina_duckduckgo_markdown(markdown: str, max_results: int) -> list[WebSearchResult]:
    results: list[WebSearchResult] = []
    pattern = re.compile(r"^## \[(?P<title>[^\]]+)\]\((?P<url>[^)]+)\)", re.MULTILINE)
    matches = list(pattern.finditer(markdown))
    for index, match in enumerate(matches):
        title = re.sub(r"\s+", " ", match.group("title")).strip()
        url = _decode_duckduckgo_url(match.group("url").strip())
        section_start = match.end()
        section_end = matches[index + 1].start() if index + 1 < len(matches) else len(markdown)
        section = markdown[section_start:section_end]
        snippet = ""
        for line in section.splitlines():
            line = line.strip()
            if not line or line.startswith("[![") or line.startswith("[") and "](" in line and "Image" in line:
                continue
            if line.startswith("[") and "](" in line:
                snippet = re.sub(r"^\[|\]\([^)]+\)$", "", line).strip()
                break
            if not line.startswith("http"):
                snippet = line
                break

        if title and url and url.startswith("http"):
            results.append(WebSearchResult(title=title, url=url, content=_compact(snippet)))
        if len(results) >= max(1, min(max_results, 8)):
            break
    return results


def _duckduckgo_jina_endpoints(query: str) -> list[str]:
    encoded = urlencode({"q": query})
    return [
        f"https://r.jina.ai/http://duckduckgo.com/html/?{encoded}",
        f"https://r.jina.ai/http://duckduckgo.com/lite/?{encoded}",
    ]


async def search_duckduckgo_jina(*, query: str, max_results: int = 4) -> list[WebSearchResult]:
    headers = {"User-Agent": "Mozilla/5.0"}
    endpoints = _duckduckgo_jina_endpoints(query)
    last_error: Exception | None = None

    def fetch(endpoint: str) -> str:
        request = urllib.request.Request(endpoint, headers=headers)
        with urllib.request.urlopen(request, timeout=8) as response:
            return response.read().decode("utf-8", "ignore")

    tasks = [asyncio.create_task(asyncio.to_thread(fetch, endpoint)) for endpoint in endpoints]
    try:
        for task in asyncio.as_completed(tasks, timeout=9):
            try:
                markdown = await task
                results = _parse_jina_duckduckgo_markdown(markdown, max_results)
                if results:
                    return results
            except Exception as error:  # pragma: no cover - network stability branch
                last_error = error
    except asyncio.TimeoutError as error:  # pragma: no cover - network stability branch
        last_error = error
    finally:
        for task in tasks:
            if not task.done():
                task.cancel()

    if last_error:
        message = str(last_error) or last_error.__class__.__name__
        raise RuntimeError(f"DuckDuckGo/Jina 兜底检索失败：{message}") from last_error
    raise RuntimeError("DuckDuckGo/Jina 兜底检索没有返回可解析结果。")


async def search_searxng(*, base_url: str, query: str, max_results: int = 4) -> list[WebSearchResult]:
    endpoint = base_url.rstrip("/") + "/search"
    params = {
        "q": query,
        "format": "json",
        "language": "zh-CN",
        "safesearch": "1",
    }

    timeout = httpx.Timeout(connect=1.2, read=2.8, write=1.0, pool=1.0)
    try:
        async with httpx.AsyncClient(timeout=timeout, trust_env=False) as client:
            response = await client.get(endpoint, params=params)
            response.raise_for_status()
            payload = response.json()
    except httpx.ConnectError as error:
        raise RuntimeError("无法连接本地 SearXNG，请确认 8888 端口服务已启动。") from error
    except httpx.TimeoutException as error:
        raise RuntimeError("SearXNG 响应超时，已判定本轮不可用。") from error
    except httpx.HTTPStatusError as error:
        status_code = error.response.status_code
        raise RuntimeError(f"SearXNG 返回 {status_code}，本地服务或上游搜索源异常。") from error
    except ValueError as error:
        raise RuntimeError("SearXNG 返回内容不是 JSON。") from error

    rows = []
    for item in payload.get("results", [])[: max(1, min(max_results, 8))]:
        title = str(item.get("title") or "").strip()
        url = str(item.get("url") or "").strip()
        content = str(item.get("content") or item.get("snippet") or "").strip()
        if title and url:
            rows.append(WebSearchResult(title=title, url=url, content=_compact(content)))
    return rows


def format_search_results(results: list[WebSearchResult]) -> str:
    if not results:
        return "联网检索开启，但没有返回可用结果。"

    return "\n".join(
        f"- {result.title}: {result.content} 来源: {result.url}"
        for result in results
    )
