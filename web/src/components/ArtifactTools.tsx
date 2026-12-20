import { useEffect, useState } from "react";
import { Copy, ExternalLink, RefreshCw } from "lucide-react";
import { copyImage } from "../lib/copyImage";

// Never navigate to raw Bot HTML. Serialize the already sandboxed preview into a standalone tab.
function openPreview(url: string, content: string | null, srcDoc?: string) {
  if (content === null) { window.open(url, "_blank", "noopener,noreferrer"); return; }
  const frame = document.createElement("iframe");
  frame.setAttribute("sandbox", "allow-scripts");
  frame.style.cssText = "position:fixed;inset:0;width:100%;height:100%;border:none";
  if (srcDoc) frame.srcdoc = srcDoc;
  const blob = srcDoc ? new Blob(["<!doctype html>", frame.outerHTML], { type: "text/html;charset=utf-8" })
    : new Blob([content], { type: "text/plain;charset=utf-8" });
  const href = URL.createObjectURL(blob);
  window.open(href, "_blank", "noopener,noreferrer");
  window.setTimeout(() => URL.revokeObjectURL(href), 60000);
}

export function ArtifactTools({ url, content, srcDoc, image, title, refresh }: {
  url?: string; content: string | null; srcDoc?: string; image: boolean; title: string; refresh?: () => void;
}) {
  const [notice, setNotice] = useState("");
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(""), 2500);
    return () => window.clearTimeout(timer);
  }, [notice]);
  const label = image ? "Copy image" : content !== null ? "Copy source" : "Copy filename";
  async function copy() {
    if (!url) return;
    try {
      if (image) await copyImage(url);
      else await navigator.clipboard.writeText(content ?? title);
      setNotice("Copied");
    } catch { setNotice("Copy failed"); }
  }
  return <div className="artifact-tools">
    {notice && <span role="status" className="absolute top-14 right-3 z-10 rounded-xl bg-elevated px-3 py-2 text-sm text-fg shadow">{notice}</span>}
    {refresh && <button title="Refresh file" aria-label="Refresh file" onClick={refresh}><RefreshCw size={16} /></button>}
    <button title={label} aria-label={label} disabled={!url} onClick={copy}><Copy size={16} /></button>
    <button title="Open in new tab" aria-label="Open in new tab" disabled={!url} onClick={() => url && openPreview(url, content, srcDoc)}><ExternalLink size={16} /></button>
  </div>;
}
