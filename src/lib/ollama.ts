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

export async function getCapabilities(client: Ollama, model: string): Promise<string[]> {
  try {
    const info = (await client.show({ model })) as unknown as { capabilities?: string[] };
    return info.capabilities ?? [];
  } catch {
    return [];
  }
}
