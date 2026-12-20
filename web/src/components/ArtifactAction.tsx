import { createContext, useContext } from "react";
import { PanelRightOpen } from "lucide-react";
import type { ResourceViewerProps } from "./WorkspaceResource";

export type PageVersion = { id: string; html: string; url: string };
export type Artifact = Pick<ResourceViewerProps, "resource" | "title" | "fileKind" | "scopeThreadId" | "loadSnapshot"> & { page?: PageVersion };
export const ArtifactContext = createContext<{
  open: (artifact: Artifact) => void;
  update: (page: PageVersion) => void;
} | null>(null);

export function ArtifactAction({ artifact, onOpen, className = "" }: { artifact: Artifact; onOpen?: () => void; className?: string }) {
  const dock = useContext(ArtifactContext);
  if (!dock) return null;
  return <button type="button" className={`artifact-action ${className}`} title="Open beside chat" aria-label="Open beside chat"
    onClick={() => { dock.open(artifact); onOpen?.(); }}><PanelRightOpen size={17} aria-hidden /></button>;
}
