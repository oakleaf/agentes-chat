import { type Message, type PackageCard, useDecidePackage, usePackageReview } from "@agenteschat/client";
import { packageFan, packageWords } from "@agenteschat/client/lib/action-cards";
import { PRIVATE_AUDIENCE } from "@agenteschat/client/lib/audience";
import { MCP_ICON } from "@agenteschat/client/lib/connector-use";
import { errorText } from "@agenteschat/client/lib/errors";
import { takenHandles } from "@agenteschat/client/lib/new-agent";
import { ALL_IN, chosenPackage, type PackageChoice, packageChoices } from "@agenteschat/client/lib/package-choices";
import { type PackageMcpRow, usePackageMcps } from "@agenteschat/client/lib/package-mcps";
import { type PackagePluginRow, usePackagePlugins } from "@agenteschat/client/lib/package-plugins";
import { can } from "@agenteschat/client/lib/permissions";
import { Button, Dialog, DialogBody, DialogFooter, InfoHint, MenuItem, MoreMenu, PixelSky } from "@agenteschat/ui";
import { type CSSProperties, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { NewAudience } from "@/components/AgentAudience";
import { AgentAvatar } from "@/components/AgentAvatar";
import { appStoreReturn } from "@/components/app-store-context";
import { ConnectFlow, type FlowState } from "@/components/ConnectFlow";
import { ConnectorIcon } from "@/components/ConnectorIcon";
import { HelpLink } from "@/components/HelpLink";
import { ErrorState, LoadingList } from "@/components/Loading";
import { useOrg } from "@/components/org-context";
import { PackageReview } from "@/components/PackageReview";
import { PluginFlow, type PluginFlowState } from "@/components/plugins/PluginFlow";
import { pluginMark } from "@/components/plugins/plugin-store";
import { RequestCard } from "@/components/RequestCard";
import { agentCoverGround, agentCoverOptions } from "@/components/Sky";
import { useDirectory } from "@/hooks/useDirectory";
import { useFitStep } from "@/hooks/useFitStep";
import "./agent-package.css";

/** A card's name: one line at each size of the type scale, the largest first, then its words wrapping in the smallest. */
const NAME_FORMS = 4;

/**
 * An agent's name on its card, one line as wide as the picture: a size smaller while it runs past (`useFitStep`), its
 * words wrapping only when even the smallest can't hold it. Never a letter on a line of its own for a name that fits.
 */
function CardName({ name }: { name: string }) {
  const ref = useRef<HTMLElement>(null);
  const form = useFitStep(ref, NAME_FORMS, name);
  return (
    <strong ref={ref} className="agent-package__name" data-form={form || undefined}>
      {name}
    </strong>
  );
}

/**
 * The package's agents as a hand of portraits, each as it will be installed (renamed in the review, `chosenPackage`),
 * one its sender left out (`out`, by place) quiet.
 */
function PackagePortraits({ agents, out }: Pick<PackageCard, "agents"> & { out?: readonly boolean[] }) {
  const { t } = useTranslation();
  const [active, setActive] = useState(0);
  const current = agents[active];
  if (!current) return null;
  const { cards, previous, next } = packageFan(agents.length, active);
  const many = agents.length > 1;
  const paged = agents.length > cards.length;
  const bio = (
    <div className="agent-package__bio" aria-live="polite" aria-atomic="true">
      <div>
        <strong>{current.role}</strong> <bdi>@{current.handle}</bdi>
      </div>
      {current.skills.length > 0 && <div>{current.skills.join(" · ")}</div>}
    </div>
  );
  return (
    <div className="agent-package__team">
      <div className="agent-package__hand">
        {cards.map(({ index, angle, selected }) => {
          const agent = agents[index];
          if (!agent) return null;
          const color = agent.appearance.color ?? "sky";
          const portrait = (
            <span className="agent-package__print">
              <span className="agent-package__art">
                <PixelSky options={agentCoverOptions(color, { surface: "--raised", pool: () => [0.5, 0.65] })} />
                <span className="agent-package__face">
                  <AgentAvatar
                    agent={agent}
                    name={agent.name}
                    size="fill"
                    ground={agentCoverGround(color)}
                    framed={false}
                  />
                </span>
              </span>
              <CardName name={agent.name} />
            </span>
          );
          return (
            <div
              className="agent-package__card"
              key={agent.handle}
              data-front={selected}
              data-off={out?.[index] || undefined}
              style={{ "--turn": `${angle}deg` } as CSSProperties}
            >
              {many ? (
                <Button
                  variant="bare"
                  className="agent-package__pick"
                  aria-label={agent.name}
                  aria-pressed={selected}
                  onClick={() => setActive(index)}
                >
                  {portrait}
                </Button>
              ) : (
                portrait
              )}
            </div>
          );
        })}
      </div>
      {paged && bio}
      <div className="agent-package__caption">
        {many && (
          <Button
            size="sm"
            iconOnly
            icon="chevronLeft"
            aria-label={t("look.previous")}
            onClick={() => setActive(previous)}
          />
        )}
        {paged ? (
          <span className="agent-package__position">
            {active + 1} / {agents.length}
          </span>
        ) : (
          bio
        )}
        {many && (
          <Button size="sm" iconOnly icon="chevronRight" aria-label={t("look.next")} onClick={() => setActive(next)} />
        )}
      </div>
    </div>
  );
}

function PackageApps({ card }: { card: PackageCard }) {
  const { t } = useTranslation();
  const { org, me } = useOrg();
  const { installed, rows, ready, pending, error, retry } = usePackageMcps(t, org.id, me.user.id, card);
  const [flow, setFlow] = useState<FlowState | null>(null);
  const [all, setAll] = useState(false);
  const select = ({ item, remote, url, ids }: PackageMcpRow) => {
    if (item?.needsReconnect) setFlow({ step: 0, def: item.def, item, mode: "reconnect" });
    else if (item) setFlow({ step: "open", item, page: item.toolsError ? "tools" : "who" });
    else setFlow({ step: 0, def: remote, url, personal: true, initialAgentIds: ids });
  };
  return (
    <div className="agent-package__apps">
      <div className="agent-package__apps-heading">
        <strong>{t("agentPackage.apps")}</strong>
        {installed && !pending && !error && (
          <span role="status">{t("agentPackage.progress", { ready, total: rows.length })}</span>
        )}
      </div>
      {error ? (
        <ErrorState error={error} onRetry={() => void retry()} />
      ) : pending ? (
        <LoadingList count={Math.min(rows.length, 3)} />
      ) : (
        <>
          {(all ? rows : rows.slice(0, 3)).map((row) => (
            <div className="agent-package__app ac-mediarow" key={row.url}>
              <span className="ac-mediarow__face">
                <ConnectorIcon def={row.def ?? MCP_ICON} label={row.label} />
              </span>
              <div className="ac-mediarow__head">
                <b>
                  <bdi>{row.label}</bdi>
                </b>
                <bdi className="ac-mediarow__meta">{row.handles}</bdi>
              </div>
              <div className="ac-mediarow__body">
                <div>{row.request.why}</div>
                {installed && !row.action && (
                  <span className="agent-package__note">{t("agentPackage.unavailable")}</span>
                )}
              </div>
              {installed && row.action && (
                <div className="ac-mediarow__end">
                  <Button
                    size="sm"
                    variant={row.ready ? "ghost" : "well"}
                    icon={row.ready ? "check" : undefined}
                    aria-label={`${row.action} · ${row.label}`}
                    onClick={() => select(row)}
                  >
                    {row.action}
                  </Button>
                </div>
              )}
            </div>
          ))}
          {rows.length > 3 && (
            <Button size="sm" variant="ghost" aria-expanded={all} onClick={() => setAll(!all)}>
              {all ? t("agentPackage.fewer") : t("agentPackage.showApps", { total: rows.length })}
            </Button>
          )}
        </>
      )}
      {flow && (
        <ConnectFlow
          flow={flow}
          onChange={setFlow}
          onClose={() => setFlow(null)}
          returnTo={appStoreReturn(window.location.pathname)}
        />
      )}
    </div>
  );
}

/**
 * The plugins the package asked for (ADR 0301, addendum of 2026-12-15), as its MCP connections above: each on its agent,
 * installed by the sender once the package is in, through the plugin's own flow from Lodi's card.
 */
function PackagePlugins({ card, message }: { card: PackageCard; message: Message }) {
  const { t } = useTranslation();
  const { org, me } = useOrg();
  const { installed, rows, ready, pending, error, retry, recipes, xCallbackUrl } = usePackagePlugins(
    t,
    org.id,
    me.user.id,
    card,
    can(org, "manage_connectors"),
  );
  const [flow, setFlow] = useState<PluginFlowState | null>(null);
  const select = ({ plugin, agentId, installId }: PackagePluginRow) =>
    agentId && setFlow({ plugin, agentId, installId, fromPackage: message.id });
  // What a click also does, while one with a program waits for it.
  const runsCode = rows.some((row) => row.action && !row.ready && row.recipe?.program);
  return (
    <div className="agent-package__apps">
      <div className="agent-package__apps-heading">
        <strong>{t("plugins.settings.title")}</strong>
        {installed && !pending && !error && (
          <span role="status">{t("agentPackage.progress", { ready, total: rows.length })}</span>
        )}
      </div>
      {error ? (
        <ErrorState error={error} onRetry={() => void retry()} />
      ) : pending ? (
        <LoadingList count={Math.min(card.plugins?.length ?? 1, 3)} />
      ) : (
        <>
          {rows.map((row) => (
            <div className="agent-package__app ac-mediarow" key={row.key}>
              <span className="ac-mediarow__face">
                <ConnectorIcon def={row.recipe ? pluginMark(row.recipe) : MCP_ICON} label={row.label} />
              </span>
              <div className="ac-mediarow__head">
                <b>
                  <bdi>{row.label}</bdi>
                </b>
                <bdi className="ac-mediarow__meta">{row.handle}</bdi>
              </div>
              <div className="ac-mediarow__body">
                <div>{row.request.why}</div>
                {row.note && <span className="agent-package__note">{row.note}</span>}
              </div>
              {row.action && (
                <div className="ac-mediarow__end">
                  <Button
                    size="sm"
                    variant={row.ready ? "ghost" : "well"}
                    icon={row.ready ? "check" : undefined}
                    aria-label={`${row.action} · ${row.label} · ${row.handle}`}
                    onClick={() => select(row)}
                  >
                    {row.action}
                  </Button>
                </div>
              )}
            </div>
          ))}
          {runsCode && <p className="agent-package__note">{t("agentPackage.pluginsRunCode")}</p>}
        </>
      )}
      <PluginFlow
        flow={flow}
        recipes={recipes}
        xCallbackUrl={xCallbackUrl}
        onChange={setFlow}
        onClose={() => setFlow(null)}
      />
    </div>
  );
}

export function AgentPackageCard({ message, card }: { message: Message; card: PackageCard }) {
  const { t, i18n } = useTranslation();
  const { org, me } = useOrg();
  const dir = useDirectory(org.id);
  const [review, setReview] = useState(false);
  const [choice, setChoice] = useState<PackageChoice>(ALL_IN);
  const open = card.state === "pending";
  const mine = card.forUserId === me.user.id;
  const choosing = open && mine;
  const decide = useDecidePackage(org.id, message.id, card.digest);
  const details = usePackageReview(org.id, message.id, choosing && review);
  const taken = useMemo(() => takenHandles([...dir.agentById.values()], dir.members), [dir.agentById, dir.members]);
  // The package as its sender left it in the review: its agents renamed, and the requests of those that come.
  const chosen = useMemo(() => (choosing ? chosenPackage(card, choice, taken) : card), [choosing, card, choice, taken]);
  const out = card.agents.map((agent) => choosing && choice.skip.includes(agent.handle));
  const { notes, end, detail } = packageWords(t, card);
  const who = (idPrefix: string) => (
    <NewAudience
      value={choice.audience ?? PRIVATE_AUDIENCE}
      onChange={(audience) => setChoice({ ...choice, audience })}
      ownerUserId={me.user.id}
      idPrefix={idPrefix}
      disabled={decide.isPending}
    />
  );
  const installed = card.state === "installed";
  const installing = decide.isPending && decide.variables?.decision === "install";
  const installNow = (onSuccess?: () => void) =>
    decide.mutate({ decision: "install", choices: packageChoices(card, choice, taken) }, { onSuccess });
  return (
    <>
      <RequestCard
        id={message.id}
        kind="team"
        agent={message.author.id ? dir.anyAgent(message.author.id) : undefined}
        label={t("agentPackage.title")}
        what={card.name}
        mine={mine}
        waitingFor={t("agentPackage.onlySender")}
        // Installed or refused, how it ended is the card's title and what is left to do stays under it.
        heading={
          installed ? { title: end } : card.state === "invalid" ? { title: t("agentPackage.invalid") } : undefined
        }
        ended={installed || card.state === "invalid"}
        lead={installed ? undefined : card.state === "invalid" ? end : <strong>{card.name}</strong>}
        locked={decide.isPending}
        answer={card.state === "declined" ? { done: false, text: end } : undefined}
        body={
          <div className="agent-package">
            {card.description && <p>{card.description}</p>}
            <PackagePortraits agents={chosen.agents} out={out} />
            {!!chosen.mcps?.length && (open || (mine && card.state === "installed")) && <PackageApps card={chosen} />}
            {!!chosen.plugins?.length && (open || (mine && card.state === "installed")) && (
              <PackagePlugins card={chosen} message={message} />
            )}
            {choosing && who(message.id)}
            {open && mine && notes.length > 0 && <p className="agent-package__note">{notes.join(" ")}</p>}
            {mine && card.state === "invalid" && (
              <span className="ac-hintline">
                <HelpLink slug="agent-packages">{t("agentPackage.how")}</HelpLink>
                {detail && <InfoHint name={t("common.about", { label: t("agentPackage.how") })}>{detail}</InfoHint>}
              </span>
            )}
            {open && decide.isError && (
              <p role="alert" className="rq__error">
                {errorText(t, decide.error, i18n.language)}
              </p>
            )}
          </div>
        }
        actions={
          open &&
          mine && (
            <>
              <Button
                size="sm"
                variant="primary"
                loading={installing}
                disabled={decide.isPending}
                onClick={() => installNow()}
              >
                {t("agentPackage.install")}
              </Button>
              <Button size="sm" onClick={() => setReview(true)}>
                {t("agentPackage.review")}
              </Button>
              <MoreMenu loading={decide.isPending && !installing} disabled={decide.isPending}>
                <MenuItem onSelect={() => decide.mutate({ decision: "decline" })}>{t("agentPackage.decline")}</MenuItem>
              </MoreMenu>
            </>
          )
        }
      />
      {mine && open && review && (
        <Dialog
          open
          onOpenChange={setReview}
          title={card.name}
          description={t("agentPackage.reviewHint")}
          closeLabel={t("common.close")}
        >
          <DialogBody>
            {details.isError ? (
              <ErrorState error={details.error} onRetry={() => void details.refetch()} />
            ) : !details.data ? (
              <LoadingList count={4} />
            ) : (
              <div className="agent-package__sections">
                <PackageReview card={card} details={details.data} choice={choice} onChoice={setChoice} taken={taken} />
                {who(`${message.id}-review`)}
                {!!chosen.mcps?.length && <PackageApps card={chosen} />}
                {!!chosen.plugins?.length && <PackagePlugins card={chosen} message={message} />}
                {notes.length > 0 && <p className="agent-package__note">{notes.join(" ")}</p>}
                {decide.isError && (
                  <p role="alert" className="rq__error">
                    {errorText(t, decide.error, i18n.language)}
                  </p>
                )}
              </div>
            )}
          </DialogBody>
          {details.data && (
            <DialogFooter>
              <Button onClick={() => setReview(false)}>{t("common.cancel")}</Button>
              <Button
                variant="primary"
                loading={installing}
                disabled={decide.isPending}
                onClick={() => installNow(() => setReview(false))}
              >
                {t("agentPackage.install")}
              </Button>
            </DialogFooter>
          )}
        </Dialog>
      )}
    </>
  );
}
