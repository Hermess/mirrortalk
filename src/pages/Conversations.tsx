import { Link, useParams } from "react-router-dom";
import { useEffect, useMemo, useState } from "react";
import { Archive, ArrowLeft, Bot, Clock3, FileText, Layers3, MessageSquareText, Search, Sparkles } from "lucide-react";
import { AppFrame } from "@/components/layout/AppFrame";
import { ConversationRecord, useAppStore } from "@/store/app-store";
import { buildSceneReportDraft } from "@/lib/report-draft";

type CollectionMode = "all" | "roles" | "scenes";

type CollectionSummary = {
  id: string;
  label: string;
  count: number;
  latestAt: string;
  description: string;
  badges: string[];
};

const collectionModeLabels: Record<CollectionMode, string> = {
  all: "全部对话",
  roles: "角色集锦",
  scenes: "场景集锦",
};

function withLatestReport(record: ConversationRecord): ConversationRecord {
  return {
    ...record,
    ...buildSceneReportDraft({
      sceneId: record.sceneId,
      roleName: record.roleName,
      turns: record.turns,
      materials: record.materials,
    }),
  };
}

function buildSearchText(record: ConversationRecord) {
  return [
    record.title,
    record.sceneName,
    record.roleName,
    record.reportType,
    record.reportVerdict,
    record.summary,
    ...record.materials.flatMap((material) => [material.label, material.fileName, material.summary]),
    ...record.turns.map((turn) => turn.transcript),
    ...record.reportMetrics.flatMap((metric) => [metric.label, metric.value, metric.note]),
    ...record.reportSections.flatMap((section) => [section.title, ...section.items]),
  ].join(" ").toLowerCase();
}

function unique(values: string[]) {
  return Array.from(new Set(values.filter(Boolean)));
}

function latestRecord(records: ConversationRecord[]) {
  return [...records].sort((a, b) => b.startedAt.localeCompare(a.startedAt))[0];
}

function buildRoleCollections(records: ConversationRecord[]): CollectionSummary[] {
  const groups = new Map<string, ConversationRecord[]>();
  records.forEach((record) => {
    groups.set(record.roleName, [...(groups.get(record.roleName) ?? []), record]);
  });

  return Array.from(groups.entries())
    .map(([roleName, roleRecords]) => {
      const latest = latestRecord(roleRecords);
      const scenes = unique(roleRecords.map((record) => record.sceneName));

      return {
        id: roleName,
        label: roleName,
        count: roleRecords.length,
        latestAt: latest?.startedAt ?? "",
        description: `${roleName}陪你完成了 ${roleRecords.length} 次对话，可回看他的判断、追问和报告。`,
        badges: scenes.slice(0, 3),
      };
    })
    .sort((a, b) => b.count - a.count || b.latestAt.localeCompare(a.latestAt));
}

function buildSceneCollections(records: ConversationRecord[]): CollectionSummary[] {
  const groups = new Map<string, ConversationRecord[]>();
  records.forEach((record) => {
    groups.set(record.sceneName, [...(groups.get(record.sceneName) ?? []), record]);
  });

  return Array.from(groups.entries())
    .map(([sceneName, sceneRecords]) => {
      const latest = latestRecord(sceneRecords);
      const roles = unique(sceneRecords.map((record) => record.roleName));

      return {
        id: sceneName,
        label: sceneName,
        count: sceneRecords.length,
        latestAt: latest?.startedAt ?? "",
        description: `${sceneName}已经沉淀 ${sceneRecords.length} 份文字稿和场景报告。`,
        badges: roles.slice(0, 3),
      };
    })
    .sort((a, b) => b.count - a.count || b.latestAt.localeCompare(a.latestAt));
}

function collectionMatches(record: ConversationRecord, mode: CollectionMode, selectedId: string) {
  if (mode === "all") {
    return true;
  }
  if (mode === "roles") {
    return record.roleName === selectedId;
  }
  return record.sceneName === selectedId;
}

function toCollectionPath(mode: CollectionMode, id: string) {
  return `/conversations/collections/${mode}/${encodeURIComponent(id)}`;
}

function isCollectionMode(value: string | undefined): value is CollectionMode {
  return value === "all" || value === "roles" || value === "scenes";
}

function CollectionCard({ collection, mode }: { collection: CollectionSummary; mode: "roles" | "scenes" }) {
  return (
    <Link
      to={toCollectionPath(mode, collection.id)}
      className="group rounded-[24px] border border-stone-300/80 bg-white/60 p-5 text-left transition hover:-translate-y-0.5 hover:border-stone-400 hover:bg-white hover:shadow-[0_16px_42px_rgba(70,49,31,0.1)]"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-lg font-semibold text-ink">{collection.label}</p>
          <p className="mt-2 text-sm leading-6 text-stone-600">{collection.description}</p>
        </div>
        <span className="rounded-full bg-stone-100 px-2.5 py-1 text-xs font-medium text-stone-600">{collection.count} 次</span>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        {collection.badges.map((badge) => (
          <span key={badge} className="rounded-full border border-stone-300 bg-stone-50 px-2 py-1 text-[11px] text-stone-600">
            {badge}
          </span>
        ))}
      </div>
      <p className="mt-5 inline-flex items-center gap-1.5 text-xs font-medium text-stone-500 transition group-hover:text-ink">
        进入列表
        <Clock3 className="size-3.5" />
        最近：{collection.latestAt || "暂无"}
      </p>
    </Link>
  );
}

function ConversationListCard({ record }: { record: ConversationRecord }) {
  return (
    <Link
      to={`/conversations/${record.id}`}
      className="rounded-[24px] border border-stone-300/80 bg-white/60 p-5 text-left transition hover:-translate-y-0.5 hover:border-stone-400 hover:bg-white hover:shadow-[0_16px_42px_rgba(70,49,31,0.1)]"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-clay">{record.sceneName} · {record.roleName}</p>
          <h3 className="mt-2 text-xl font-semibold text-ink">{record.title}</h3>
        </div>
        <span className="rounded-full bg-stone-100 px-3 py-1 text-xs font-medium text-stone-600">{record.reportType}</span>
      </div>
      <p className="mt-4 text-sm font-medium leading-6 text-ink">{record.reportVerdict}</p>
      <p className="mt-2 text-sm leading-6 text-stone-600">{record.summary}</p>
      <div className="mt-5 flex flex-wrap items-center gap-3 text-xs text-stone-500">
        <span className="inline-flex items-center gap-1.5">
          <Clock3 className="size-4" />
          {record.startedAt} · {record.duration}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <FileText className="size-4" />
          {record.turns.length} 条文字稿
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Archive className="size-4" />
          {record.materials.length} 份材料
        </span>
      </div>
    </Link>
  );
}

export default function Conversations() {
  const { collectionMode: collectionModeParam, collectionId: collectionIdParam } = useParams();
  const records = useAppStore((state) => state.conversationRecords);
  const loadConversationRecordsFromServer = useAppStore((state) => state.loadConversationRecordsFromServer);
  const [query, setQuery] = useState("");

  useEffect(() => {
    void loadConversationRecordsFromServer();
  }, [loadConversationRecordsFromServer]);

  const recordsWithLatestReports = useMemo(() => records.map(withLatestReport), [records]);
  const roleCollections = useMemo(() => buildRoleCollections(recordsWithLatestReports), [recordsWithLatestReports]);
  const sceneCollections = useMemo(() => buildSceneCollections(recordsWithLatestReports), [recordsWithLatestReports]);
  const collectionMode = isCollectionMode(collectionModeParam) ? collectionModeParam : null;
  const selectedCollectionId = collectionIdParam ? decodeURIComponent(collectionIdParam) : "";
  const isListPage = Boolean(collectionMode);
  const activeCollections = collectionMode === "roles" ? roleCollections : collectionMode === "scenes" ? sceneCollections : [];
  const selectedCollection = activeCollections.find((collection) => collection.id === selectedCollectionId);

  const filteredRecords = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();

    return recordsWithLatestReports.filter((record) => {
      const matchesCollection = collectionMode ? collectionMatches(record, collectionMode, selectedCollectionId) : false;
      const matchesQuery = !normalizedQuery || buildSearchText(record).includes(normalizedQuery);
      return matchesCollection && matchesQuery;
    });
  }, [collectionMode, query, recordsWithLatestReports, selectedCollectionId]);

  const listTitle = collectionMode === "all" ? "全部对话" : `${selectedCollection?.label ?? selectedCollectionId} · ${collectionMode ? collectionModeLabels[collectionMode] : ""}`;
  const listDescription =
    collectionMode === "all"
      ? "这里按时间展示所有对话记录。你可以搜索标题、文字稿、材料名和报告内容。"
      : selectedCollection?.description ?? "这个集锦暂时没有匹配记录，返回对话集锦可以重新选择。";

  return (
    <AppFrame>
      <section className="overflow-hidden rounded-[30px] border border-stone-300/80 bg-white/65 p-5 shadow-[0_22px_70px_rgba(70,49,31,0.08)] sm:p-6">
        <div className="grid gap-5 border-b border-stone-300/80 pb-6 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end">
          <div>
            <p className="text-[11px] font-medium uppercase tracking-[0.28em] text-stone-500">Conversation Collections</p>
            <h2 className="mt-3 text-3xl font-semibold text-ink sm:text-5xl">{isListPage ? listTitle : "对话集锦"}</h2>
            <p className="mt-3 max-w-2xl text-sm leading-6 text-stone-600">
              {isListPage
                ? listDescription
                : "不只按时间堆历史。先选择一个角色或场景集锦，再进入独立列表回看文字稿、材料和报告。"}
            </p>
          </div>
          <div className="grid grid-cols-3 gap-2 rounded-[24px] border border-stone-300/70 bg-parchment/70 p-2 text-center">
            <div className="rounded-2xl bg-white/65 px-4 py-3">
              <p className="text-xl font-semibold text-ink">{recordsWithLatestReports.length}</p>
              <p className="mt-1 text-[11px] text-stone-500">对话</p>
            </div>
            <div className="rounded-2xl bg-white/65 px-4 py-3">
              <p className="text-xl font-semibold text-ink">{roleCollections.length}</p>
              <p className="mt-1 text-[11px] text-stone-500">角色</p>
            </div>
            <div className="rounded-2xl bg-white/65 px-4 py-3">
              <p className="text-xl font-semibold text-ink">{sceneCollections.length}</p>
              <p className="mt-1 text-[11px] text-stone-500">场景</p>
            </div>
          </div>
        </div>

        {!isListPage ? (
          <>
            <div className="mt-5 grid gap-3 rounded-[24px] border border-stone-300/80 bg-parchment/70 p-3 md:grid-cols-3">
              <Link to={toCollectionPath("all", "all")} className="rounded-[22px] border border-stone-300/80 bg-white/70 p-4 transition hover:-translate-y-0.5 hover:bg-white">
                <MessageSquareText className="size-6 text-clay" />
                <p className="mt-4 text-base font-semibold text-ink">全部对话</p>
                <p className="mt-2 text-sm leading-6 text-stone-600">按时间查看每一次对话、材料和报告。</p>
              </Link>
              <a href="#role-collections" className="rounded-[22px] border border-stone-300/80 bg-white/70 p-4 transition hover:-translate-y-0.5 hover:bg-white">
                <Bot className="size-6 text-[#31708e]" />
                <p className="mt-4 text-base font-semibold text-ink">角色集锦</p>
                <p className="mt-2 text-sm leading-6 text-stone-600">按乔布斯、袁家军等角色回看同一人格的判断。</p>
              </a>
              <a href="#scene-collections" className="rounded-[22px] border border-stone-300/80 bg-white/70 p-4 transition hover:-translate-y-0.5 hover:bg-white">
                <Layers3 className="size-6 text-[#8b6338]" />
                <p className="mt-4 text-base font-semibold text-ink">场景集锦</p>
                <p className="mt-2 text-sm leading-6 text-stone-600">按面试、访谈、汇报、风暴归档业务结果。</p>
              </a>
            </div>

            <section id="role-collections" className="mt-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-[11px] font-medium text-stone-500">By Role</p>
                  <h3 className="mt-1 text-2xl font-semibold text-ink">角色集锦</h3>
                </div>
                <span className="rounded-full bg-stone-100 px-3 py-1 text-xs text-stone-600">{roleCollections.length} 个角色</span>
              </div>
              <div className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {roleCollections.map((collection) => (
                  <CollectionCard key={collection.id} collection={collection} mode="roles" />
                ))}
              </div>
            </section>

            <section id="scene-collections" className="mt-8">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-[11px] font-medium text-stone-500">By Scene</p>
                  <h3 className="mt-1 text-2xl font-semibold text-ink">场景集锦</h3>
                </div>
                <span className="rounded-full bg-stone-100 px-3 py-1 text-xs text-stone-600">{sceneCollections.length} 个场景</span>
              </div>
              <div className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {sceneCollections.map((collection) => (
                  <CollectionCard key={collection.id} collection={collection} mode="scenes" />
                ))}
              </div>
            </section>
          </>
        ) : (
          <>
            <div className="mt-5 grid gap-3 rounded-[24px] border border-stone-300/80 bg-parchment/70 p-3 lg:grid-cols-[auto_minmax(0,1fr)] lg:items-center">
              <Link
                to="/conversations"
                className="inline-flex w-fit items-center gap-2 rounded-full border border-stone-300 bg-white/65 px-4 py-2.5 text-sm font-medium text-stone-600 transition hover:bg-white hover:text-ink"
              >
                <ArrowLeft className="size-4" />
                返回对话集锦
              </Link>
              <label className="relative block">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-stone-400" />
                <input
                  value={query}
                  aria-label="搜索对话集锦"
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="搜索标题、场景、角色、文字稿或报告内容"
                  className="h-11 w-full rounded-2xl border border-stone-300 bg-white/75 pl-10 pr-3 text-sm outline-none transition placeholder:text-stone-400 focus:border-[#2f2a24] focus:bg-white"
                />
              </label>
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 text-xs text-stone-500">
              <span>已找到 {filteredRecords.length} 条对话。</span>
              <span className="inline-flex items-center gap-1.5">
                <Sparkles className="size-4 text-clay" />
                当前列表来自独立集锦页，搜索只作用于本列表。
              </span>
            </div>

            <div className="mt-5 grid gap-4 lg:grid-cols-2">
              {filteredRecords.map((record) => (
                <ConversationListCard key={record.id} record={record} />
              ))}
            </div>

            {filteredRecords.length === 0 ? (
              <div className="mt-6 rounded-[22px] border border-dashed border-stone-300 bg-white/45 p-8 text-center text-sm text-stone-500">
                没有找到匹配的对话集锦。
              </div>
            ) : null}
          </>
        )}
      </section>
    </AppFrame>
  );
}
