import { Ollama } from "ollama";

export function normalizeHost(h?: string): string {
  let host = (h || process.env.OLLAMA_HOST || "http://127.0.0.1:11434").trim();
  if (!/^https?:\/\//i.test(host)) host = "http://" + host;
  host = host.replace("//0.0.0.0", "//127.0.0.1");
  return host.replace(/\/+$/, "");
}

export function getClient(host?: string): Ollama {
  return new Ollama({ host: normalizeHost(host) });
}

export function parseKeepAlive(v: string): string | number | undefined {
  const s = v?.trim();
  if (!s) return undefined;
  return /^-?\d+$/.test(s) ? Number(s) : s;
}

export interface ModelMetadata {
  capabilities: string[];
  renderer?: string;
  parser?: string;
}

export async function getModelMetadata(client: Ollama, model: string): Promise<ModelMetadata> {
  try {
    const info = (await client.show({ model })) as unknown as {
      capabilities?: string[];
      renderer?: string;
      parser?: string;
    };
    return {
      capabilities: info.capabilities ?? [],
      renderer: info.renderer,
      parser: info.parser,
    };
  } catch {
    return { capabilities: [] };
  }
}

export async function getCapabilities(client: Ollama, model: string): Promise<string[]> {
  return (await getModelMetadata(client, model)).capabilities;
}

type ChatMessage = { role: "system" | "user" | "assistant"; content: string; images?: string[] };

/**
 * Some Ollama renderers (notably qwen3-vl-thinking) ignore `think: false` and
 * keep emitting the thinking channel. Starting the assistant turn with a
 * prefill makes those models answer directly instead. Only applied to
 * renderers known to have this problem so normal thinking-off works untouched.
 */
export function needsThinkOffPrefill(renderer?: string): boolean {
  return !!renderer && /^qwen3-vl/i.test(renderer);
}

export function withThinkOffPrefill<T extends ChatMessage>(
  messages: T[],
  opts: { canThink: boolean; think: boolean; renderer?: string; json?: boolean }
): T[] {
  if (!opts.canThink || opts.think || !needsThinkOffPrefill(opts.renderer)) return messages;
  // A bare space works for prose; JSON mode needs an opening brace to start the object.
  return [...messages, { role: "assistant", content: opts.json ? " {" : " " } as T];
}
