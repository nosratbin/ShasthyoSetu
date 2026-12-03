import "server-only";
import { createEnv } from "@t3-oss/env-nextjs";
import { z } from "zod";

// Server secrets, validated on first import so a missing value fails loudly at startup.
export const env = createEnv({
  server: {
    DATABASE_URL: z.string().url(),
    NEON_AUTH_BASE_URL: z.string().url(),
    NEON_AUTH_COOKIE_SECRET: z.string().min(32),
    AWS_ENDPOINT_URL_S3: z.string().url(),
    AWS_REGION: z.string().min(1),
    AWS_ACCESS_KEY_ID: z.string().min(1),
    AWS_SECRET_ACCESS_KEY: z.string().min(1),
    NEON_REALTIME_URL: z.string().url(),
    NEON_REALTIME_SECRET: z.string().min(1),
    NEON_FUNCTION_HOST_SUFFIX: z.string().min(1),
    NEON_BRANCH_ID: z.string().min(1),
    OTP_PEPPER: z.string().min(32),
    GEMINI_API_KEY: z.string().min(1).optional(), // AI features return 503 without it
    GEMINI_MODEL: z.string().min(1).optional(),
    GEMINI_PAID_TIER: z.enum(["true", "false"]).optional(), // only "true" lets real patients' files reach Gemini
  },
  experimental__runtimeEnv: {},
});
