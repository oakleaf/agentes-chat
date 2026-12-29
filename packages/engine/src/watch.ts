import { and, type Database, desc, eq, inArray, isNull, schema } from "@agenteschat/db";
import { serverText } from "@agenteschat/i18n";
import { type AgentPresence, type AgentStatusLine, agentStatuses } from "./agent-status";
import type { AgentAppearance } from "./appearance";
import { carriesFiles, readFirst, takesCertificate } from "./approvals";
import { canTalkTo, REACH_COLUMNS, speakerOf } from "./audience";
import { listChannels } from "./channels";
import { wordsOf } from "./confidential";
import { type DmSummary, listDms } from "./dms";
import { type LiveActivityItem, liveActivityStateOf, liveActivityStepWords } from "./live-activity";
import { parseMailDetail } from "./mail/preview";
import { memberPresence, memberStatus } from "./member-status";
import { previewMediaKind, readableBody, snippetOf } from "./message-preview";
import { fileIdsOf, listMessages } from "./messages";
import { isQuietNotice } from "./notices";
import { listMembers, listMemberships } from "./organizations";
import type { PushLocale } from "./push-messages";
import { accountClosed } from "./standing";

const { agents, approvals, channels, users } = schema;

/**
 * What the Apple Watch app shows (ADR 0279), in one read: the requests waiting on the person and the work they are
 * behind, in every workspace they read (the Live Activity's own list, `liveActivityStateOf`, so the wrist and the
 * Dynamic Island never disagree), and the agents they can talk to. Lines come worded in the person's language; faces
 * come as their look (color, eyes and accessory), which the watch draws itself from the same rules as the apps.
 */
export interface WatchSnapshot {
  v: 1;
  /** When it was read (ms since the epoch): the watch counts its timers from the server's clock. */
  at: number;
  /** Requests waiting on the person first, then the latest work (one per agent, as the Live Activity). */
  now: WatchItem[];
  /** The agents the person can talk to: at work first, then the ones active most recently. */
  team: WatchAgent[];
  /** The person's workspaces, with their mark; the watch names one only when there are several. */
  orgs: WatchOrg[];
  /** The other people in each workspace: whoever wrote to the person and they haven't read first, then who is here. */
  people: WatchPerson[];
  /** The person's conversations (channels they are in and DMs), unread first, then the latest. */
  chats: WatchChat[];
}

export interface WatchOrg {
  id: string;
  name: string;
  /** Its logo (`/api/app/org-logos/…`, read with the session); null: the watch draws its initial. */
  logo: string | null;
  /** Its accent ("#rrggbb", ADR 0193), the initial's tile; null: neutral. */
  accent: string | null;
}

/** A photo: an app path (`/api/app/avatars/…`, read with the session) or an outside address; null: the initial. */
type Photo = string | null;

export interface WatchPerson {
  id: string;
  orgId: string;
  name: string;
  photo: Photo;
  /** As everyone else sees it: a person hidden reads as offline. */
  presence: "online" | "away" | "busy" | "out" | "offline";
  /** What they wrote about what they are doing, the emoji first; null when nothing. */
  status: string | null;
  /** The person's DM with them, once there is one. */
  dmId: string | null;
  /** Their messages there the person hasn't read. */
  unread: number;
  /** Their last message there, while unread: its words (null for a GIF, a sticker or a voice message alone). */
  line: string | null;
  /** When the DM last had a message (ms since the epoch); null without one. */
  lastAt: number | null;
}

export interface WatchChat {
  /** The channel's id. */
  id: string;
  orgId: string;
  kind: "channel" | "dm";
  /** "#channel", or who the DM is with. */
  name: string;
  /** A DM's other side, to draw: an agent's look or a person's photo. */
  with: { type: "person" | "agent"; id: string; look: WatchLook | null; photo: Photo } | null;
  unread: number;
  /** Unread messages that name the person (every unread one in a DM). */
  mentions: number;
  muted: boolean;
  last: WatchLast | null;
}

/** A conversation's last message, as its row shows it. */
export interface WatchLast {
  /** Who wrote it; empty for the person themselves. */
  author: string;
  mine: boolean;
  /** One line of its words; empty for a GIF, a sticker or a voice message alone (`media`). */
  text: string;
  media: "gif" | "sticker" | "voice" | null;
  at: number;
}

/** An agent's look as the watch draws it: a preset color or "#rrggbb", its eye style and its accessory ("none"). */
export interface WatchLook {
  color: string;
  eyes: string;
  accessory: string;
}

export interface WatchItem {
  kind: LiveActivityItem["kind"];
  agentId: string;
  agentName: string;
  orgId: string;
  /** "#channel", or the workspace's name. */
  where: string;
  channelId: string | null;
  threadId: string | null;
  messageId: string | null;
  /** Since when (ms since the epoch): a run's start, a request's making. */
  since: number;
  /** A paused run's: when it runs again (ms since the epoch); null otherwise or when unknown. */
  resumesAt: number | null;
  /** The agent's line, in the person's language. */
  line: string;
  look: WatchLook;
  /**
   * An approval waiting on the person: what to decide, so the watch decides it on the spot. Null on one that has to be
   * read first (`readFirst`), an email with files or a command that takes a certificate (it could copy it), which the
   * wrist can't show whole: with none, the watch sends the person to the iPhone.
   */
  approval: WatchApproval | null;
}

export interface WatchApproval {
  id: string;
  /** What will run, in the tool's words ("Merge PR #42 into main"). */
  title: string;
  /** The agent's reason (ADR 0053), shown above the decision. */
  why: string;
  expiresAt: number;
}

export interface WatchAgent {
  id: string;
  orgId: string;
  name: string;
  role: string;
  look: WatchLook;
  presence: AgentPresence;
  working: boolean;
  /** What it does now, in the person's language; null when nothing is on. */
  line: string | null;
  /** Its last activity (ms since the epoch); null when it never worked. */
  activeAt: number | null;
}

/** Agents listed per workspace: a wrist shows a handful, the rest is a scroll away. */
export const WATCH_TEAM_MAX = 24;
/** People listed per workspace, by the same measure. */
export const WATCH_PEOPLE_MAX = 24;
/** Conversations listed, across the workspaces. */
export const WATCH_CHATS_MAX = 20;
/** Messages a conversation opens with on the wrist: the latest ones. */
export const WATCH_CHAT_MESSAGES = 20;
/** A message's words on the wrist: enough to read, never a whole report. */
const WATCH_MESSAGE_CHARS = 1200;
/** Requests and work shown: the same rule as the island's, with room for a longer list. */
export const WATCH_NOW_MAX = 12;

const DEFAULT_LOOK: WatchLook = { color: "sky", eyes: "round", accessory: "none" };

const lookOf = (a: AgentAppearance | null | undefined): WatchLook =>
  a
    ? {
        color: a.color || DEFAULT_LOOK.color,
        eyes: a.eyes || DEFAULT_LOOK.eyes,
        accessory: a.accessory || DEFAULT_LOOK.accessory,
      }
    : DEFAULT_LOOK;

const clip = (s: string, max: number) => {
  const one = s.replace(/\s+/g, " ").trim();
  return one.length > max ? `${one.slice(0, max - 1).trimEnd()}…` : one;
};

/** An agent's status line in `locale`, as the apps word it (`presence.agent.*`); null when it says nothing. */
export function watchStatusLine(locale: PushLocale, status: AgentStatusLine | null): string | null {
  if (!status) return null;
  if (status.by === "self") return status.text ? clip(status.text, 100) : null;
  if (!status.kind) return null;
  const words = serverText(locale, `presence.agent.${status.kind}`, { subject: status.subject ?? "" });
  return words === `presence.agent.${status.kind}` ? null : clip(words, 100);
}

/**
 * The approvals behind the requests shown: the card each notification points to (its message), else the agent's
 * newest one pending in that conversation.
 */
async function approvalsOf(db: Database, items: LiveActivityItem[]): Promise<Map<LiveActivityItem, WatchApproval>> {
  const asked = items.filter((i) => i.kind === "approval");
  const out = new Map<LiveActivityItem, WatchApproval>();
  if (asked.length === 0) return out;
  const rows = await db
    .select({
      id: approvals.id,
      agentId: approvals.agentId,
      channelId: approvals.channelId,
      messageId: approvals.messageId,
      title: approvals.title,
      why: approvals.why,
      detail: approvals.detail,
      expiresAt: approvals.expiresAt,
      origin: approvals.origin,
      outside: approvals.outside,
      tool: approvals.tool,
      params: approvals.params,
    })
    .from(approvals)
    .where(
      and(
        inArray(
          approvals.agentId,
          asked.map((i) => i.agentId),
        ),
        eq(approvals.status, "pending"),
      ),
    )
    .orderBy(desc(approvals.createdAt))
    .limit(200);
  for (const item of asked) {
    const row =
      rows.find((r) => item.messageId !== null && r.messageId === item.messageId) ??
      rows.find((r) => r.agentId === item.agentId && (item.channelId === null || r.channelId === item.channelId));
    if (!row || readFirst(row) || takesCertificate(row) || carriesFiles(row)) continue;
    // Nor one that forwards the original's files: the names may not fit here.
    if (row.tool.startsWith("mail_") && parseMailDetail(row.detail)?.files?.length) continue;
    out.set(item, {
      id: row.id,
      title: clip(row.title, 160),
      why: clip(row.why || row.detail, 400),
      expiresAt: row.expiresAt.getTime(),
    });
  }
  return out;
}

const PRESENCE_ORDER = ["online", "busy", "away", "out", "offline"] as const;

/** A DM's or a channel's last message, as a row shows it. */
function lastOfDm(dm: DmSummary): WatchLast | null {
  const m = dm.lastMessage;
  if (!m) return null;
  return {
    author: m.mine ? "" : dm.with.name,
    mine: m.mine,
    text: snippetOf(m.body, 140),
    media: m.mediaKind,
    at: m.createdAt.getTime(),
  };
}

/**
 * What `userId`'s watch shows now, worded in `locale`. Empty for a closed account. `online` says who is connected in a
 * workspace (the presence adapter); without it everyone reads as offline.
 */
export async function watchSnapshotOf(
  db: Database,
  userId: string,
  locale: PushLocale,
  options: { now?: Date; online?: (orgId: string) => Promise<string[]> } = {},
): Promise<WatchSnapshot> {
  const now = options.now ?? new Date();
  const empty: WatchSnapshot = { v: 1, at: now.getTime(), now: [], team: [], orgs: [], people: [], chats: [] };
  if (await accountClosed(db, userId)) return empty;
  const memberships = (await listMemberships(db, userId)).filter((m) => m.permissions.has("read"));
  if (memberships.length === 0) return empty;
  const orgIds = memberships.map((m) => m.orgId);

  const [state, rows, statuses, places] = await Promise.all([
    liveActivityStateOf(db, userId, now),
    db
      .select({
        id: agents.id,
        orgId: agents.orgId,
        name: agents.name,
        role: agents.role,
        appearance: agents.appearance,
        ...REACH_COLUMNS,
      })
      .from(agents)
      .where(and(inArray(agents.orgId, orgIds), isNull(agents.archivedAt), isNull(agents.deletedAt))),
    Promise.all(memberships.map((m) => agentStatuses(db, userId, m.orgId, now).catch(() => []))),
    // Each workspace's people, conversations and who is connected; one that fails to read leaves only its own empty.
    Promise.all(
      memberships.map((m) =>
        Promise.all([
          listMembers(db, m.orgId),
          listChannels(db, userId, m.orgId),
          listDms(db, userId, m.orgId),
          options.online?.(m.orgId) ?? Promise.resolve([] as string[]),
        ]).catch(() => null),
      ),
    ),
  ]);

  const byId = new Map(rows.map((a) => [a.id, a]));
  const shown = state.items.slice(0, WATCH_NOW_MAX);
  const decisions = await approvalsOf(db, shown);
  const nowItems: WatchItem[] = shown.map((item) => ({
    kind: item.kind,
    agentId: item.agentId,
    agentName: clip(item.agentName, 40),
    orgId: item.orgId,
    where: clip(item.where, 40),
    channelId: item.channelId,
    threadId: item.threadId,
    messageId: item.messageId,
    since: item.since,
    resumesAt: item.kind === "paused" ? (item.resumesAt ?? null) : null,
    line: clip(liveActivityStepWords(locale, item), 140),
    look: lookOf(byId.get(item.agentId)?.appearance as AgentAppearance | null | undefined),
    approval: decisions.get(item) ?? null,
  }));

  const statusOf = new Map(statuses.flat().map((s) => [s.agentId, s]));
  const team: WatchAgent[] = [];
  const people: WatchPerson[] = [];
  const chats: WatchChat[] = [];
  memberships.forEach((m, at) => {
    const speaker = speakerOf(m);
    const mine = rows
      .filter((a) => a.orgId === m.orgId && canTalkTo(a, userId, speaker))
      .map((a): WatchAgent => {
        const s = statusOf.get(a.id);
        return {
          id: a.id,
          orgId: a.orgId,
          name: clip(a.name, 40),
          role: clip(a.role ?? "", 60),
          look: lookOf(a.appearance as AgentAppearance | null),
          presence: s?.presence ?? "offline",
          working: s?.working ?? false,
          line: watchStatusLine(locale, s?.status ?? null),
          activeAt: s?.activeAt ? new Date(s.activeAt).getTime() : null,
        };
      })
      .sort(
        (a, b) =>
          Number(b.working) - Number(a.working) ||
          (b.activeAt ?? 0) - (a.activeAt ?? 0) ||
          a.name.localeCompare(b.name),
      )
      .slice(0, WATCH_TEAM_MAX);
    team.push(...mine);

    const read = places[at];
    if (!read) return;
    const [members, rooms, dms, connected] = read;
    const online = new Set(connected);
    const photoOf = new Map(members.map((p) => [p.userId, p.image ?? null]));
    const dmWith = new Map(dms.filter((d) => d.with.type === "person").map((d) => [d.with.id, d]));
    const here = members
      .filter((p) => p.userId !== userId)
      .map((p): WatchPerson => {
        const presence = memberPresence(p, online.has(p.userId), false, now);
        const written = memberStatus(p, now);
        const dm = dmWith.get(p.userId);
        const last = dm?.lastMessage ?? null;
        const unread = dm?.unread ?? 0;
        return {
          id: p.userId,
          orgId: m.orgId,
          name: clip(p.name, 40),
          photo: p.image ?? null,
          presence: presence === "hidden" ? "offline" : presence,
          status: written ? clip([written.emoji, written.text].filter(Boolean).join(" "), 80) : null,
          dmId: dm?.channelId ?? null,
          unread,
          line: unread > 0 && last && !last.mine ? snippetOf(last.body, 140) || null : null,
          lastAt: last ? last.createdAt.getTime() : null,
        };
      })
      .sort(
        (a, b) =>
          Number(b.unread > 0) - Number(a.unread > 0) ||
          PRESENCE_ORDER.indexOf(a.presence) - PRESENCE_ORDER.indexOf(b.presence) ||
          (b.lastAt ?? 0) - (a.lastAt ?? 0) ||
          a.name.localeCompare(b.name),
      )
      .slice(0, WATCH_PEOPLE_MAX);
    people.push(...here);

    for (const room of rooms) {
      const last = room.lastMessage;
      if (!room.isMember || !last) continue;
      chats.push({
        id: room.id,
        orgId: m.orgId,
        kind: "channel",
        name: clip(`#${room.name}`, 40),
        with: null,
        unread: room.unreadCount,
        mentions: room.mentionCount,
        muted: room.muted,
        last: {
          author: last.authorType === "person" && last.authorId === userId ? "" : clip(last.authorName ?? "", 40),
          mine: last.authorType === "person" && last.authorId === userId,
          text: last.preview,
          media: last.mediaKind,
          at: last.createdAt.getTime(),
        },
      });
    }
    for (const dm of dms) {
      const last = lastOfDm(dm);
      if (!last) continue;
      const agent = dm.with.type === "agent" ? byId.get(dm.with.id) : undefined;
      chats.push({
        id: dm.channelId,
        orgId: m.orgId,
        kind: "dm",
        name: clip(dm.with.name, 40),
        with: {
          type: dm.with.type,
          id: dm.with.id,
          look: dm.with.type === "agent" ? lookOf(agent?.appearance as AgentAppearance | null | undefined) : null,
          photo: dm.with.type === "person" ? (photoOf.get(dm.with.id) ?? null) : null,
        },
        unread: dm.unread,
        mentions: dm.unread,
        muted: false,
        last: { ...last, author: clip(last.author, 40) },
      });
    }
  });

  const fresh = (c: WatchChat) => c.unread > 0 && !c.muted;
  chats.sort((a, b) => Number(fresh(b)) - Number(fresh(a)) || (b.last?.at ?? 0) - (a.last?.at ?? 0));

  return {
    v: 1,
    at: now.getTime(),
    now: nowItems,
    team,
    orgs: memberships.map((m) => ({
      id: m.orgId,
      name: clip(m.orgName, 40),
      logo: m.orgLogo ?? null,
      accent: m.orgAccent ?? null,
    })),
    people,
    chats: chats.slice(0, WATCH_CHATS_MAX),
  };
}

export interface WatchMessage {
  id: string;
  author: { type: "person" | "agent" | "app"; id: string | null; name: string; look: WatchLook | null; photo: Photo };
  mine: boolean;
  /** Yours: the id it was sent with, so a voice message sent from the wrist is known when it comes; else null. */
  clientId: string | null;
  /** Its words, in markdown, cut at a length a wrist reads; empty for a GIF, a sticker or a voice message alone. */
  text: string;
  media: "gif" | "sticker" | "voice" | null;
  /** Files sent with it: the watch says how many, the phone opens them. */
  files: number;
  at: number;
}

export interface WatchChatThread {
  id: string;
  orgId: string;
  kind: "channel" | "dm";
  /** "#channel", or who the DM is with. */
  name: string;
  /** The latest messages, oldest first: only what the chat shows people (no notice for the agents, no routine's call). */
  messages: WatchMessage[];
}

/** One conversation as the watch reads it: its latest messages, plain enough for a wrist, each with who wrote it. */
export async function watchChatOf(
  db: Database,
  userId: string,
  orgId: string,
  channelId: string,
): Promise<WatchChatThread> {
  const list = await listMessages(db, userId, orgId, channelId, { limit: WATCH_CHAT_MESSAGES * 2 });
  const [room] = await db
    .select({ name: channels.name, kind: channels.kind })
    .from(channels)
    .where(and(eq(channels.orgId, orgId), eq(channels.id, channelId)));
  const dm = room?.kind === "dm" ? (await listDms(db, userId, orgId, channelId))[0] : undefined;

  const shown = list
    .filter(
      (m) =>
        !(m.author.type === "person" && m.meta.routine) &&
        !isQuietNotice(m.meta) &&
        !m.meta.mediaAfter &&
        (readableBody(wordsOf(m.body, m.meta), m.meta).trim() ||
          previewMediaKind(m.body, m.meta) ||
          fileIdsOf(m.meta).length > 0),
    )
    .slice(-WATCH_CHAT_MESSAGES);
  const authors = (type: "person" | "agent") => [
    ...new Set(shown.flatMap((m) => (m.author.type === type && m.author.id ? [m.author.id] : []))),
  ];
  const personIds = authors("person");
  const agentIds = authors("agent");
  const [persons, bots] = await Promise.all([
    personIds.length
      ? db
          .select({ id: users.id, name: users.name, image: users.image })
          .from(users)
          .where(inArray(users.id, personIds))
      : [],
    agentIds.length
      ? db
          .select({ id: agents.id, name: agents.name, appearance: agents.appearance })
          .from(agents)
          .where(and(eq(agents.orgId, orgId), inArray(agents.id, agentIds)))
      : [],
  ]);
  const personBy = new Map(persons.map((p) => [p.id, p]));
  const agentBy = new Map(bots.map((a) => [a.id, a]));

  return {
    id: channelId,
    orgId,
    kind: room?.kind === "dm" ? "dm" : "channel",
    name: clip(dm ? dm.with.name : `#${room?.name ?? ""}`, 40),
    messages: shown.map((m): WatchMessage => {
      const person = m.author.type === "person" && m.author.id ? personBy.get(m.author.id) : undefined;
      const agent = m.author.type === "agent" && m.author.id ? agentBy.get(m.author.id) : undefined;
      const app = m.meta.app as { name?: unknown } | undefined;
      const text = readableBody(wordsOf(m.body, m.meta), m.meta).trim();
      return {
        id: m.id,
        author: {
          type: m.author.type,
          id: m.author.id,
          name: clip(person?.name ?? agent?.name ?? (typeof app?.name === "string" ? app.name : ""), 40),
          look: m.author.type === "agent" ? lookOf(agent?.appearance as AgentAppearance | null | undefined) : null,
          photo: person?.image ?? null,
        },
        mine: m.author.type === "person" && m.author.id === userId,
        clientId: m.author.type === "person" && m.author.id === userId ? m.clientId : null,
        text: text.length > WATCH_MESSAGE_CHARS ? `${text.slice(0, WATCH_MESSAGE_CHARS - 1).trimEnd()}…` : text,
        media: previewMediaKind(m.body, m.meta),
        files: fileIdsOf(m.meta).length,
        at: new Date(m.createdAt).getTime(),
      };
    }),
  };
}
