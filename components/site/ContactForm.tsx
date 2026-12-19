"use client";

import { useState, type FormEvent } from "react";
import type { UiStrings } from "@/lib/ui-strings";

type Status = { tone: "ok" | "bad"; text: string };

/** The contact form. Posts to the site's own Worker, which stores the
 *  message in its D1 table and answers whether it was kept; the status
 *  line under the button says so in words, in place. */
export default function ContactForm({ t }: { t: UiStrings }) {
  const [status, setStatus] = useState<Status | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const message = String(data.get("message") ?? "").trim();
    const email = String(data.get("email") ?? "").trim();
    if (!message) {
      setStatus({ tone: "bad", text: t.contactErrTry });
      return;
    }
    setBusy(true);
    setStatus(null);
    try {
      const response = await fetch("/api/_site/contact", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ message, email }),
      });
      const body = (await response.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (response.ok && body.ok) {
        setStatus({ tone: "ok", text: t.contactStored });
        form.reset();
      } else if (body.error === "invalid_email") {
        setStatus({ tone: "bad", text: t.contactErrEmail });
      } else if (body.error === "rate_limited") {
        setStatus({ tone: "bad", text: t.contactErrRate });
      } else {
        setStatus({ tone: "bad", text: t.contactErrTry });
      }
    } catch {
      setStatus({ tone: "bad", text: t.contactErrTry });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form data-shipsite-contact className="pp-form" onSubmit={(e) => void onSubmit(e)}>
      <div className="pp-formfield">
        <label className="pp-lab" htmlFor="pp-message">
          {t.contactMessageLabel}
        </label>
        <textarea
          id="pp-message"
          name="message"
          rows={6}
          required
          maxLength={20000}
          aria-describedby="pp-message-hint"
        />
        <p className="pp-field-hint" id="pp-message-hint">
          {t.contactMessageHint}
        </p>
      </div>
      <div className="pp-formfield">
        <label className="pp-lab" htmlFor="pp-email">
          {t.contactEmailLabel}
        </label>
        <input id="pp-email" name="email" type="email" required autoComplete="email" />
        <p className="pp-field-hint">{t.contactEmailHint}</p>
      </div>
      <button className="ss-primary pp-send" type="submit" aria-busy={busy || undefined} disabled={busy}>
        {busy ? t.contactSending : t.contactSend}
      </button>
      <p className="pp-status" data-shipsite-status role="status" aria-live="polite" data-tone={status?.tone ?? ""}>
        {status?.text ?? ""}
      </p>
    </form>
  );
}
