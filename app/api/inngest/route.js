export async function GET() {
  return Response.json(
    { ok: false, message: "Inngest webhook is not configured yet." },
    { status: 501 }
  );
}

export async function POST() {
  return Response.json(
    { ok: false, message: "Inngest webhook is not configured yet." },
    { status: 501 }
  );
}

export async function PUT() {
  return Response.json(
    { ok: false, message: "Inngest webhook is not configured yet." },
    { status: 501 }
  );
}
