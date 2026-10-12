import { NextResponse } from "next/server";
import { PROVIDERS } from "@/lib/search";

export const dynamic = "force-dynamic";

export function GET() {
  return NextResponse.json({
    providers: Object.values(PROVIDERS).map((p) => ({
      id: p.id,
      name: p.name,
      configured: p.configured(),
      hint: p.hint,
    })),
  });
}
