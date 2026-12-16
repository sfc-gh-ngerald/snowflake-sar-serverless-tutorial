// Health check used by serverless compute. Must answer instantly (< ~100 ms).
export const dynamic = "force-dynamic";

export function GET() {
  return Response.json({ status: "ok" });
}
