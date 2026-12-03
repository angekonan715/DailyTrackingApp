"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { explainNotesError } from "@/lib/notes";
import { moveNoteToTrash } from "@/lib/note-trash";
import { HIGHLIGHT_COLORS, applyNoteTool, selectionSpan, type HighlightColor, type NoteTool, type TextSpan } from "@/lib/note-format";

interface FolderChoice {
  id: string;
  label: string;
}

export default function NoteEditor({
  noteId,
  context,
  folderId,
  folders,
  onBack,
  onDeleted,
}: {
  noteId: string;
  context?: string;
  folderId?: string | null;
  folders?: FolderChoice[];
  onBack: () => void;
  onDeleted: () => void;
}) {
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [status, setStatus] = useState("Loading…");
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [removing, setRemoving] = useState(false);
  const paper = useRef<HTMLDivElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const highlight = useRef<TextSpan | null>(null);
  const holdingMenu = useRef(false);
  const hideTimer = useRef(0);
  const ready = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef({ title: "", body: "" });
  const [menu, setMenu] = useState<{ top: number; left: number; width: number } | null>(null);
  const [home, setHome] = useState(folderId ?? "");
  const [titling, setTitling] = useState(false);
  const [moreFormat, setMoreFormat] = useState(false);

  useEffect(() => {
    let cancelled = false;
    ready.current = false;
    async function run() {
      const { data, error: loadError } = await createClient()
        .from("notes")
        .select("title, body")
        .eq("id", noteId)
        .maybeSingle();
      if (cancelled) return;
      if (loadError || !data) {
        setError(explainNotesError(loadError?.message ?? "That note is gone."));
        setStatus("");
        return;
      }
      const nextTitle = typeof data.title === "string" ? data.title : "";
      const nextBody = typeof data.body === "string" ? data.body : "";
      latest.current = { title: nextTitle, body: nextBody };
      setTitle(nextTitle);
      setBody(nextBody);
      if (paper.current) paper.current.innerHTML = editorHtml(nextBody);
      ready.current = true;
      setStatus("Saved");
    }
    void run();
    return () => {
      cancelled = true;
      if (timer.current) clearTimeout(timer.current);
      if (!ready.current) return;
      const snapshot = latest.current;
      void createClient()
        .from("notes")
        .update({
          title: snapshot.title.slice(0, 200),
          body: snapshot.body.slice(0, 40000),
          updated_at: new Date().toISOString(),
        })
        .eq("id", noteId);
    };
  }, [noteId]);

  useLayoutEffect(() => {
    const page = paper.current;
    const saved = latest.current.body;
    if (!page || !visibleText(saved)) return;
    if (!page.textContent?.trim()) page.innerHTML = saved;
  });

  function placeMenu() {
    const selection = document.getSelection();
    if (!selection || selection.rangeCount === 0) return;
    const rect = selection.getRangeAt(0).getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) return;
    const width = Math.min(304, window.innerWidth - 16);
    let left = rect.left + rect.width / 2 - width / 2;
    left = Math.max(8, Math.min(left, window.innerWidth - width - 8));
    const height = 108;
    let top = rect.top - height - 10;
    if (top < 8) top = Math.min(window.innerHeight - height - 8, rect.bottom + 10);
    setMenu({ top, left, width });
  }

  useEffect(() => {
    function remember() {
      const page = paper.current;
      if (!page) return;
      const span = selectionSpan(page);
      if (span && span.start !== span.end) {
        window.clearTimeout(hideTimer.current);
        highlight.current = span;
        placeMenu();
        return;
      }
      if (holdingMenu.current) return;
      window.clearTimeout(hideTimer.current);
      hideTimer.current = window.setTimeout(() => {
        if (!holdingMenu.current) setMenu(null);
      }, 400);
    }
    document.addEventListener("selectionchange", remember);
    window.addEventListener("resize", remember);
    return () => {
      document.removeEventListener("selectionchange", remember);
      window.removeEventListener("resize", remember);
      window.clearTimeout(hideTimer.current);
    };
  }, []);

  function capture() {
    const html = sanitizeNoteHtml(paper.current?.innerHTML ?? "");
    setBody(html);
    if (ready.current) schedule(latest.current.title, html);
  }

  function pressTool(tool: NoteTool, color = "") {
    const page = paper.current;
    if (!page) return;
    const span = highlight.current;
    if (!span || span.start === span.end) return;
    holdingMenu.current = true;
    applyNoteTool(page, tool, span, color);
    highlight.current = span;
    capture();
    placeMenu();
    holdingMenu.current = false;
  }

  function schedule(nextTitle: string, nextBody: string) {
    latest.current = { title: nextTitle, body: nextBody };
    setStatus("Saving…");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      void persist(nextTitle, nextBody);
    }, 500);
  }

  async function persist(nextTitle: string, nextBody: string) {
    const { error: saveError } = await createClient()
      .from("notes")
      .update({
        title: nextTitle.slice(0, 200),
        body: nextBody.slice(0, 40000),
        updated_at: new Date().toISOString(),
      })
      .eq("id", noteId);
    if (saveError) {
      setError(explainNotesError(saveError.message));
      setStatus("Not saved");
      return;
    }
    setError(null);
    setStatus("Saved");
  }

  async function move(nextFolder: string) {
    const folder = nextFolder || null;
    setHome(nextFolder);
    setStatus("Saving…");
    const { error: moveError } = await createClient()
      .from("notes")
      .update({ folder_id: folder, updated_at: new Date().toISOString() })
      .eq("id", noteId);
    if (moveError) {
      setError(explainNotesError(moveError.message));
      setStatus("Not saved");
      return;
    }
    setStatus("Saved");
  }

  async function remove() {
    setRemoving(true);
    ready.current = false;
    if (timer.current) clearTimeout(timer.current);
    const deleteError = await moveNoteToTrash(noteId);
    if (deleteError) {
      ready.current = true;
      setRemoving(false);
      setError(explainNotesError(deleteError));
      return;
    }
    onDeleted();
  }

  return (
    <div>
      <div className="mb-4 flex items-center justify-between gap-3">
        <button type="button" onClick={onBack} className="min-h-12 px-1 text-base font-medium text-accent">
          Back
        </button>
        <p className="text-sm text-muted">{status}</p>
      </div>
      <section className="rounded-3xl bg-[#fffdf8] px-7 pb-16 pt-8 text-slate-900 shadow-[0_8px_28px_rgba(60,40,20,0.08)] dark:bg-[#221e1a] dark:text-[#f4ecdf]">
        {context ? <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{context}</p> : null}
        <label className="sr-only" htmlFor="note-title">
          Title
        </label>
        {titling || title.length === 0 ? (
          <input
            id="note-title"
            value={title}
            onChange={(event) => {
              const next = event.target.value;
              setTitle(next);
              if (ready.current) schedule(next, latest.current.body);
            }}
            onBlur={() => setTitling(false)}
            autoFocus={titling}
            maxLength={200}
            placeholder="Title"
            className="reading mt-1 w-full bg-transparent text-3xl font-normal outline-none placeholder:text-slate-400"
          />
        ) : (
          <button type="button" onClick={() => setTitling(true)} className="reading mt-1 w-full text-left text-3xl font-normal">
            {title}
          </button>
        )}
        <div className="relative mt-4">
          {visibleText(body).length === 0 ? (
            <span className="pointer-events-none absolute text-lg text-slate-400">Write here</span>
          ) : null}
          <div
            ref={paper}
            role="textbox"
            aria-multiline="true"
            aria-label="Note"
            contentEditable
            suppressContentEditableWarning
            onPointerUp={() => {
              const page = paper.current;
              const span = page ? selectionSpan(page) : null;
              if (span && span.start !== span.end) highlight.current = span;
            }}
            onInput={() => {
              highlight.current = null;
              capture();
            }}
            className="note-paper min-h-[58vh] w-full text-lg leading-8 outline-none"
          />
        </div>
      </section>
      {menu ? (
        <div
          ref={menuRef}
          role="toolbar"
          aria-label="Selection"
          className="fixed z-50 select-none rounded-2xl border border-[#e4d3bf] bg-[#fffdf8] px-2 py-2 text-[#241c16] shadow-[0_10px_30px_rgba(60,40,20,0.18)]"
          style={{ top: menu.top, left: menu.left, width: menu.width }}
          onPointerDown={(event) => {
            event.preventDefault();
            holdingMenu.current = true;
            window.clearTimeout(hideTimer.current);
          }}
          onPointerUp={() => {
            holdingMenu.current = false;
          }}
        >
          <div className="flex items-center justify-between gap-1">
            {HIGHLIGHT_COLORS.map((color) => (
              <ColorButton key={color} color={color} onPick={() => pressTool("mark", color)} />
            ))}
            <button
              type="button"
              aria-label="Remove highlight"
              className="flex h-9 w-9 items-center justify-center rounded-full border border-[#d8c8b4] text-sm"
              onPointerDown={(event) => {
                event.preventDefault();
                pressTool("mark", "");
              }}
            >
              ×
            </button>
          </div>
          <div className="mt-1 flex items-center gap-1 border-t border-[#eadfce] pt-1">
            <StyleButton label="Bold" className="font-bold" onPick={() => pressTool("bold")}>
              B
            </StyleButton>
            <StyleButton label="Italic" className="italic" onPick={() => pressTool("italic")}>
              I
            </StyleButton>
            <StyleButton label="Underline" className="underline" onPick={() => pressTool("underline")}>
              U
            </StyleButton>
            <StyleButton label={moreFormat ? "Fewer styles" : "More styles"} onPick={() => setMoreFormat((open) => !open)}>
              {moreFormat ? "–" : "+"}
            </StyleButton>
          </div>
          {moreFormat ? (
            <div className="mt-1 flex items-center gap-1">
              <StyleButton label="Heading" onPick={() => pressTool("heading")}>
                H
              </StyleButton>
              <StyleButton label="Bullet list" onPick={() => pressTool("bullets")}>
                <BulletIcon />
              </StyleButton>
              <StyleButton label="Numbered list" onPick={() => pressTool("numbers")}>
                <NumberIcon />
              </StyleButton>
            </div>
          ) : null}
        </div>
      ) : null}
      {folders ? (
        <label className="mt-4 block text-sm font-medium">
          Folder
          <select
            value={home}
            onChange={(event) => void move(event.target.value)}
            className="mt-1 min-h-12 w-full rounded-xl bg-card px-4 text-base outline-none focus:ring-2 focus:ring-accent"
          >
            <option value="">Notes</option>
            {folders.map((folder) => (
              <option key={folder.id} value={folder.id}>
                {folder.label}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      {error ? <p className="mt-3 text-sm text-red-600 dark:text-red-400">{error}</p> : null}
      <div className="mt-4">
        {confirming ? (
          <div className="flex gap-3">
            <button type="button" disabled={removing} onClick={() => void remove()} className="min-h-12 font-medium text-red-600 dark:text-red-400">
              {removing ? "Moving…" : "Move to trash"}
            </button>
            <button type="button" onClick={() => setConfirming(false)} className="min-h-12 text-muted">
              Cancel
            </button>
          </div>
        ) : (
          <button type="button" onClick={() => setConfirming(true)} className="min-h-12 text-sm text-muted">
            Delete
          </button>
        )}
      </div>
    </div>
  );
}

const swatch: Record<HighlightColor, string> = {
  yellow: "#ffe56b",
  green: "#b7ebc6",
  blue: "#b9dcff",
  pink: "#ffc6d9",
  orange: "#ffd7a8",
};

function ColorButton({ color, onPick }: { color: HighlightColor; onPick: () => void }) {
  return (
    <button
      type="button"
      aria-label={`${color} highlight`}
      onPointerDown={(event) => {
        event.preventDefault();
        onPick();
      }}
      className="h-9 w-9 rounded-full border border-black/10"
      style={{ background: swatch[color] }}
    />
  );
}

function StyleButton({
  label,
  className = "",
  onPick,
  children,
}: {
  label: string;
  className?: string;
  onPick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      onPointerDown={(event) => {
        event.preventDefault();
        onPick();
      }}
      className={`flex h-10 flex-1 items-center justify-center rounded-lg text-base ${className}`}
    >
      {children}
    </button>
  );
}

function BulletIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M10 7h9M10 12h9M10 17h9" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <circle cx="6" cy="7" r="1.2" fill="currentColor" />
      <circle cx="6" cy="12" r="1.2" fill="currentColor" />
      <circle cx="6" cy="17" r="1.2" fill="currentColor" />
    </svg>
  );
}

function NumberIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M11 7h8M11 12h8M11 17h8M6 6.5v3M5 17.5c.4.8 1.2 1.2 2 .8.6-.3.8-.8.5-1.3-.4-.6-1.4-.6-1.8 0" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function plainToHtml(text: string): string {
  return text
    .split(/\n{2,}/)
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => `<p>${escapeHtml(part).replace(/\n/g, "<br>")}</p>`)
    .join("");
}

const ALLOWED = new Set(["P", "BR", "STRONG", "EM", "U", "H2", "UL", "OL", "LI", "MARK"]);

function sanitizeNoteHtml(html: string): string {
  if (!html.trim() || typeof DOMParser === "undefined") return "";
  const doc = new DOMParser().parseFromString(html, "text/html");
  return [...doc.body.childNodes].map(cleanNode).join("").slice(0, 40000);
}

function cleanNode(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) return escapeHtml(node.textContent ?? "");
  if (node.nodeType !== Node.ELEMENT_NODE) return "";
  const el = node as HTMLElement;
  let tag = el.tagName;
  if (tag === "DIV") tag = "P";
  if (tag === "B") tag = "STRONG";
  if (tag === "I") tag = "EM";
  if (tag === "H1" || tag === "H3" || tag === "H4") tag = "H2";
  if (tag === "BR") return "<br>";
  const inner = [...el.childNodes].map(cleanNode).join("");
  if (tag === "MARK") {
    const color = el.getAttribute("data-color") ?? "";
    if (!(HIGHLIGHT_COLORS as readonly string[]).includes(color)) return inner;
    return `<mark data-color="${color}">${inner}</mark>`;
  }
  if (!ALLOWED.has(tag)) return inner;
  if ((tag === "P" || tag === "H2" || tag === "LI") && inner.replace(/<br>/g, "").trim() === "") return "";
  return `<${tag.toLowerCase()}>${inner}</${tag.toLowerCase()}>`;
}

function editorHtml(stored: string): string {
  if (!stored.trim()) return "";
  if (/<\/?[a-z][\s\S]*>/i.test(stored)) return sanitizeNoteHtml(stored);
  return plainToHtml(stored);
}

function visibleText(html: string): string {
  return html.replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").trim();
}
