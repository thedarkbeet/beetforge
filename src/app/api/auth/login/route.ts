import bcrypt from "bcrypt";
import { NextResponse } from "next/server";

import { rateLimited } from "@/src/lib/api-errors";
import { createSession } from "@/src/lib/auth/sessions";
import { prisma } from "@/src/lib/prisma";
import { logServerError } from "@/src/lib/server-log";
import { parseCredentials } from "@/src/server/auth/credentials";
import { clientIp, consumeAttempt, forgiveLogin } from "@/src/server/auth/throttle";

export async function POST(req: Request) {
  try {
    const credentials = parseCredentials(await req.json().catch(() => null));
    if (!credentials || !credentials.email || !credentials.password) {
      return NextResponse.json({ error: "Invalid credentials" }, { status: 400 });
    }

    const { email, password } = credentials;
    // Counted before any lookup or bcrypt work, so a blocked attempt costs little (BF-15).
    const signals = { email, ip: clientIp(req.headers) };
    const decision = await consumeAttempt(prisma, "login", signals, new Date());
    if (!decision.allowed)
      return rateLimited(decision.retryAfterSeconds);

    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) {
      return NextResponse.json({ error: "Invalid credentials" }, { status: 401 });
    }

    const ok = await bcrypt.compare(password, user.passwordHash);
    if (!ok) {
      return NextResponse.json({ error: "Invalid credentials" }, { status: 401 });
    }

    await forgiveLogin(prisma, signals);
    await createSession(user.id);
    return NextResponse.json({ ok: true }, { status: 200 });
  }
  catch (error) {
    logServerError("auth.login", error);
    return NextResponse.json({ error: "server error" }, { status: 500 });
  }
}
