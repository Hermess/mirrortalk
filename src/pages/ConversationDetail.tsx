import { Link, useParams } from "react-router-dom";
import { useMemo, useState } from "react";
import { ArrowLeft, Bot, ChevronLeft, ChevronRight, Download, FileText, Presentation, UserRound } from "lucide-react";
import { AppFrame } from "@/components/layout/AppFrame";
import { buildSceneReportDraft } from "@/lib/report-draft";
import { cn } from "@/lib/utils";
import { ConversationMaterial, ConversationRecord, useAppStore } from "@/store/app-store";
import { buildInputSnapshot, buildReportHtml, getManualInputText, getMaterialDisplayName } from "@/lib/report-export";

function downloadReport(record: ConversationRecord) {
  const html = buildReportHtml(record);
  const blob = new Blob([html], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  const fileName = `${record.title}-${record.reportType}`.replace(/[\\/:*?"<>|]/g, "-");

  anchor.href = url;
  anchor.download = `${fileName}.html`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

function getMaterialModeLabel(material: ConversationMaterial) {
  if (material.previewMode === "native-pdf") {
    return "PDF 原文";
  }
  if (material.previewMode === "converted-pdf") {
    return "已转 PDF";
  }
  if (material.previewMode === "unsupported") {
    return "需转换";
  }
  return "文本";
}

function MaterialPreviewPanel({
  material,
  pageIndex,
  onPageChange,
}: {
  material: ConversationMaterial;
  pageIndex: number;
  onPageChange: (index: number) => void;
}) {
  const pages = material.previewPages.length > 0 ? material.previewPages : [{ page: 1, title: "材料摘要", blocks: [material.summary] }];
  const currentPage = pages[Math.min(pageIndex, pages.length - 1)];
  const isDocument = material.previewMode !== "text";
  const canInlinePdf = Boolean(material.previewUrl && material.previewMimeType === "application/pdf");
  const missingDocumentPreview = !canInlinePdf && (material.previewMode === "native-pdf" || material.previewMode === "converted-pdf");
  const modeLabel =
    !canInlinePdf && (material.previewMode === "native-pdf" || material.previewMode === "converted-pdf")
      ? "预览文件未保存"
      : material.previewMode === "native-pdf"
      ? "PDF 在线预览"
      : material.previewMode === "converted-pdf"
        ? "已转 PDF 预览"
        : material.previewMode === "unsupported"
          ? "暂不可预览"
          : "手填文本预览";

  return (
    <div className="mt-4 min-w-0 overflow-hidden rounded-[22px] border border-stone-300/80 bg-[#f9f4ef] p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[11px] font-medium text-clay">{modeLabel}</p>
          <h4 className="mt-1 truncate text-sm font-semibold text-ink">{material.fileName}</h4>
        </div>
        <span className="rounded-full border border-stone-300 bg-white/70 px-2.5 py-1 text-[11px] font-medium uppercase text-stone-500">
          {material.fileType}
        </span>
      </div>

      <div
        className={cn(
          "mt-3 overflow-hidden rounded-[18px] border bg-white shadow-inner",
          isDocument ? "min-h-[520px] border-stone-300" : "min-h-[220px] border-stone-200",
        )}
      >
        <div className="flex items-center justify-between gap-3 border-b border-stone-200 px-4 py-3">
          <div>
            <p className="text-[11px] text-stone-500">{canInlinePdf ? "原文件快照" : `第 ${currentPage.page} / ${pages.length} 页`}</p>
            <h5 className="mt-1 text-base font-semibold text-ink">{currentPage.title}</h5>
          </div>
          {isDocument ? <Presentation className="size-5 text-clay" /> : <FileText className="size-5 text-clay" />}
        </div>
        {canInlinePdf ? (
          <iframe
            title={`${material.fileName} 在线预览`}
            src={material.previewUrl}
            className="h-[620px] w-full bg-white"
          />
        ) : missingDocumentPreview ? (
          <div className="m-4 flex min-h-[360px] flex-col items-center justify-center rounded-2xl border border-dashed border-stone-300 bg-[#fffdf9] px-5 py-8 text-center">
            <FileText className="size-8 text-clay" />
            <h6 className="mt-4 text-base font-semibold text-ink">这条历史没有保存原文件预览</h6>
            <p className="mt-2 max-w-sm text-sm leading-6 text-stone-600">
              {material.previewMessage ?? "旧版本历史只保存了材料摘要。新结束的对话会保存 PDF 快照，可在这里直接回看。"}
            </p>
          </div>
        ) : (
          <div className={cn("m-4 space-y-3", isDocument && "mx-auto max-w-[340px] rounded-xl border border-stone-200 bg-[#fffdf9] p-4 shadow-sm")}>
            {currentPage.blocks.map((block) => (
              <p key={block} className="text-sm leading-7 text-stone-700">
                {block}
              </p>
            ))}
          </div>
        )}
      </div>

      {material.previewMessage ? (
        <p className="mt-2 rounded-2xl bg-white/65 px-3 py-2 text-xs leading-5 text-stone-600">{material.previewMessage}</p>
      ) : null}

      {!canInlinePdf && !missingDocumentPreview && pages.length > 1 ? (
        <div className="mt-3 flex items-center justify-between gap-2">
          <button
            type="button"
            aria-label="上一页材料预览"
            onClick={() => onPageChange(Math.max(0, pageIndex - 1))}
            disabled={pageIndex === 0}
            className="inline-flex items-center gap-1.5 rounded-full border border-stone-300 bg-white/70 px-3 py-2 text-xs font-medium text-stone-700 disabled:opacity-35"
          >
            <ChevronLeft className="size-4" />
            上一页
          </button>
          <button
            type="button"
            aria-label="下一页材料预览"
            onClick={() => onPageChange(Math.min(pages.length - 1, pageIndex + 1))}
            disabled={pageIndex === pages.length - 1}
            className="inline-flex items-center gap-1.5 rounded-full border border-stone-300 bg-white/70 px-3 py-2 text-xs font-medium text-stone-700 disabled:opacity-35"
          >
            下一页
            <ChevronRight className="size-4" />
          </button>
        </div>
      ) : null}

      {canInlinePdf && material.previewUrl ? (
        <a
          href={material.previewUrl}
          target="_blank"
          rel="noreferrer"
          className="mt-3 inline-flex rounded-full border border-stone-300 bg-white/75 px-3 py-2 text-xs font-medium text-stone-700 hover:bg-white"
        >
          打开完整 PDF
        </a>
      ) : null}
    </div>
  );
}

export default function ConversationDetail() {
  const { conversationId } = useParams();
  const record = useAppStore((state) => state.conversationRecords.find((item) => item.id === conversationId));
  const [activeMaterialId, setActiveMaterialId] = useState(record?.materials[0]?.id ?? "");
  const [materialPageIndex, setMaterialPageIndex] = useState(0);
  const reportRecord = useMemo(() => {
    if (!record) {
      return undefined;
    }

    return {
      ...record,
      ...buildSceneReportDraft({
        sceneId: record.sceneId,
        roleName: record.roleName,
        turns: record.turns,
        materials: record.materials,
      }),
    };
  }, [record]);
  const inputSnapshot = reportRecord ? buildInputSnapshot(reportRecord) : { manualInputs: [], uploadedFiles: [] };
  const activeMaterial = useMemo(() => {
    if (!record) {
      return undefined;
    }

    return record.materials.find((material) => material.id === activeMaterialId) ?? record.materials[0];
  }, [activeMaterialId, record]);

  if (!record) {
    return (
      <AppFrame>
        <section className="rounded-[24px] border border-stone-300/80 bg-parchment/90 p-6 text-center">
          <h2 className="text-2xl font-semibold text-ink">没有找到这条对话</h2>
          <Link to="/conversations" className="mt-5 inline-flex rounded-full bg-[#2f2a24] px-5 py-3 text-sm font-medium text-[#fffaf3]">
            返回对话集锦
          </Link>
        </section>
      </AppFrame>
    );
  }

  return (
    <AppFrame>
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(420px,480px)]">
        <section className="rounded-[24px] border border-stone-300/80 bg-parchment/90 p-5 shadow-[0_18px_60px_rgba(70,49,31,0.08)] sm:p-6">
          <Link to="/conversations" className="inline-flex items-center gap-2 text-sm font-medium text-stone-600 hover:text-ink">
            <ArrowLeft className="size-4" />
            返回对话集锦
          </Link>
          <div className="mt-5 border-b border-stone-300/80 pb-5">
            <p className="text-sm font-medium text-clay">{record.sceneName}</p>
            <h2 className="mt-2 text-2xl font-semibold text-ink sm:text-3xl">{record.title}</h2>
            <p className="mt-2 text-sm text-stone-500">{record.startedAt} · {record.duration} · {record.roleName}</p>
          </div>

          <div className="mt-6 space-y-4">
            {record.turns.map((turn) => {
              const isAssistant = turn.speaker === "assistant";

              return (
                <article
                  key={turn.id}
                  className={cn(
                    "rounded-[22px] border p-4",
                    isAssistant ? "border-[#dfc3b4] bg-[#f6e6dc]/80" : "border-stone-300/80 bg-white/60",
                  )}
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2 text-sm font-medium text-stone-700">
                      <span className={cn("flex size-8 items-center justify-center rounded-full", isAssistant ? "bg-[#2f2a24] text-[#fffaf3]" : "bg-white text-stone-700")}>
                        {isAssistant ? <Bot className="size-4" /> : <UserRound className="size-4" />}
                      </span>
                      {isAssistant ? "AI 语音回复文字稿" : "用户语音文字稿"}
                    </div>
                    <span className="text-xs text-stone-500">{turn.timestamp}</span>
                  </div>
                  <p className="mt-4 whitespace-pre-wrap text-base leading-8 text-ink">{turn.transcript}</p>
                </article>
              );
            })}
          </div>
        </section>

        <aside className="min-w-0 space-y-4">
          <section className="rounded-[24px] border border-stone-300/80 bg-white/65 p-5 shadow-[0_18px_60px_rgba(70,49,31,0.08)]">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-clay">材料回看</p>
                <h3 className="mt-1 text-lg font-semibold text-ink">材料在线预览</h3>
              </div>
              <FileText className="size-5 text-clay" />
            </div>
            <p className="mt-2 text-xs leading-5 text-stone-600">
              PDF 直接预览；Word、PPT、Excel 等材料按转换后的 PDF 快照展示，保证回看时能看到实际内容。
            </p>
            <div className="mt-4 grid min-w-0 gap-2">
              {record.materials.map((material) => (
                <button
                  key={material.id}
                  type="button"
                  aria-label={`预览 ${material.fileName}`}
                  onClick={() => {
                    setActiveMaterialId(material.id);
                    setMaterialPageIndex(0);
                  }}
                  className={cn(
                    "min-w-0 overflow-hidden rounded-2xl border px-3 py-2.5 text-left transition",
                    activeMaterial?.id === material.id
                      ? "border-[#9f7e69] bg-[#f6e6dc] text-ink"
                      : "border-stone-300 bg-white/70 text-stone-700 hover:bg-white",
                  )}
                >
                  <span className="block text-sm font-semibold">{material.label}</span>
                  <span className="mt-1 block truncate text-xs text-stone-500">{material.fileName} · {getMaterialModeLabel(material)}</span>
                </button>
              ))}
            </div>
            {activeMaterial ? (
              <MaterialPreviewPanel material={activeMaterial} pageIndex={materialPageIndex} onPageChange={setMaterialPageIndex} />
            ) : null}
          </section>

          <section className="rounded-[24px] border border-stone-300/80 bg-parchment/90 p-5 shadow-[0_18px_60px_rgba(70,49,31,0.08)]">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-clay">场景报告</p>
                <h3 className="mt-1 text-lg font-semibold text-ink">{reportRecord?.reportType}</h3>
              </div>
              <button
                type="button"
                onClick={() => reportRecord && downloadReport(reportRecord)}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-stone-300 bg-white/70 px-3 py-2 text-xs font-medium text-stone-700 hover:bg-white"
              >
                <Download className="size-4" />
                下载 HTML 报告
              </button>
            </div>
            <p className="mt-4 rounded-2xl border border-[#dfc3b4] bg-[#f6e6dc]/70 p-3 text-sm font-medium leading-6 text-ink">{reportRecord?.reportVerdict}</p>
            <div className="mt-4 rounded-2xl border border-stone-300/80 bg-white/55 p-3">
              <h4 className="text-sm font-semibold text-ink">报告输入</h4>
              <div className="mt-2 space-y-2 text-xs leading-5 text-stone-600">
                <div>
                  <span className="font-medium text-stone-700">用户输入文字：</span>
                  {inputSnapshot.manualInputs.length > 0 ? (
                    <ul className="mt-1 list-disc space-y-1 pl-4">
                      {inputSnapshot.manualInputs.map((material) => (
                        <li key={material.id}>{material.label}：{getManualInputText(material)}</li>
                      ))}
                    </ul>
                  ) : (
                    <span>无手填文字输入</span>
                  )}
                </div>
                <div>
                  <span className="font-medium text-stone-700">上传文件：</span>
                  {inputSnapshot.uploadedFiles.length > 0 ? (
                    <ul className="mt-1 list-disc space-y-1 pl-4">
                      {inputSnapshot.uploadedFiles.map((material) => (
                        <li key={material.id}>{material.label}：{material.fileName}</li>
                      ))}
                    </ul>
                  ) : (
                    <span>无上传文件</span>
                  )}
                </div>
              </div>
            </div>
            <div className="mt-4 grid gap-2">
              {reportRecord?.reportMetrics.map((metric) => (
                <div key={metric.label} className="rounded-2xl border border-stone-300/80 bg-white/55 p-3">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-xs font-medium text-stone-500">{metric.label}</span>
                    <strong className="text-base font-semibold text-ink">{metric.value}</strong>
                  </div>
                  <p className="mt-2 text-xs leading-5 text-stone-600">{metric.note}</p>
                </div>
              ))}
            </div>
            <p className="mt-3 text-sm leading-6 text-stone-700">{reportRecord?.summary}</p>
            <div className="mt-4 space-y-3">
              {reportRecord?.reportSections.map((section) => (
                <div key={section.title} className="rounded-2xl border border-stone-300/80 bg-white/55 p-3">
                  <h4 className="text-sm font-semibold text-ink">{section.title}</h4>
                  <ul className="mt-2 list-disc space-y-1.5 pl-4 text-xs leading-5 text-stone-600">
                    {section.items.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </section>
          <section className="rounded-[24px] border border-stone-300/80 bg-white/55 p-5">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-ink">引用材料清单</h3>
              <FileText className="size-5 text-clay" />
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              {record.materials.map((material) => (
                <span key={material.id} className="rounded-full border border-stone-300 bg-stone-50 px-3 py-1.5 text-xs text-stone-600">
                  {getMaterialDisplayName(material)}
                </span>
              ))}
            </div>
          </section>
        </aside>
      </div>
    </AppFrame>
  );
}
