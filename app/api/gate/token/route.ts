import { cookies } from "next/headers";
import { NextResponse } from "next/server";

// Hands the member key to browsers that already passed the gate, so the
// Supabase client can attach it as the x-gh-key header RLS write policies check.
export async function GET() {
  const expected = process.env.GREENHOUSE_GATE_KEY;
  const got = (await cookies()).get("gh_gate")?.value;
  if (!expected || got !== expected) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  return NextResponse.json({ key: expected });
}
