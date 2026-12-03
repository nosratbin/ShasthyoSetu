"use client";
import { useSyncExternalStore } from "react";
import { formatDistanceToNowStrict } from "date-fns";

const noop = () => () => {};

/** Relative time ("5 minutes ago" / "in 3 hours") computed in the browser only, so server and client HTML match. */
export function TimeAgo({ at }: { at: Date | string | null }) {
  const d = at ? new Date(at) : null;
  const text = useSyncExternalStore(noop, () => (d ? formatDistanceToNowStrict(d, { addSuffix: true }) : "never"), () => null);
  return <time dateTime={d?.toISOString()}>{text ?? (d ? d.toISOString().slice(0, 16).replace("T", " ") + " UTC" : "never")}</time>;
}
