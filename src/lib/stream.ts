/** Read a newline-delimited JSON stream and call onEvent for each parsed line. */
export async function readNdjson<T>(body: ReadableStream<Uint8Array>, onEvent: (e: T) => void) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let nl: number;
    while ((nl = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, nl).trim();
      buffer = buffer.slice(nl + 1);
      if (!line) continue;
      try {
        onEvent(JSON.parse(line) as T);
      } catch {
        /* ignore malformed line */
      }
    }
  }
}
