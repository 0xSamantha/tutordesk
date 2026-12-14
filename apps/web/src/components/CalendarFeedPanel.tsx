import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { apiFetch } from "../lib/api";

type FeedResponse = {
  scope: "tutor" | "parent";
  url: string;
};

export function CalendarFeedPanel() {
  const [url, setUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const generate = useMutation({
    mutationFn: () =>
      apiFetch<FeedResponse>("/api/v1/calendar/token", {
        method: "POST",
      }),
    onSuccess: (data) => {
      setUrl(data.url);
      setCopied(false);
    },
  });

  const revoke = useMutation({
    mutationFn: () =>
      apiFetch("/api/v1/calendar/token", {
        method: "DELETE",
      }),
    onSuccess: () => {
      setUrl(null);
      setCopied(false);
    },
  });

  async function copy() {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <section className="panel feed-panel">
      <div className="panel-header">
        <div>
          <p className="eyebrow">Calendar feed</p>
          <h2>Subscribe from your calendar</h2>
        </div>
      </div>
      <div className="panel-body">
        <p className="muted-copy">
          Generate a read-only ICS link for Google Calendar, Apple Calendar, or another calendar
          client. Private notes are never included.
        </p>

        {url ? (
          <>
            <code className="feed-url">{url}</code>
            <div className="confirm-row">
              <button className="button button-secondary" type="button" onClick={copy}>
                {copied ? "Copied" : "Copy link"}
              </button>
              <button
                className="button button-quiet"
                type="button"
                disabled={revoke.isPending}
                onClick={() => revoke.mutate()}
              >
                {revoke.isPending ? "Revoking…" : "Revoke link"}
              </button>
            </div>
            <p className="field-hint">
              Treat this link like a password. Generating a new link revokes the old one.
            </p>
          </>
        ) : (
          <button
            className="button button-secondary"
            type="button"
            disabled={generate.isPending}
            onClick={() => generate.mutate()}
          >
            {generate.isPending ? "Generating…" : "Generate calendar link"}
          </button>
        )}

        {generate.error ? (
          <p className="form-error" role="alert">
            {generate.error instanceof Error
              ? generate.error.message
              : "The feed link could not be generated."}
          </p>
        ) : null}
        {revoke.error ? (
          <p className="form-error" role="alert">
            {revoke.error instanceof Error
              ? revoke.error.message
              : "The feed link could not be revoked."}
          </p>
        ) : null}
      </div>
    </section>
  );
}
