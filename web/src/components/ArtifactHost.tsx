import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { canDock, closeComputerDock, dockMaxWidth, dockWidth, useComputerDock } from "../lib/computerDock";
import { useApp } from "../store";
import { DockDivider } from "./ComputerDock";
import { ArtifactContext, type Artifact, type PageVersion } from "./ArtifactAction";
import { Modal } from "./ui";
import { optionalView } from "./optionalView";
import "./ArtifactHost.css";

const Sheet = optionalView(() => import("./ResourceSheet").then(module => module.default));
const widthKey = "bot.artifact.width";

export function ArtifactHost({ children, narrow, threadId }: { children: ReactNode; narrow: boolean; threadId: string | null }) {
  const revision = useRef(0);
  // Focus returns to whatever opened the preview, or to the composer when that control was in a closed viewer.
  const opener = useRef<HTMLElement | null>(null);
  const [selected, setSelected] = useState<{ key: number; artifact: Artifact; pending?: PageVersion; threadId: string | null } | null>(null);
  const details = useApp(s => s.detailsOpen);
  const computer = useComputerDock(s => s.slug);
  const actions = useMemo(() => ({
    open(artifact: Artifact) {
      useApp.setState({ detailsOpen: false });
      closeComputerDock();
      opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      setSelected({ key: ++revision.current, artifact, threadId });
    },
    update(page: PageVersion) {
      setSelected(current => current?.artifact.page?.id === page.id && current.artifact.page.html !== page.html
        ? { ...current, pending: page } : current);
    },
  }), [threadId]);
  const visible = selected && selected.threadId === threadId && !details && !computer;
  useEffect(() => { if (!visible) setSelected(null); }, [visible]);
  return <ArtifactContext value={actions}>
    {children}
    {visible && <Inspector key={selected.key} artifact={selected.artifact} narrow={narrow}
      onClose={() => {
        setSelected(null);
        const back = opener.current?.isConnected ? opener.current : document.querySelector<HTMLElement>(".chat-composer textarea");
        requestAnimationFrame(() => back?.focus({ preventScroll: true }));
      }}
      onUpdate={selected.pending ? () => setSelected({ key: selected.key, threadId, artifact: { ...selected.artifact, page: selected.pending } }) : undefined} />}
  </ArtifactContext>;
}

function Inspector({ artifact, narrow, onClose, onUpdate }: { artifact: Artifact; narrow: boolean; onClose: () => void; onUpdate?: () => void }) {
  const anchor = useRef<HTMLSpanElement>(null);
  const [available, setAvailable] = useState(0);
  const [width, setWidth] = useState(() => {
    try { return dockWidth(localStorage.getItem(widthKey)); } catch { return dockWidth(null); }
  });
  useLayoutEffect(() => {
    const main = anchor.current!.parentElement!;
    const measure = () => setAvailable(main.clientWidth || window.innerWidth);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(main);
    return () => observer.disconnect();
  }, []);
  if (!available) return <span hidden ref={anchor} />;
  const mobile = narrow || !canDock(available);
  const max = dockMaxWidth(available);
  const shown = Math.min(width, max);
  const status = (message: string) => mobile
    ? <Modal title={artifact.title} onClose={onClose} backdropClassName="artifact-backdrop" className="artifact-mobile">
        <p className="artifact-status" role="status">{message}</p>
      </Modal>
    : <div className="artifact-status" style={{ width: shown }} role="status">{message}<button onClick={onClose}>Close preview</button></div>;
  return <>
    <span hidden ref={anchor} />
    {!mobile && <DockDivider width={shown} max={max} label="Resize preview" onResize={(value, persist) => {
      const next = dockWidth(value);
      setWidth(next);
      if (persist) try { localStorage.setItem(widthKey, String(next)); } catch { /* Session only. */ }
    }} />}
    <Sheet {...artifact} onClose={onClose} dock={{ mobile, width: shown, onUpdate }}
      loading={status("Loading preview…")} failed={status("Preview unavailable. Reopen when connected.")} />
  </>;
}
