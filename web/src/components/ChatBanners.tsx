import { lazy, Suspense, useEffect, useState } from "react";
import { api, isFailoverModelError, type FailoverModelError } from "../lib/api";
import { botScopedKey } from "../lib/botThreads";
import { findOnlinePeerNode, switchToNodeUrl, type KnownNode } from "../lib/nodeFailover";
import { chatModelFrom } from "../lib/routines";
import { botMainThreadKey, refreshBots, toast, useApp, type ThreadData } from "../store";
import type { Bot, ModelSelection } from "../lib/types";
import { useT } from "../i18n";
import { ModelPicker } from "./ModelPicker";
import { Spinner } from "./ui";
// Loads on first use: most chats never had a failover, so it stays out of the core shell.
const ModelFailoverNotice = lazy(() => import("./ModelFailoverNotice").then((module) => ({ default: module.ModelFailoverNotice })));

export function ChatBanners({ bot, threadId, data, isChild, offline }: { bot: Bot; threadId: string | null; data: ThreadData | undefined; isChild: boolean; offline: boolean }) {
  const t = useT();
  const machines = useApp((s) => s.machines);
  const mainKey = botMainThreadKey(bot);
  const shell = useApp((s) => (mainKey ? s.threads?.[mainKey] : undefined));
  const project = useApp((s) => (bot.projectId ? s.projects?.[botScopedKey(bot, bot.projectId)] : undefined));
  const currentModel = chatModelFrom(bot, shell, project);
  const [failoverBusy, setFailoverBusy] = useState(false);
  const [modelChoice, setModelChoice] = useState<{ environmentId: string; label: string; chosen: ModelSelection | null; error: string | null } | null>(null);
  const [modelError, setModelError] = useState<string | null>(null);
  const [peerNode, setPeerNode] = useState<KnownNode | null>(null);
  useEffect(() => {
    if (!offline) { setPeerNode(null); return; }
    let live = true;
    void findOnlinePeerNode().then((found) => { if (live) setPeerNode(found); });
    return () => { live = false; };
  }, [offline]);
  const activeEnvId = bot.activeEnvironmentId ?? bot.environmentId ?? "local";
  const activeMachine = machines?.find((m) => m.environmentId === activeEnvId || (activeEnvId === "local" && m.local));
  const failoverCandidate = !bot.adopted && activeMachine && activeMachine.status !== "online"
    ? machines?.find((m) => m.status === "online" && (m.route === "local" || m.route === "direct") && m.environmentId !== activeMachine.environmentId)
    : undefined;
  useEffect(() => { setModelChoice(null); setModelError(null); }, [bot.slug, activeEnvId, failoverCandidate?.environmentId]);
  const modelErrorText = (error: FailoverModelError) => {
    const machine = error.targetLabel ?? error.targetEnvironmentId ?? "";
    if (error.code === "NO_READY_MODEL_ON_TARGET") return t("chat.failover.noReadyModel", { machine });
    if (error.code === "TARGET_READ_FAILED") return t("chat.failover.targetReadFailed", { machine });
    if (error.code === "MODEL_UNAVAILABLE_ON_TARGET") {
      return error.requestedModel
        ? t("chat.failover.modelUnavailable", { model: error.requestedModel, machine })
        : t("chat.failover.modelUnavailableGeneric", { machine });
    }
    return t("chat.failover.modelRequired", { machine, bot: bot.name });
  };
  const runFailover = async (modelSelection?: ModelSelection) => {
    if (!failoverCandidate || failoverBusy) return;
    const targetEnvironmentId = modelChoice?.environmentId ?? failoverCandidate.environmentId;
    setFailoverBusy(true);
    try {
      const res = await api.failoverBot(bot.slug, { targetEnvironmentId, ...(modelSelection ? { modelSelection } : {}) });
      setModelChoice(null);
      setModelError(null);
      toast(t("chat.failover.activeOn", { bot: bot.name, target: res.target.label }));
      await refreshBots();
    } catch (e) {
      if (isFailoverModelError(e)) {
        const environmentId = e.targetEnvironmentId ?? targetEnvironmentId;
        const label = e.targetLabel ?? machines?.find((m) => m.environmentId === environmentId)?.label ?? failoverCandidate.label;
        if (e.code === "NO_READY_MODEL_ON_TARGET" || e.code === "TARGET_READ_FAILED") {
          setModelChoice(null);
          setModelError(modelErrorText(e));
        } else {
          setModelError(null);
          setModelChoice({
            environmentId,
            label,
            chosen: e.code === "MODEL_UNAVAILABLE_ON_TARGET" ? null : (modelSelection ?? null),
            error: e.code === "MODEL_UNAVAILABLE_ON_TARGET" ? modelErrorText(e) : null,
          });
        }
      } else {
        toast(e instanceof Error ? e.message : t("chat.failover.error"));
      }
    } finally {
      setFailoverBusy(false);
    }
  };
  return <>
    {!offline && <Suspense fallback={null}><ModelFailoverNotice bot={bot} threadId={threadId} /></Suspense>}
    {offline && peerNode && (
      <div className="notice mb-3 justify-between" data-tone="attention" role="status">
        <span>This Threebot host isn't answering, but <strong className="text-fg">{peerNode.label}</strong> is online.</span>
        <a href={switchToNodeUrl(peerNode.url)} className="rounded-full bg-pill px-3 py-1 text-[12.5px] font-medium text-pill-fg">Switch to {peerNode.label}</a>
      </div>
    )}
    {!offline && !isChild && failoverCandidate && activeMachine && (
      <div className="mb-3 rounded-xl border border-line bg-card px-3.5 py-2.5 text-[13px]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-muted"><strong className="text-fg">{activeMachine.label}</strong> is {activeMachine.status === "asleep" ? "asleep" : "offline"}. Continue talking to {bot.name} on <strong className="text-fg">{failoverCandidate.label}</strong>?</span>
          <button type="button" disabled={failoverBusy} onClick={() => void runFailover(currentModel ?? undefined)} className="min-h-11 rounded-full bg-pill px-3.5 text-[12.5px] font-medium text-pill-fg disabled:opacity-50">
            {failoverBusy ? "Starting…" : `Continue on ${failoverCandidate.label}`}
          </button>
        </div>
        {modelError && <p role="alert" className="mt-2 text-[12.5px] text-danger">{modelError}</p>}
        {modelChoice && (
          <div role="status" className="mt-2.5 flex min-w-0 flex-col gap-2 border-t border-line pt-2.5">
            <p className="text-[12.5px] text-muted">{t("chat.failover.chooseModelOnTarget", { machine: modelChoice.label, bot: bot.name })}</p>
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <ModelPicker
                environmentId={modelChoice.environmentId}
                value={modelChoice.chosen}
                onChange={(selection) => setModelChoice((previous) => previous ? { ...previous, chosen: selection, error: null } : previous)}
                title={t("modelPicker.title")}
                triggerClassName="min-h-11 min-w-0 max-w-full rounded-2xl bg-card px-3 py-1.5 hover:bg-[var(--bg-hover)]"
              />
              <div className="flex flex-wrap gap-2">
                <button type="button" disabled={failoverBusy || !modelChoice.chosen} onClick={() => void runFailover(modelChoice.chosen ?? undefined)} className="min-h-11 rounded-full bg-pill px-3.5 text-[12.5px] font-medium text-pill-fg disabled:opacity-50">
                  {failoverBusy ? t("bots.details.continuing") : t("common.continue")}
                </button>
                <button type="button" disabled={failoverBusy} onClick={() => { setModelChoice(null); setModelError(null); }} className="min-h-11 rounded-full bg-elevated px-3.5 text-[12.5px] font-medium disabled:opacity-50">
                  {t("common.cancel")}
                </button>
              </div>
            </div>
            {modelChoice.error && <p role="alert" className="text-[12.5px] text-danger">{modelChoice.error}</p>}
          </div>
        )}
      </div>
    )}
    {!data?.loaded && threadId && (data?.copyChecked && offline ? (
      // Nothing kept for this conversation, and no network to ask: say it instead of spinning.
      // Online, an empty spinner is honest: the snapshot is on its way.
      <div className="mx-auto flex w-full max-w-[320px] flex-col items-center py-16 text-center" role="status">
        <h2 className="text-[16px] font-medium">Not on this device yet</h2>
        <p className="mt-1 text-[13.5px] text-muted">It will load when the gateway is reachable.</p>
      </div>
    ) : (
      <div className="flex justify-center py-10 text-muted">
        <Spinner size={18} />
      </div>
    ))}
  </>;
}
