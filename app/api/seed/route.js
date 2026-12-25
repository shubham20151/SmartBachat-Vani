export async function GET() {
  return Response.json(
    { ok: false, message: "Seed endpoint is not configured yet." },
    { status: 501 }
  );
}
