import * as Sentry from "@sentry/nextjs";
import { sentryOptions } from "@/lib/sentry-options";

// Replay records layout and clicks only: all text and inputs are masked and media blocked.
// Link addresses are masked too: /card links to /e/<token>. Not loaded at all on the emergency page itself.
const onEmergencyPage = window.location.pathname.startsWith("/e/");

Sentry.init({
  ...sentryOptions,
  integrations: onEmergencyPage ? [] : [Sentry.replayIntegration({
    maskAllText: true, maskAllInputs: true, blockAllMedia: true,
    maskAttributes: ["title", "placeholder", "aria-label", "href"], // SDK defaults + href
  })],
  replaysSessionSampleRate: 0.1,
  replaysOnErrorSampleRate: 1.0,
});

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
