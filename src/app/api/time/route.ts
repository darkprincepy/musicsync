// Edge runtime: no cold start, answers close to the user, so clock-sync samples are accurate.
export const runtime = "edge";
export const dynamic = "force-dynamic";

export function GET() {
  return Response.json({ now: Date.now() }, { headers: { "Cache-Control": "no-store" } });
}
