import { randomBytes } from "node:crypto";

/**
 * W3C Trace Context and W3C Baggage on a connected server's tool call, in the keys MCP reserves for them in
 * `params._meta` (`traceparent`, `baggage`; https://modelcontextprotocol.io/specification/2026-07-28/basic#_meta).
 * A run is one trace, its id the run's own (a UUID's 16 bytes), so the run is found from any call and any call from
 * the run with no lookup; each call to a server is a span of its own, kept on the call's audit row. The server keeps
 * our span as its own span's parent, so a run's calls, and what the server did with each, are one trace.
 */

/** The trace of a run: its id's 32 hex digits, or null for an id that is not one (W3C forbids all zeros). */
export function runTraceId(runId: string | null | undefined): string | null {
  const hex = (runId ?? "").replaceAll("-", "").toLowerCase();
  return /^[0-9a-f]{32}$/.test(hex) && !/^0+$/.test(hex) ? hex : null;
}

/** A new span id: 8 random bytes in hex, never all zeros (W3C). */
export function newSpanId(): string {
  for (;;) {
    const id = randomBytes(8).toString("hex");
    if (id !== "0000000000000000") return id;
  }
}

/** `traceparent` version 00, sampled: the call is part of the trace whoever records it. */
export const traceparent = (traceId: string, spanId: string) => `00-${traceId}-${spanId}-01`;

/**
 * The approval a person gave the call, as W3C Baggage: its id (Agentes holds the record) and who approved it. Values
 * are percent-encoded as Baggage asks; both are ids, never the action's words.
 */
export const approvalBaggage = (approval: { id: string; approver: string }) =>
  `agentes.approval.id=${encodeURIComponent(approval.id)},agentes.approval.approver=${encodeURIComponent(approval.approver)}`;
