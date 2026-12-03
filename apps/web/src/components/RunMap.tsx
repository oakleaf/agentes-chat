import type { BrainPageRead, RunStep } from "@agenteschat/client";
import { useApi } from "@agenteschat/client";
import { appearanceStyle, Button } from "@agenteschat/ui";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useOrg } from "@/components/org-context";
import { useDirectory } from "@/hooks/useDirectory";
import { lookOf } from "@/lib/look";
import { useStreams } from "@/realtime/context";
import "./run-map.css";

const W = 460;
const H = 300;
const AGENT = { x: 48, y: H / 2 };
const CALL_X = 170;
const PAGE_X = [300, 390];
/** The step keeps this much of a tool's answer (`shown` in the engine's Tool Gateway). */
const SHOWN_CHARS = 4000;
const LIVE_STATUSES = new Set(["queued", "running", "waiting_approval"]);

interface PageRef {
  rank: number;
  sourceId: string;
  slug: string;
  chunkId: number | null;
  at: number;
}

interface MapCall {
  id: string;
  name: string;
  connector: string | null;
  /** A skill it loaded (`load_skill`): its name. */
  skill: string | null;
  running: boolean;
  failed: boolean;
  brain: string | null;
  pages: PageRef[];
  trace: { traceId: string; spanId: string } | null;
}

const str = (v: unknown) => (typeof v === "string" ? v : null);

/** The run's calls from its steps, and the ones live work started before their step was read. */
function callsOf(
  steps: RunStep[],
  live: { id: string; tool: string; connector: string | null; detail: string | null; running: boolean }[],
  runLive: boolean,
): MapCall[] {
  const results = new Map(steps.filter((s) => s.kind === "tool_result").map((s) => [str(s.data.toolUseId), s.data]));
  const calls: MapCall[] = steps
    .filter((s) => s.kind === "tool_call")
    .map((s) => {
      const id = str(s.data.toolUseId) ?? `step-${s.seq}`;
      const result = results.get(id);
      const data = (result?.data ?? {}) as Record<string, unknown>;
      const pages = (data.pages ?? null) as { brain: string | null; refs: PageRef[] } | null;
      const skill = (data.skill ?? null) as { name?: string } | null;
      const name = str(s.data.name) ?? "";
      return {
        id,
        name,
        connector: str(s.data.connector),
        skill:
          name === "load_skill"
            ? (skill?.name ?? str(s.data.detail) ?? str((s.data.input as Record<string, unknown>)?.name))
            : null,
        running: !result && runLive,
        failed: result?.isError === true,
        brain: pages?.brain ?? null,
        pages: pages?.refs ?? [],
        trace: (result?.trace ?? null) as MapCall["trace"],
      };
    });
  const known = new Set(calls.map((c) => c.id));
  for (const w of live) {
    if (known.has(w.id)) {
      const c = calls.find((x) => x.id === w.id);
      if (c && w.running) c.running = true;
      continue;
    }
    calls.push({
      id: w.id,
      name: w.tool,
      connector: w.connector,
      skill: w.tool === "load_skill" ? w.detail : null,
      running: w.running,
      failed: false,
      brain: null,
      pages: [],
      trace: null,
    });
  }
  return calls;
}

/** "roder_governedwork_cfo_gwbrain___governedwork__search" → "search": what the tool does, its server said apart. */
const shortName = (name: string) => name.split("__").pop() || name;
const pageLabel = (slug: string) => {
  const last = slug.split("/").pop() ?? slug;
  return last.length > 16 ? `${last.slice(0, 15)}…` : last;
};

/**
 * One run on a small map: its agent, each tool it called (lit while it runs) and the skills it loaded, and the brain
 * pages a search answered with, read from the whole answer (the step's text keeps its first 4000 characters; a page
 * past them is drawn hollow). A page opens with the viewer's own sign-in, never the agent's.
 */
export function RunMap({ runId, onClose }: { runId: string; onClose: () => void }) {
  const { t } = useTranslation();
  const { org } = useOrg();
  const api = useApi();
  const dir = useDirectory(org.id);
  const liveWork = useStreams((s) => s.runs[runId]?.work ?? null);
  const isLive = useStreams((s) => Boolean(s.runs[runId]));
  const run = useQuery({
    queryKey: ["run-map", org.id, runId],
    queryFn: () => api.agents.run(org.id, runId),
    refetchInterval: (q) => (isLive || LIVE_STATUSES.has(q.state.data?.run.status ?? "running") ? 1500 : false),
  });
  const [open, setOpen] = useState<{ brain: string; ref: PageRef } | null>(null);
  const read = useMutation({
    mutationFn: (p: { brain: string; ref: PageRef }) =>
      api.customConnectors.readBrainPage(org.id, { brain: p.brain, sourceId: p.ref.sourceId, slug: p.ref.slug }),
  });
  const runLive = isLive || LIVE_STATUSES.has(run.data?.run.status ?? "running");
  const live = (liveWork ?? []).flatMap((w) =>
    w.kind === "call" ? [{ id: w.id, tool: w.tool, connector: w.connector, detail: w.detail, running: w.running }] : [],
  );
  const calls = callsOf(run.data?.steps ?? [], live, runLive);
  const agent = run.data ? dir.agentById.get(run.data.run.agentId) : undefined;
  const callY = (i: number) => (H / (calls.length + 1)) * (i + 1);
  const searched = calls.find((c) => c.pages.length > 0) ?? null;
  const searchedAt = searched ? calls.indexOf(searched) : -1;
  const pastCount = searched ? searched.pages.filter((p) => p.at >= SHOWN_CHARS).length : 0;
  const pageAt = (i: number) => ({ x: PAGE_X[i < 10 ? 0 : 1] ?? 390, y: 22 + (i % 10) * 27 });
  const openPage = (ref: PageRef) => {
    if (!searched?.brain) return;
    const p = { brain: searched.brain, ref };
    setOpen(p);
    read.mutate(p);
  };
  return (
    <section className="run-map" aria-label={t("runMap.title")}>
      <header className="run-map__head">
        <strong>{t("runMap.title")}</strong>
        <Button variant="ghost" size="sm" onClick={onClose} aria-label={t("runMap.close")}>
          ×
        </Button>
      </header>
      <svg className="run-map__svg" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={t("runMap.title")}>
        <g className="run-map__edges">
          {calls.map((c, i) => (
            <line
              key={`a>${c.id}`}
              x1={AGENT.x}
              y1={AGENT.y}
              x2={CALL_X - 46}
              y2={callY(i)}
              data-lit={c.running || undefined}
            />
          ))}
          {searched?.pages.map((p, i) => (
            <line key={`s>${p.rank}`} x1={CALL_X + 46} y1={callY(searchedAt)} x2={pageAt(i).x - 6} y2={pageAt(i).y} />
          ))}
        </g>
        <g className="run-map__agent" style={agent ? appearanceStyle(lookOf(agent)) : undefined}>
          <circle cx={AGENT.x} cy={AGENT.y} r={22} data-running={runLive || undefined} />
          <text x={AGENT.x} y={AGENT.y + 40}>
            {agent?.name ?? ""}
          </text>
        </g>
        {calls.map((c, i) => (
          <g
            key={c.id}
            className="run-map__call"
            data-kind={c.skill !== null ? "skill" : "tool"}
            data-running={c.running || undefined}
            data-failed={c.failed || undefined}
          >
            <title>{c.skill !== null ? t("runMap.skill", { name: c.skill }) : c.name}</title>
            <rect x={CALL_X - 46} y={callY(i) - 14} width={92} height={28} rx={8} />
            <text x={CALL_X} y={callY(i) + 4}>
              {c.skill !== null ? c.skill : shortName(c.name)}
            </text>
          </g>
        ))}
        {searched?.pages.map((p, i) => {
          const at = pageAt(i);
          const past = p.at >= SHOWN_CHARS;
          return (
            // biome-ignore lint/a11y/useSemanticElements: an SVG node acting as a button
            <g
              key={p.rank}
              className="run-map__page"
              data-past={past || undefined}
              data-open={(open?.ref.rank === p.rank && open?.ref.slug === p.slug) || undefined}
              role="button"
              tabIndex={0}
              onClick={() => openPage(p)}
              onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && openPage(p)}
            >
              <title>
                {`${p.sourceId}:${p.slug} · chunk ${p.chunkId ?? "?"}${past ? ` · ${t("runMap.pastCut")}` : ""}`}
              </title>
              <circle cx={at.x} cy={at.y} r={6} />
              <text x={at.x + 10} y={at.y + 4}>
                {pageLabel(p.slug)}
              </text>
            </g>
          );
        })}
        {calls.length === 0 && (
          <text className="run-map__empty" x={W / 2} y={H / 2}>
            {t("runMap.waiting")}
          </text>
        )}
      </svg>
      {searched && (
        <p className="run-map__note">
          {t("runMap.pages", { count: searched.pages.length })}
          {pastCount > 0 ? ` · ${t("runMap.hollow", { count: pastCount })}` : ""}
          {searched.trace
            ? ` · ${t("runMap.span", { span: searched.trace.spanId, trace: searched.trace.traceId })}`
            : ""}
        </p>
      )}
      {open && <PageRead slug={open.ref.slug} state={read} />}
    </section>
  );
}

function PageRead({
  slug,
  state,
}: {
  slug: string;
  state: { isPending: boolean; isError: boolean; data?: BrainPageRead };
}) {
  const { t } = useTranslation();
  if (state.isPending) return <p className="run-map__note">{t("common.loading")}</p>;
  if (state.isError || !state.data) return <p className="run-map__note">{t("runMap.notReadable")}</p>;
  const page = state.data;
  if (!page.found)
    return (
      <p className="run-map__note">
        {t(page.reason === "no_connection" ? "runMap.noConnection" : "runMap.notReadable")}
      </p>
    );
  return (
    <article className="run-map__read">
      <h4>{page.title}</h4>
      <p className="run-map__note">
        {t("runMap.readWith", { connection: page.connection.label })} · {slug}
      </p>
      <pre>{page.text}</pre>
    </article>
  );
}

/** "Mapa" on an agent's reply: opens its run's map, live while it works. */
export function RunMapButton({ runId }: { runId: string }) {
  const { t } = useTranslation();
  const [shown, setShown] = useState(false);
  return (
    <>
      <Button variant="ghost" size="sm" onClick={() => setShown((v) => !v)} title={t("runMap.openTitle")}>
        {t("runMap.open")}
      </Button>
      {shown && <RunMap runId={runId} onClose={() => setShown(false)} />}
    </>
  );
}
