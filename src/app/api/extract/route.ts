import { NextRequest, NextResponse } from "next/server";
import { cleanText } from "@/lib/rag/chunk";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_BYTES = 25 * 1024 * 1024;
const MAX_CHARS = 600_000;

const TEXT_EXT =
  /\.(txt|md|markdown|mdx|csv|tsv|json|jsonl|ya?ml|toml|ini|cfg|conf|log|tex|rtf?|xml|html?|css|scss|less|js|jsx|mjs|cjs|ts|tsx|py|ipynb|rb|go|rs|java|kt|swift|c|h|cc|cpp|hpp|cs|php|sql|sh|bash|zsh|ps1|env|dockerfile|gitignore)$/i;

/**
 * Turn an uploaded file into plain text.
 * PDFs are parsed with unpdf; text/code files are decoded as UTF-8.
 */
export async function POST(req: NextRequest) {
  let file: File | null = null;
  try {
    const form = await req.formData();
    const value = form.get("file");
    if (value instanceof File) file = value;
  } catch {
    return NextResponse.json({ error: "Expected a multipart form with a file" }, { status: 400 });
  }

  if (!file) return NextResponse.json({ error: "No file received" }, { status: 400 });
  if (file.size > MAX_BYTES) {
    return NextResponse.json(
      { error: `${file.name || "That file"} is larger than ${Math.round(MAX_BYTES / 1e6)} MB` },
      { status: 413 }
    );
  }

  const name = file.name || "file";
  const isPdf = file.type === "application/pdf" || /\.pdf$/i.test(name);
  const isText =
    file.type.startsWith("text/") ||
    file.type === "application/json" ||
    /(json|xml|yaml|csv|x-sh)/.test(file.type) ||
    TEXT_EXT.test(name);

  try {
    let text = "";
    let pages: number | undefined;

    if (isPdf) {
      const { extractText, getDocumentProxy } = await import("unpdf");
      const pdf = await getDocumentProxy(new Uint8Array(await file.arrayBuffer()));
      const result = await extractText(pdf, { mergePages: true });
      text = result.text;
      pages = result.totalPages;
    } else if (isText) {
      text = await file.text();
    } else {
      return NextResponse.json(
        { error: `Unsupported file type: ${file.type || name.split(".").pop() || "unknown"}. Try PDF, text, Markdown, CSV, JSON or code files.` },
        { status: 415 }
      );
    }

    text = cleanText(text);
    if (!text) {
      return NextResponse.json(
        { error: isPdf ? "No text found in that PDF. Scanned pages need OCR first." : "That file looks empty." },
        { status: 422 }
      );
    }

    const truncated = text.length > MAX_CHARS;
    return NextResponse.json({
      text: truncated ? text.slice(0, MAX_CHARS) : text,
      pages,
      chars: Math.min(text.length, MAX_CHARS),
      truncated,
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ error: `Could not read ${name}: ${message}` }, { status: 500 });
  }
}
