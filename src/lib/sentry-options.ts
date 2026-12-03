// Shared Sentry settings for browser, server and edge. Health data must never leave in an event:
// automatic collection of user info, cookies, headers, bodies, query strings, DB values and local variables is off,
// and emergency tokens / Health IDs are masked anywhere they appear (URLs, messages, breadcrumbs, spans).

const MASKS: [RegExp, string][] = [
  [/\/e\/[A-Za-z0-9_-]{22}/g, "/e/[token]"], // emergency QR link = access to the card's emergency info
  [/SS-\d{4}-\d{4}-\d{4}/g, "SS-[health-id]"],
];

/** Returns a copy of any Sentry payload with secrets in its text masked. */
export function scrub<T>(payload: T): T {
  let json = JSON.stringify(payload);
  for (const [re, to] of MASKS) json = json.replace(re, to);
  return JSON.parse(json);
}

export const sentryOptions = {
  dsn: process.env.NEXT_PUBLIC_SENTRY_DSN, // unset = Sentry off
  environment: process.env.NEXT_PUBLIC_VERCEL_ENV ?? process.env.NODE_ENV,
  tracesSampleRate: process.env.NODE_ENV === "development" ? 1.0 : 0.1,
  enableLogs: true,
  dataCollection: {
    userInfo: false, cookies: false, httpHeaders: false, httpBodies: [], urlQueryParams: false,
    genAI: { inputs: false, outputs: false }, databaseQueryData: false, stackFrameVariables: false,
  },
  beforeSend: scrub,
  beforeSendTransaction: scrub,
  beforeSendLog: scrub,
};
