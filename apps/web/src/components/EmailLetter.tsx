import type { ApprovalEmail } from "@agenteschat/client";
import { Icon } from "@agenteschat/ui";
import { Fragment, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { EmailFiles } from "@/components/EmailFiles";
import { MailDesign } from "@/components/MailDesign";
import { useReveal } from "@/hooks/useReveal";
import { TYPED_VALUES } from "@/i18n";
import { Trans } from "@/i18n/Trans";
import "./email-letter.css";

/**
 * Of a mail its company's door holds: that it answers a conversation, which only its agent says, and each value the
 * mail itself doesn't show.
 */
export function HeldMailOthers({ email }: { email: ApprovalEmail }) {
  if (!email.others?.length) return null;
  return (
    <div className="email-letter__others">
      {email.original && (
        <p>
          <Trans
            i18nKey="approval.email.saysAnswers"
            values={{ subject: email.original.subject }}
            components={{ b: <b /> }}
            {...TYPED_VALUES}
          />
        </p>
      )}
      {email.others.map(({ name, value }) => (
        <p key={name}>
          {name}: {value}
        </p>
      ))}
    </div>
  );
}

/**
 * The email an approval writes, as it will be: De (the mailbox and its provider), Para, Assunto, the
 * text (folded to a few lines until "Ver mais" opens it in place, unless `full`), the files that leave with it and the
 * message it answers. Never the raw values.
 */
export function EmailLetter({ email, full }: { email: ApprovalEmail; full?: boolean }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const words = useRef<HTMLDivElement>(null);
  const reveal = useReveal(words, open);
  const long = email.body.length > 220 || email.body.split("\n").length > 4;
  const folded = !full && !open && long && !email.html;
  const people: [string, string[]][] = [
    [t("approval.email.to"), email.to],
    [t("approval.email.cc"), email.cc],
    [t("approval.email.bcc"), email.bcc],
  ];
  return (
    <div className="email-letter">
      <dl className="email-letter__head">
        <div className="email-letter__row">
          <dt>{t("approval.email.from")}</dt>
          <dd>
            <b>{email.from || email.mailbox}</b>
            {email.provider && <span className="email-letter__muted"> · {email.provider}</span>}
          </dd>
        </div>
        {people.map(([label, list]) =>
          list.length > 0 ? (
            <div key={label} className="email-letter__row">
              <dt>{label}</dt>
              <dd>
                <b>
                  {list.map((address, i) => (
                    // biome-ignore lint/suspicious/noArrayIndexKey: the email's recipients, in its order
                    <Fragment key={i}>
                      {i > 0 && " "}
                      <span className="email-letter__part">
                        {address}
                        {i < list.length - 1 && ","}
                      </span>
                    </Fragment>
                  ))}
                </b>
              </dd>
            </div>
          ) : null,
        )}
        <div className="email-letter__row">
          <dt>{t("approval.email.subject")}</dt>
          <dd className="email-letter__subject">{email.subject || t("approval.email.noSubject")}</dd>
        </div>
      </dl>
      <MailDesign email={email} />
      {email.body && (
        <div ref={words} className="email-letter__body" data-folded={folded ? "" : undefined}>
          {email.body}
        </div>
      )}
      {folded && (
        <button
          type="button"
          className="ac-link email-letter__more"
          onClick={() => {
            reveal();
            setOpen(true);
          }}
        >
          {t("channel.long.more")}
        </button>
      )}
      <EmailFiles files={email.files} />
      <HeldMailOthers email={email} />
      {email.original && !email.others && (
        <p className="email-letter__original ac-iconline">
          <Icon name="reply" size={14} />
          <span>
            <Trans
              i18nKey={
                email.verb === "forward"
                  ? email.original.from
                    ? "approval.email.forwardsFrom"
                    : "approval.email.forwards"
                  : email.original.from
                    ? "approval.email.answersFrom"
                    : "approval.email.answers"
              }
              values={{ subject: email.original.subject, from: email.original.from ?? "" }}
              components={{ b: <b /> }}
              {...TYPED_VALUES}
            />
          </span>
        </p>
      )}
    </div>
  );
}
