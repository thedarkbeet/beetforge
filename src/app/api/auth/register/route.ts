import bcrypt from "bcrypt";
import { NextResponse } from "next/server";

import { Prisma } from "@/src/generated/prisma/client";
import { rateLimited } from "@/src/lib/api-errors";
import { prisma } from "@/src/lib/prisma";
import { logServerError } from "@/src/lib/server-log";
import { parseCredentials } from "@/src/server/auth/credentials";
import { clientIp, consumeAttempt } from "@/src/server/auth/throttle";

const alreadyExists = () => NextResponse.json({ error: "User already exists" }, { status: 409 });

export async function POST(request: Request) {
  try {
    const credentials = parseCredentials(await request.json().catch(() => null));
    if (!credentials || !credentials.email || credentials.password.length < 8) {
      return NextResponse.json(
        { error: "Invalid email or password" },
        { status: 400 },
      );
    }

    const { email, password } = credentials;
    // Every valid-looking attempt counts, including duplicates (BF-15).
    const decision = await consumeAttempt(prisma, "register", { email, ip: clientIp(request.headers) }, new Date());
    if (!decision.allowed)
      return rateLimited(decision.retryAfterSeconds);

    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing)
      return alreadyExists();

    const passwordHash = await bcrypt.hash(password, 10);

    const user = await prisma.user.create({
      data: {
        email,
        passwordHash,
      },
      select: {
        id: true,
        email: true,
        createdAt: true,
      },
    });

    return NextResponse.json({ user }, { status: 201 });
  }
  catch (error) {
    // A concurrent registration of the same email loses on the unique index.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002")
      return alreadyExists();
    logServerError("auth.register", error);
    return NextResponse.json({ error: "server error" }, { status: 500 });
  }
}
