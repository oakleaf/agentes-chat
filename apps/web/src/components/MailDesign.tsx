import type { ApprovalEmail } from "@agenteschat/client";
import { isolatedPage } from "@agenteschat/client/lib/isolated-page";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import "./mail-design.css";

/**
 * The very HTML a held mail sends, sealed tighter than an agent's page (`HtmlFrame`): the sandbox allows nothing, so no
 * script runs, and the page's policy fetches nothing. Its text always follows, whole: a style can hide a word here, and
 * the company's door sends a design only when the text holds each of its words.
 */
export function MailDesign({ email }: { email: ApprovalEmail }) {
  const { t } = useTranslation();
  const page = useMemo(() => isolatedPage(email.html ?? ""), [email.html]);
  if (!email.html) return null;
  return (
    <div className="mail-design">
      <iframe
        className="mail-design__page"
        srcDoc={page}
        title={email.subject || t("approval.email.noSubject")}
        sandbox=""
        referrerPolicy="no-referrer"
      />
      <p className="mail-design__text">{t("approval.email.asText")}</p>
    </div>
  );
}
