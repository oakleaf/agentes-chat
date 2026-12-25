import type { Approval } from "@agenteschat/client";
import { useTranslation } from "react-i18next";
import "./held-call.css";

// A character nobody sees (one that turns the text around, a space of no width) is written out by its code.
const UNSEEN = /[\p{C}\p{Default_Ignorable_Code_Point}\u2028\u2029]/gu;
const written = (text: string) =>
  text.replace(UNSEEN, (c) => (c === "\n" ? c : `\\u{${c.codePointAt(0)?.toString(16)}}`));

const partsOf = (value: unknown): [string, unknown][] =>
  Array.isArray(value)
    ? value.map((one, i) => [String(i + 1), one])
    : value && typeof value === "object"
      ? Object.entries(value)
      : [];

function Value({ name, value, tool }: { name: string; value: unknown; tool: string }) {
  const { t, i18n } = useTranslation();
  const parts = partsOf(value);
  const [only] = parts;
  // One thing inside another stays on one line: "operations › 1 › update".
  if (only && parts.length === 1) return <Value name={`${name} › ${only[0]}`} value={only[1]} tool={tool} />;
  if (only)
    return (
      <li>
        <span className="held-call__name">{written(name)}</span>
        <ul>
          {parts.map(([part, one]) => (
            <Value key={part} name={part} value={one} tool={tool} />
          ))}
        </ul>
      </li>
    );
  const text = typeof value === "string" && value ? value : JSON.stringify(value);
  // Google Ads writes money in millionths, and the call doesn't say in which currency.
  const money = tool.startsWith("googleads___") && /micros$/i.test(name) && /^-?\d{1,15}$/.test(text);
  return (
    <li>
      <span className="held-call__name">{written(name)}</span> <b>{written(text)}</b>
      {money && (
        <span className="held-call__money">
          {t("approval.heldMoney", {
            amount: new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 6 }).format(Number(text) / 1e6),
          })}
        </span>
      )}
    </li>
  );
}

/**
 * A call its company's door holds, other than a mail, as what it is: the system and the tool by the door's own names,
 * and every value that will be sent, whole. What is said once (an account) comes before what is nested.
 */
export function HeldCall({ tool, params }: { tool: string; params: Approval["params"] }) {
  const values = Object.entries(params ?? {}).sort(
    ([, a], [, b]) => +(partsOf(a).length > 0) - +(partsOf(b).length > 0),
  );
  return (
    <div className="held-call">
      <p className="held-call__tool">{tool.split("___").join(" · ")}</p>
      <ul>
        {values.map(([name, value]) => (
          <Value key={name} name={name} value={value} tool={tool} />
        ))}
      </ul>
    </div>
  );
}
