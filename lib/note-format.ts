export interface TextSpan {
  start: number;
  end: number;
}

export type NoteTool = "bold" | "italic" | "heading" | "bullets" | "numbers";

export function selectionSpan(root: HTMLElement): TextSpan | null {
  const selection = document.getSelection();
  if (!selection || selection.rangeCount === 0 || !selection.anchorNode || !root.contains(selection.anchorNode)) {
    return null;
  }
  const range = selection.getRangeAt(0);
  const start = offsetAt(root, range.startContainer, range.startOffset);
  const end = offsetAt(root, range.endContainer, range.endOffset);
  if (start == null || end == null) return null;
  return start <= end ? { start, end } : { start: end, end: start };
}

export function selectSpan(root: HTMLElement, span: TextSpan): boolean {
  const range = spanToRange(root, span);
  const selection = document.getSelection();
  if (!range || !selection) return false;
  selection.removeAllRanges();
  selection.addRange(range);
  return true;
}

/** Apply a note tool to a saved span. A collapsed live selection does not replace a real highlight. */
export function applyNoteTool(root: HTMLElement, tool: NoteTool, highlight: TextSpan | null): void {
  const live = selectionSpan(root);
  const span = live && live.start !== live.end ? live : highlight && highlight.start !== highlight.end ? highlight : (live ?? highlight);
  root.focus({ preventScroll: true });
  if (span) selectSpan(root, span);

  const selection = document.getSelection();
  const range = selection && selection.rangeCount > 0 ? selection.getRangeAt(0) : null;
  if (!range) return;
  const collapsed = range.collapsed;
  const before = root.innerHTML;
  const styled = runCommand(root, tool);
  if (!styled || (!collapsed && root.innerHTML === before)) {
    if (span) selectSpan(root, span);
    const again = document.getSelection();
    const restored = again && again.rangeCount > 0 ? again.getRangeAt(0) : null;
    if (restored) domTool(root, tool, restored);
  }
  normalizeMarks(root);
}

function runCommand(root: HTMLElement, tool: NoteTool): boolean {
  try {
    document.execCommand("styleWithCSS", false, "false");
    document.execCommand("defaultParagraphSeparator", false, "p");
  } catch {
    // Older browsers omit these setup commands.
  }
  try {
    if (tool === "bold") return document.execCommand("bold");
    if (tool === "italic") return document.execCommand("italic");
    if (tool === "bullets") return document.execCommand("insertUnorderedList");
    if (tool === "numbers") return document.execCommand("insertOrderedList");
    const selection = document.getSelection();
    const range = selection && selection.rangeCount > 0 ? selection.getRangeAt(0) : null;
    const inHeading = Boolean(range && closestTag(range.startContainer, "H2", root));
    const block = inHeading ? "p" : "h2";
    return document.execCommand("formatBlock", false, block) || document.execCommand("formatBlock", false, `<${block}>`);
  } catch {
    return false;
  }
}

function domTool(root: HTMLElement, tool: NoteTool, range: Range) {
  if (tool === "bold" || tool === "italic") {
    toggleInline(root, range, tool === "bold" ? "strong" : "em");
    return;
  }
  if (tool === "heading") {
    const block = ensureBlock(root, range);
    replaceTag(block, block.tagName === "H2" ? "p" : "h2");
    return;
  }
  toggleList(root, range, tool === "numbers");
}

function toggleInline(root: HTMLElement, range: Range, tag: "strong" | "em") {
  const upper = tag.toUpperCase();
  const alias = tag === "strong" ? "B" : "I";
  const host = closestTag(range.startContainer, upper, root) ?? closestTag(range.startContainer, alias, root);
  const selection = document.getSelection();
  if (host && (range.collapsed || host.contains(range.endContainer))) {
    unwrap(host);
    return;
  }
  if (range.collapsed) {
    const mark = document.createElement(tag);
    mark.appendChild(document.createTextNode("\u200b"));
    range.insertNode(mark);
    const caret = document.createRange();
    const text = mark.firstChild;
    if (text) caret.setStart(text, 1);
    else caret.selectNodeContents(mark);
    caret.collapse(true);
    selection?.removeAllRanges();
    selection?.addRange(caret);
    return;
  }
  const mark = document.createElement(tag);
  try {
    mark.appendChild(range.extractContents());
    range.insertNode(mark);
  } catch {
    return;
  }
  const next = document.createRange();
  next.selectNodeContents(mark);
  selection?.removeAllRanges();
  selection?.addRange(next);
}

function toggleList(root: HTMLElement, range: Range, ordered: boolean) {
  const wanted = ordered ? "OL" : "UL";
  const current = closestTag(range.startContainer, "OL", root) ?? closestTag(range.startContainer, "UL", root);
  if (current?.tagName === wanted) {
    const parent = current.parentNode;
    if (!parent) return;
    for (const item of [...current.children]) {
      const paragraph = document.createElement("p");
      paragraph.innerHTML = item.innerHTML || "<br>";
      parent.insertBefore(paragraph, current);
    }
    current.remove();
    return;
  }
  if (current) {
    replaceTag(current, ordered ? "ol" : "ul");
    return;
  }
  const block = ensureBlock(root, range);
  const list = document.createElement(ordered ? "ol" : "ul");
  const item = document.createElement("li");
  item.innerHTML = block.innerHTML || "<br>";
  list.appendChild(item);
  block.replaceWith(list);
}

function normalizeMarks(root: HTMLElement) {
  for (const node of [...root.querySelectorAll("b")]) rename(node, "strong");
  for (const node of [...root.querySelectorAll("i")]) rename(node, "em");
  for (const node of [...root.querySelectorAll("span")]) {
    const weight = node.style.fontWeight;
    const slant = node.style.fontStyle;
    if (weight === "bold" || Number(weight) >= 600) rename(node, "strong");
    else if (slant === "italic") rename(node, "em");
  }
}

function rename(node: HTMLElement, tag: string) {
  const next = document.createElement(tag);
  next.innerHTML = node.innerHTML;
  node.replaceWith(next);
}

function closestTag(node: Node, tag: string, root: HTMLElement): HTMLElement | null {
  let current: Node | null = node;
  while (current && current !== root) {
    if (current instanceof HTMLElement && current.tagName === tag) return current;
    current = current.parentNode;
  }
  return null;
}

function unwrap(host: HTMLElement) {
  const parent = host.parentNode;
  if (!parent) return;
  while (host.firstChild) parent.insertBefore(host.firstChild, host);
  host.remove();
  parent.normalize();
}

function replaceTag(block: HTMLElement, tag: string) {
  const next = document.createElement(tag);
  next.innerHTML = block.innerHTML || "<br>";
  block.replaceWith(next);
}

function ensureBlock(root: HTMLElement, range: Range): HTMLElement {
  let current: Node | null = range.startContainer;
  while (current && current !== root) {
    if (current instanceof HTMLElement && /^(P|H2|LI|DIV)$/.test(current.tagName)) return current;
    current = current.parentNode;
  }
  const paragraph = document.createElement("p");
  while (root.firstChild) paragraph.appendChild(root.firstChild);
  if (!paragraph.innerHTML.trim()) paragraph.innerHTML = "<br>";
  root.appendChild(paragraph);
  return paragraph;
}

function offsetAt(root: HTMLElement, node: Node, offset: number): number | null {
  const range = document.createRange();
  range.selectNodeContents(root);
  try {
    range.setEnd(node, offset);
  } catch {
    return null;
  }
  return range.toString().length;
}

function spanToRange(root: HTMLElement, span: TextSpan): Range | null {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let seen = 0;
  let startNode: Text | null = null;
  let startOffset = 0;
  let endNode: Text | null = null;
  let endOffset = 0;
  while (walker.nextNode()) {
    const text = walker.currentNode as Text;
    const next = seen + text.data.length;
    if (!startNode && span.start <= next) {
      startNode = text;
      startOffset = span.start - seen;
    }
    if (startNode && span.end <= next) {
      endNode = text;
      endOffset = span.end - seen;
      break;
    }
    seen = next;
  }
  if (!startNode) return null;
  const range = document.createRange();
  const end = endNode ?? startNode;
  range.setStart(startNode, clamp(startOffset, startNode.data.length));
  range.setEnd(end, clamp(endNode ? endOffset : startNode.data.length, end.data.length));
  return range;
}

function clamp(value: number, max: number): number {
  if (value < 0) return 0;
  if (value > max) return max;
  return value;
}
