import bcrypt from "bcrypt";
import { NextResponse } from "next/server";

import { createSession } from "@/src/lib/auth/sessions";
import { prisma } from "@/src/lib/prisma";
import { parseCredentials } from "@/src/server/auth/credentials";

export async function POST(req: Request) {
  try {
    const credentials = parseCredentials(await req.json().catch(() => null));
    if (!credentials || !credentials.email || !credentials.password) {
      return NextResponse.json({ error: "Invalid credentials" }, { status: 400 });
    }

    const { email, password } = credentials;
    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) {
      return NextResponse.json({ error: "Invalid credentials" }, { status: 401 });
    }

    const ok = await bcrypt.compare(password, user.passwordHash);
    if (!ok) {
      return NextResponse.json({ error: "Invalid credentials" }, { status: 401 });
    }

    await createSession(user.id);
    return NextResponse.json({ ok: true }, { status: 200 });
  }
  catch {
    return NextResponse.json({ error: "server error" }, { status: 500 });
  }
}
