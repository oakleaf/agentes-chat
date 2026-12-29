import type { BrainPageRead, RunStep } from "@agenteschat/client";
import { useApi } from "@agenteschat/client";
import { appearanceStyle, Button } from "@agenteschat/ui";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { useOrg } from "@/components/org-context";
import { useDirectory } from "@/hooks/useDirectory";
import { lookOf } from "@/lib/look";
import { useStreams } from "@/realtime/context";
import "./run-map.css";

const AGENT_X = 48;
const CALL_X = 170;
const PAGE_X = 300;
const COLUMN_W = 150;
const ROW_H = 27;
const ROWS = 10;
const CALL_H = 40;
/** The step keeps this much of a tool's answer (`shown` in the engine's Tool Gateway). */
const SHOWN_CHARS = 4000;
/** A run in one of these is over: its map stops asking for its steps. */
const ENDED = new Set(["done", "failed", "canceled"]);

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
  /** A skill it loaded (`load_skill`): its name. */
  skill: string | null;
  running: boolean;
  failed: boolean;
  /** The connection the call went through (`data.serverId`): a page opens only through the viewer's own to it. */
  serverId: string | null;
  brain: string | null;
  pages: PageRef[];
  trace: { traceId: string; spanId: string } | null;
}

interface OpenPage {
  serverId: string;
  brain: string;
  ref: PageRef;
}

interface LiveCall {
  id: string;
  tool: string;
  detail: string | null;
  running: boolean;
}

const str = (v: unknown) => (typeof v === "string" ? v : null);

/** The run's calls from its steps, and the ones live work started before their step was read. */
function callsOf(steps: RunStep[], live: LiveCall[], runLive: boolean): MapCall[] {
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
      const input = (s.data.input ?? {}) as Record<string, unknown>;
      return {
        id,
        name,
        skill: name === "load_skill" ? (skill?.name ?? str(s.data.detail) ?? str(input.name)) : null,
        running: !result && runLive,
        failed: result?.isError === true,
        serverId: str(data.serverId),
        brain: pages?.brain ?? null,
        pages: pages?.refs ?? [],
        trace: (result?.trace ?? null) as MapCall["trace"],
      };
    });
  const known = new Map(calls.map((c) => [c.id, c]));
  for (const w of live) {
    const c = known.get(w.id);
    if (c) {
      if (w.running) c.running = true;
      continue;
    }
    calls.push({
      id: w.id,
      name: w.tool,
      skill: w.tool === "load_skill" ? w.detail : null,
      running: w.running,
      failed: false,
      serverId: null,
      brain: null,
      pages: [],
      trace: null,
    });
  }
  return calls;
}

/** A connected server's tool name, its server's prefix and a gateway's target set apart: what the tool does. */
const shortName = (name: string) => name.split("__").pop() || name;
/** A page's last path part, on two lines when long (never cut: the whole name is its meaning). */
const pageLines = (slug: string): string[] => {
  const last = slug.split("/").pop() ?? slug;
  if (last.length <= 20) return [last];
  const cut = last.lastIndexOf("-", Math.ceil(last.length / 2));
  const at = cut > 4 ? cut + 1 : Math.ceil(last.length / 2);
  return [last.slice(0, at), last.slice(at)];
};

/** Which runs' maps are open: kept outside the reply, which is drawn anew when its run ends. */
const openMaps = (() => {
  let open = new Set<string>();
  const listeners = new Set<() => void>();
  return {
    subscribe: (fn: () => void) => {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    get: () => open,
    toggle: (runId: string) => {
      open = new Set(open);
      if (!open.delete(runId)) open.add(runId);
      for (const fn of listeners) fn();
    },
  };
})();

/**
 * One run on a small map: its agent, each tool it called (lit while it runs) and the skills it loaded, and the brain
 * pages its searches answered with, read from the whole answer (the step's text keeps its first 4000 characters; a
 * page past them is drawn hollow). A page opens with the viewer's own sign-in, never the agent's.
 */
export function RunMap({ runId, onClose }: { runId: string; onClose: () => void }) {
  const { t } = useTranslation();
  const { org } = useOrg();
  const api = useApi();
  const dir = useDirectory(org.id);
  const liveWork = useStreams((s) => s.runs[runId]?.work ?? null);
  // A failed run keeps its row until someone dismisses it: it is no longer at work.
  const isLive = useStreams((s) => Boolean(s.runs[runId]) && s.runs[runId]?.status !== "failed");
  const run = useQuery({
    queryKey: ["run-map", org.id, runId],
    queryFn: () => api.agents.run(org.id, runId),
    retry: false,
    refetchInterval: (q) =>
      q.state.status === "error" ? false : isLive || !ENDED.has(q.state.data?.run.status ?? "running") ? 1500 : false,
  });
  const [open, setOpen] = useState<OpenPage | null>(null);
  const read = useMutation({
    mutationFn: (p: OpenPage) =>
      api.customConnectors.readBrainPage(org.id, {
        serverId: p.serverId,
        brain: p.brain,
        sourceId: p.ref.sourceId,
        slug: p.ref.slug,
        chunkId: p.ref.chunkId,
      }),
    // Its failure is said in the panel, with a retry: no toast besides.
    meta: { silent: true },
  });
  const runLive = isLive || (run.data ? !ENDED.has(run.data.run.status) : !run.isError);
  const live = (liveWork ?? []).flatMap((w) =>
    w.kind === "call" ? [{ id: w.id, tool: w.tool, detail: w.detail, running: w.running }] : [],
  );
  const calls = callsOf(run.data?.steps ?? [], live, runLive);
  const agent = run.data ? dir.agentById.get(run.data.run.agentId) : undefined;
  // Every search's pages, in the order its calls came, each with the call that found it.
  const pages = calls.flatMap((c, call) => c.pages.map((ref) => ({ ref, call, brain: c.brain, serverId: c.serverId })));
  const columns = Math.max(1, Math.ceil(pages.length / ROWS));
  const W = Math.max(460, PAGE_X + columns * COLUMN_W);
  const H = Math.max(300, calls.length * CALL_H + 20, Math.min(pages.length, ROWS) * ROW_H + 20);
  const agentY = H / 2;
  const callY = (i: number) => (H / (calls.length + 1)) * (i + 1);
  const pageAt = (i: number) => ({ x: PAGE_X + Math.floor(i / ROWS) * COLUMN_W, y: 22 + (i % ROWS) * ROW_H });
  const past = pages.filter((p) => p.ref.at >= SHOWN_CHARS).length;
  const traces = calls.flatMap((c) => (c.pages.length > 0 && c.trace ? [c.trace] : []));
  const openPage = (p: OpenPage) => {
    setOpen(p);
    read.mutate(p);
  };
  return createPortal(
    <section
      className="run-map"
      aria-label={t("runMap.title")}
      style={agent ? appearanceStyle(lookOf(agent)) : undefined}
    >
      <header className="run-map__head">
        <strong>{t("runMap.title")}</strong>
        <Button variant="ghost" size="sm" iconOnly icon="close" aria-label={t("runMap.close")} onClick={onClose} />
      </header>
      {run.isError && !run.data ? (
        <p className="run-map__note">{t("common.gone")}</p>
      ) : (
        // biome-ignore lint/a11y/useSemanticElements: a drawing whose page nodes are buttons (an `img` would hide them)
        <svg className="run-map__svg" viewBox={`0 0 ${W} ${H}`} role="group" aria-label={t("runMap.title")}>
          <g className="run-map__edges">
            {calls.map((c, i) => (
              <line
                key={`a>${c.id}`}
                x1={AGENT_X}
                y1={agentY}
                x2={CALL_X - 46}
                y2={callY(i)}
                data-lit={c.running || undefined}
              />
            ))}
            {pages.map((p, i) => (
              <line
                key={`s>${p.call}:${p.ref.rank}`}
                x1={CALL_X + 46}
                y1={callY(p.call)}
                x2={pageAt(i).x - 6}
                y2={pageAt(i).y}
              />
            ))}
          </g>
          <g className="run-map__agent">
            <circle cx={AGENT_X} cy={agentY} r={22} data-running={runLive || undefined} />
            <text x={AGENT_X} y={agentY + 40}>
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
                {c.skill ?? shortName(c.name)}
              </text>
            </g>
          ))}
          {pages.map((p, i) => {
            const at = pageAt(i);
            const hollow = p.ref.at >= SHOWN_CHARS;
            const { brain, serverId } = p;
            const lines = pageLines(p.ref.slug);
            const label = `${p.ref.sourceId}:${p.ref.slug}${p.ref.chunkId === null ? "" : ` #${p.ref.chunkId}`}${hollow ? ` · ${t("runMap.pastCut")}` : ""}`;
            const key = `${p.call}:${p.ref.rank}`;
            const dot = (
              <>
                <title>{label}</title>
                <circle cx={at.x} cy={at.y} r={6} />
                <text x={at.x + 10} y={at.y + (lines.length > 1 ? -2 : 4)}>
                  {lines.map((line, n) => (
                    <tspan key={line} x={at.x + 10} dy={n === 0 ? 0 : 11}>
                      {line}
                    </tspan>
                  ))}
                </text>
              </>
            );
            // A page from a tool whose brain isn't known can't be asked for: drawn, not offered.
            if (!brain || !serverId)
              return (
                <g key={key} className="run-map__page" data-past={hollow || undefined} data-closed>
                  {dot}
                </g>
              );
            const go = () => openPage({ serverId, brain, ref: p.ref });
            return (
              // biome-ignore lint/a11y/useSemanticElements: an SVG node acting as a button
              <g
                key={key}
                className="run-map__page"
                data-past={hollow || undefined}
                data-open={open?.ref === p.ref || undefined}
                role="button"
                aria-label={label}
                tabIndex={0}
                onClick={go}
                onKeyDown={(e) => {
                  if (e.key !== "Enter" && e.key !== " ") return;
                  e.preventDefault();
                  go();
                }}
              >
                {dot}
              </g>
            );
          })}
          {calls.length === 0 && (
            <text className="run-map__empty" x={W / 2} y={H / 2}>
              {t(runLive ? "runMap.waiting" : "runMap.noCalls")}
            </text>
          )}
        </svg>
      )}
      {pages.length > 0 && (
        <p className="run-map__note">
          {t("runMap.pages", { count: pages.length })}
          {past > 0 ? ` · ${t("runMap.hollow", { count: past })}` : ""}
          {traces.map((tr) => ` · ${t("runMap.span", { span: tr.spanId, trace: tr.traceId })}`).join("")}
        </p>
      )}
      {open && <PageRead slug={open.ref.slug} state={read} onRetry={() => read.mutate(open)} />}
    </section>,
    document.body,
  );
}

function PageRead({
  slug,
  state,
  onRetry,
}: {
  slug: string;
  state: { isPending: boolean; isError: boolean; data?: BrainPageRead };
  onRetry: () => void;
}) {
  const { t } = useTranslation();
  if (state.isPending) return <p className="run-map__note">{t("common.loading")}</p>;
  // The read failed on the way (the server, the network): not an answer about the person's access.
  if (state.isError || !state.data)
    return (
      <p className="run-map__note">
        {t("common.unknownError")}{" "}
        <Button variant="link" size="sm" onClick={onRetry}>
          {t("common.retry")}
        </Button>
      </p>
    );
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

/** "Mapa" on an agent's reply: opens its run's map, live while it works, and keeps it open when the run ends. */
export function RunMapButton({ runId }: { runId: string }) {
  const { t } = useTranslation();
  const shown = useSyncExternalStore(openMaps.subscribe, () => openMaps.get().has(runId));
  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        aria-expanded={shown}
        onClick={() => openMaps.toggle(runId)}
        title={t("runMap.openTitle")}
      >
        {t("runMap.open")}
      </Button>
      {shown && <RunMap runId={runId} onClose={() => openMaps.toggle(runId)} />}
    </>
  );
}
