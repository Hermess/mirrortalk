import JSZip from "jszip";

export type MaterialPreviewMode = "native-pdf" | "converted-pdf" | "text" | "unsupported";

export type MaterialPreviewAnalysis = {
  fileType: string;
  previewUrl?: string;
  previewMimeType?: string;
  previewMode: MaterialPreviewMode;
  previewMessage?: string;
  summary: string;
  content: string;
  status: "ready" | "failed";
};

type AttachmentPreviewPayload = {
  file_type?: string;
  preview_data_url?: string;
  preview_url?: string;
  preview_mime_type?: string;
  preview_mode?: MaterialPreviewMode;
  preview_message?: string;
  extracted_text?: string;
  summary?: string;
};

const textExtensions = new Set(["txt", "md", "csv"]);
const officeXmlExtensions = new Set(["docx", "pptx", "xlsx"]);
const legacyOfficeExtensions = new Set(["doc", "ppt", "xls"]);
const largeOfficePreviewBytes = 20 * 1024 * 1024;

export const getFileExtension = (fileName: string) => fileName.split(".").pop()?.toLowerCase() ?? "";

function summarizeText(label: string, text: string) {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (!normalized) {
    return `${label} 已上传，但暂未抽取到可读文本。`;
  }

  return normalized.length > 120 ? `${normalized.slice(0, 120)}...` : normalized;
}

const readAsText = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(new Error("文件读取失败"));
    reader.readAsText(file);
  });

const readAsArrayBuffer = (file: File) =>
  new Promise<ArrayBuffer>((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = () => {
      if (reader.result instanceof ArrayBuffer) {
        resolve(reader.result);
        return;
      }

      reject(new Error("文件读取失败"));
    };
    reader.onerror = () => reject(new Error("文件读取失败"));
    reader.readAsArrayBuffer(file);
  });

const readAsDataUrl = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(new Error("文件读取失败"));
    reader.readAsDataURL(file);
  });

function decodeXmlText(xml: string) {
  return xml
    .replace(/<[^>]+>/g, "\n")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, "\"")
    .replace(/&apos;/g, "'")
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean);
}

async function extractOfficeXmlText(file: File, extension: string) {
  const zip = await JSZip.loadAsync(await readAsArrayBuffer(file));
  const paths = Object.keys(zip.files)
    .filter((path) => {
      if (extension === "docx") {
        return path === "word/document.xml";
      }

      if (extension === "pptx") {
        return /^ppt\/slides\/slide\d+\.xml$/.test(path);
      }

      return path === "xl/sharedStrings.xml" || /^xl\/worksheets\/sheet\d+\.xml$/.test(path);
    })
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

  const chunks: string[] = [];

  for (const path of paths) {
    const fileEntry = zip.file(path);
    if (!fileEntry) {
      continue;
    }

    const lines = decodeXmlText(await fileEntry.async("text"));
    if (lines.length === 0) {
      continue;
    }

    if (extension === "pptx") {
      const slideNumber = path.match(/slide(\d+)\.xml$/)?.[1] ?? String(chunks.length + 1);
      chunks.push(`第 ${slideNumber} 页`);
    }
    chunks.push(...lines);
  }

  return Array.from(new Set(chunks)).join("\n");
}

async function tryServerPreview(file: File, label: string): Promise<MaterialPreviewAnalysis | null> {
  const body = new FormData();
  body.append("file", file);
  body.append("label", label);

  try {
    const response = await fetch("/api/attachments/preview", {
      method: "POST",
      body,
    });

    if (!response.ok) {
      return null;
    }

    const payload = await response.json() as { success?: boolean; data?: AttachmentPreviewPayload };
    const data = payload.data;
    if (!payload.success || !data) {
      return null;
    }

    const content = data.extracted_text ?? "";
    return {
      fileType: data.file_type ?? getFileExtension(file.name),
      previewUrl: data.preview_data_url ?? data.preview_url,
      previewMimeType: data.preview_mime_type,
      previewMode: data.preview_mode ?? (data.preview_url || data.preview_data_url ? "converted-pdf" : "text"),
      previewMessage: data.preview_message,
      summary: data.summary ?? summarizeText(label, content),
      content,
      status: data.preview_mode === "unsupported" ? "failed" : "ready",
    };
  } catch {
    return null;
  }
}

async function analyzeFileLocally(file: File, label: string): Promise<MaterialPreviewAnalysis> {
  const fileType = getFileExtension(file.name);

  if (fileType === "pdf") {
    return {
      fileType,
      previewUrl: file.size <= 2 * 1024 * 1024
        ? await readAsDataUrl(file)
        : typeof URL.createObjectURL === "function"
          ? URL.createObjectURL(file)
          : undefined,
      previewMimeType: "application/pdf",
      previewMode: "native-pdf",
      previewMessage: "PDF 原文已载入，可直接在线预览。",
      summary: `已读取 ${file.name} 原文预览；文本抽取由后端解析服务完成。`,
      content: "",
      status: "ready",
    };
  }

  if (textExtensions.has(fileType)) {
    const content = await readAsText(file);
    return {
      fileType,
      previewMimeType: "text/plain",
      previewMode: "text",
      previewMessage: "已读取文件文本内容。",
      summary: summarizeText(label, content),
      content,
      status: "ready",
    };
  }

  if (officeXmlExtensions.has(fileType)) {
    if (file.size >= largeOfficePreviewBytes) {
      return {
        fileType,
        previewMimeType: "text/plain",
        previewMode: "unsupported",
        previewMessage: "后端 LibreOffice 预览服务暂未接通；大文件不会在浏览器里解压，请稍后重传或确认 API 服务已启动。",
        summary: `${file.name} 已上传，但未能生成 PDF 预览。`,
        content: "",
        status: "failed",
      };
    }

    const content = await extractOfficeXmlText(file, fileType);
    return {
      fileType,
      previewMimeType: "text/plain",
      previewMode: "text",
      previewMessage: "已读取 Office 文件文字；启动后端 LibreOffice 后可转换为 PDF 版式预览。",
      summary: summarizeText(label, content),
      content,
      status: content ? "ready" : "failed",
    };
  }

  const needsLibreOffice = legacyOfficeExtensions.has(fileType);

  return {
    fileType,
    previewMimeType: "text/plain",
    previewMode: "unsupported",
    previewMessage: needsLibreOffice
      ? "该格式需要后端 LibreOffice 转换后才能在线预览。"
      : "该格式暂不支持浏览器端预览。",
    summary: `${file.name} 已上传，但当前环境无法读取实际内容。`,
    content: "",
    status: "failed",
  };
}

export async function analyzeMaterialFile(file: File, label: string) {
  const serverPreview = await tryServerPreview(file, label);
  if (serverPreview) {
    return serverPreview;
  }

  return analyzeFileLocally(file, label);
}
