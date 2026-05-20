from __future__ import annotations

import base64
import shutil
import subprocess
import tempfile
from uuid import uuid4
import zipfile
from html import unescape
from pathlib import Path
from re import sub
from xml.etree import ElementTree


TEXT_EXTENSIONS = {"txt", "md", "csv"}
OFFICE_EXTENSIONS = {"doc", "docx", "ppt", "pptx", "xls", "xlsx"}
PREVIEW_CACHE_DIR = Path(tempfile.gettempdir()) / "mirrortalk_attachment_previews"


def _extension(filename: str) -> str:
    return Path(filename).suffix.lower().lstrip(".")


def _summary(label: str, text: str) -> str:
    normalized = " ".join(text.split())
    if normalized:
        return normalized[:120] + ("..." if len(normalized) > 120 else "")
    return f"{label} 已上传，但暂未抽取到可读文本。"


def _data_url(mime_type: str, payload: bytes) -> str:
    encoded = base64.b64encode(payload).decode("ascii")
    return f"data:{mime_type};base64,{encoded}"


def _store_preview_pdf(payload: bytes, filename: str) -> str:
    PREVIEW_CACHE_DIR.mkdir(parents=True, exist_ok=True)
    safe_stem = sub(r"[^A-Za-z0-9_.-]+", "-", Path(filename).stem).strip("-") or "preview"
    preview_id = f"{uuid4().hex}-{safe_stem}.pdf"
    (PREVIEW_CACHE_DIR / preview_id).write_bytes(payload)
    return f"/api/attachments/previews/{preview_id}"


def _office_text_from_xml(xml: bytes) -> list[str]:
    try:
        root = ElementTree.fromstring(xml)
    except ElementTree.ParseError:
        text = sub(r"<[^>]+>", "\n", xml.decode("utf-8", errors="ignore"))
        return [item.strip() for item in unescape(text).splitlines() if item.strip()]

    lines: list[str] = []
    for element in root.iter():
        if element.text and element.text.strip():
            lines.append(element.text.strip())
    return lines


def _extract_office_xml_text(payload: bytes, file_type: str) -> str:
    with tempfile.NamedTemporaryFile(suffix=f".{file_type}") as tmp:
        tmp.write(payload)
        tmp.flush()
        with zipfile.ZipFile(tmp.name) as archive:
            paths = sorted(archive.namelist())
            selected: list[str] = []
            if file_type == "docx":
                selected = ["word/document.xml"] if "word/document.xml" in paths else []
            elif file_type == "pptx":
                selected = [path for path in paths if path.startswith("ppt/slides/slide") and path.endswith(".xml")]
            elif file_type == "xlsx":
                selected = [path for path in paths if path == "xl/sharedStrings.xml" or path.startswith("xl/worksheets/sheet")]

            chunks: list[str] = []
            for path in selected:
                if file_type == "pptx":
                    slide_name = Path(path).stem.replace("slide", "")
                    chunks.append(f"第 {slide_name} 页")
                chunks.extend(_office_text_from_xml(archive.read(path)))

    seen: set[str] = set()
    unique = []
    for chunk in chunks:
        if chunk in seen:
            continue
        seen.add(chunk)
        unique.append(chunk)
    return "\n".join(unique)


def _find_libreoffice() -> str | None:
    binary = shutil.which("soffice") or shutil.which("libreoffice")
    if binary:
        return binary

    mac_app_binary = Path("/Applications/LibreOffice.app/Contents/MacOS/soffice")
    if mac_app_binary.exists():
        return str(mac_app_binary)

    return None


def _convert_to_pdf(payload: bytes, filename: str) -> tuple[bytes | None, str]:
    binary = _find_libreoffice()
    if not binary:
        return None, "未检测到 LibreOffice/soffice，已跳过版式转换。"

    source_suffix = Path(filename).suffix or ".bin"
    with tempfile.TemporaryDirectory() as tmpdir:
        source_path = Path(tmpdir) / f"source{source_suffix}"
        source_path.write_bytes(payload)
        profile_dir = Path(tmpdir) / "lo-profile"
        result = subprocess.run(
            [
                binary,
                "--headless",
                "--nologo",
                "--nofirststartwizard",
                "--nodefault",
                f"-env:UserInstallation=file://{profile_dir}",
                "--convert-to",
                "pdf",
                "--outdir",
                tmpdir,
                str(source_path),
            ],
            capture_output=True,
            text=True,
            timeout=90,
            check=False,
        )
        pdf_path = source_path.with_suffix(".pdf")
        if result.returncode != 0 or not pdf_path.exists():
            message = result.stderr.strip() or result.stdout.strip() or "LibreOffice 转换失败。"
            return None, message
        return pdf_path.read_bytes(), "LibreOffice 已转换为 PDF 预览。"


def get_cached_preview_path(preview_id: str) -> Path | None:
    if "/" in preview_id or "\\" in preview_id or preview_id.startswith("."):
        return None

    path = PREVIEW_CACHE_DIR / preview_id
    if not path.exists() or not path.is_file():
        return None
    return path


def build_attachment_preview(filename: str, label: str, payload: bytes) -> dict:
    file_type = _extension(filename)

    if file_type == "pdf":
        return {
            "file_name": filename,
            "file_type": file_type,
            "preview_mode": "native-pdf",
            "preview_mime_type": "application/pdf",
            "preview_data_url": _data_url("application/pdf", payload) if len(payload) < 512_000 else None,
            "preview_url": _store_preview_pdf(payload, filename),
            "preview_message": "PDF 原文已载入。",
            "extracted_text": "",
            "summary": f"{filename} 已按 PDF 原文预览载入。",
        }

    if file_type in TEXT_EXTENSIONS:
        text = payload.decode("utf-8", errors="ignore")
        return {
            "file_name": filename,
            "file_type": file_type,
            "preview_mode": "text",
            "preview_mime_type": "text/plain",
            "preview_data_url": None,
            "preview_message": "已读取文本文件内容。",
            "extracted_text": text,
            "summary": _summary(label, text),
        }

    extracted_text = ""
    if file_type in {"docx", "pptx", "xlsx"}:
        try:
            extracted_text = _extract_office_xml_text(payload, file_type)
        except (KeyError, zipfile.BadZipFile):
            extracted_text = ""

    if file_type in OFFICE_EXTENSIONS:
        pdf_bytes, message = _convert_to_pdf(payload, filename)
        if pdf_bytes:
            return {
                "file_name": filename,
                "file_type": file_type,
                "preview_mode": "converted-pdf",
                "preview_mime_type": "application/pdf",
                "preview_data_url": _data_url("application/pdf", pdf_bytes) if len(pdf_bytes) < 512_000 else None,
                "preview_url": _store_preview_pdf(pdf_bytes, filename),
                "preview_message": message,
                "extracted_text": extracted_text,
                "summary": _summary(label, extracted_text) if extracted_text else f"{filename} 已转换为 PDF 预览。",
            }

        return {
            "file_name": filename,
            "file_type": file_type,
            "preview_mode": "text" if extracted_text else "unsupported",
            "preview_mime_type": "text/plain",
            "preview_data_url": None,
            "preview_message": message,
            "extracted_text": extracted_text,
            "summary": _summary(label, extracted_text) if extracted_text else f"{filename} 需要 LibreOffice 转换后才能预览。",
        }

    return {
        "file_name": filename,
        "file_type": file_type or "file",
        "preview_mode": "unsupported",
        "preview_mime_type": "text/plain",
        "preview_data_url": None,
        "preview_message": "暂不支持该文件格式预览。",
        "extracted_text": "",
        "summary": f"{filename} 已上传，但当前格式暂不可预览。",
    }
