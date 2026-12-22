-- BF-15: shared counters for login and registration throttling. Additive.
CREATE TABLE "AuthThrottle" (
    "key" TEXT NOT NULL,
    "windowStart" TIMESTAMP(3) NOT NULL,
    "count" INTEGER NOT NULL,

    CONSTRAINT "AuthThrottle_pkey" PRIMARY KEY ("key")
);

CREATE INDEX "AuthThrottle_windowStart_idx" ON "AuthThrottle"("windowStart");
