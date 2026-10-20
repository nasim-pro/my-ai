import type { MessageAttachment, Role } from "./types";

/**
 * Rough token estimate. English text is ~4 characters per token; this is
 * deliberately simple — its job is to keep old turns from silently dropping
 * the system prompt, not to be exact.
 */
export const estimateTokens = (text: string) => Math.ceil(text.length / 4);

/** Vision models spend a lot of tokens per image; use a conservative constant. */
const IMAGE_TOKENS = 1024;

type Tokenizable = {
  role?: Role;
  content: string;
  thinking?: string;
  attachments?: MessageAttachment[];
};

/**
 * Cost of one message. Only the latest user turn's images are actually sent,
 * so `includeImages` is opt-in; thinking is not sent back as history either.
 */
export function messageTokens(m: Tokenizable, includeImages = false): number {
  const images = includeImages
    ? (m.attachments ?? []).filter((a) => a.kind === "image").length
    : 0;
  return estimateTokens(m.content) + images * IMAGE_TOKENS + 8;
}

function lastUserIndex(messages: Tokenizable[]): number {
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i].role === "user") return i;
  }
  return -1;
}

export function estimateHistoryTokens(messages: Tokenizable[]): number {
  const withImages = lastUserIndex(messages);
  return messages.reduce((sum, m, i) => sum + messageTokens(m, i === withImages), 0);
}

/**
 * Space available for conversation history.
 * `numCtx` covers system prompt + retrieved context + history + the answer,
 * so reserve room for all of them.
 */
export function contextBudget(
  numCtx: number,
  opts: { search?: boolean; docs?: boolean } = {}
): number {
  const output = Math.min(2048, Math.max(768, Math.round(numCtx * 0.2)));
  const base = 400;
  const search = opts.search ? 1400 : 0;
  const docs = opts.docs ? 1400 : 0;
  return Math.max(512, numCtx - output - base - search - docs);
}

export interface TrimResult<T> {
  messages: T[];
  /** How many of the oldest messages were left out */
  dropped: number;
  used: number;
  /** True when even the newest message alone is larger than the budget */
  overBudget: boolean;
}

/**
 * Keep the newest turns that fit, and always keep the latest message.
 * Also drops a leading assistant turn so the model never starts mid-exchange.
 */
export function trimHistory<T extends Tokenizable>(messages: T[], budget: number): TrimResult<T> {
  const total = estimateHistoryTokens(messages);
  if (total <= budget) {
    return { messages, dropped: 0, used: total, overBudget: false };
  }

  const kept: T[] = [];
  const withImages = lastUserIndex(messages);
  let used = 0;
  for (let i = messages.length - 1; i >= 0; i--) {
    const cost = messageTokens(messages[i], i === withImages);
    if (kept.length && used + cost > budget) break;
    kept.unshift(messages[i]);
    used += cost;
  }

  // A history that starts with an assistant turn confuses most models.
  while (kept.length > 1 && kept[0].role === "assistant") {
    used -= messageTokens(kept[0]);
    kept.shift();
  }

  return {
    messages: kept,
    dropped: messages.length - kept.length,
    used,
    overBudget: used > budget,
  };
}

/** Compact form for the composer, e.g. 3.4k */
export function formatTokens(n: number): string {
  if (n < 1000) return String(n);
  return `${(n / 1000).toFixed(n >= 10_000 ? 0 : 1)}k`;
}
