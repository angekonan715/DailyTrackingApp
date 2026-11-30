export interface TextSpan {
  start: number;
  end: number;
}

export const HIGHLIGHT_COLORS = ["yellow", "green", "blue", "pink", "orange"] as const;
export type HighlightColor = (typeof HIGHLIGHT_COLORS)[number];

export type NoteTool = "bold" | "italic" | "underline" | "heading" | "bullets" | "numbers" | "mark";

interface Marks {
  bold: boolean;
  italic: boolean;
  underline: boolean;
  highlight: string;
}

interface Piece extends Marks {
  text: string;
}

interface Block {
  kind: "p" | "h2";
  list: "ul" | "ol" | null;
  pieces: Piece[];
}

const plain: Marks = { bold: false, italic: false, underline: false, highlight: "" };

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
  try {
    selection.addRange(range);
  } catch {
    return false;
  }
  return true;
}

/**
 * Format the saved words directly. The live highlight can already be gone,
 * which is what happens on a phone when the toolbar is tapped.
 */
export function applyNoteTool(root: HTMLElement, tool: NoteTool, saved: TextSpan | null, color = ""): void {
  const live = selectionSpan(root);
  const span = live && live.start !== live.end ? live : saved && saved.start !== saved.end ? saved : (live ?? saved);
  const blocks = readBlocks(root);
  if (!span || span.start === span.end) return;
  if (tool === "mark") paint(blocks, span, color);
  else if (tool === "bold" || tool === "italic" || tool === "underline") toggleInline(blocks, span, tool);
  else applyBlock(blocks, span, tool);
  root.innerHTML = renderBlocks(blocks);
  selectSpan(root, span);
}

function mapSpan(blocks: Block[], span: TextSpan, edit: (piece: Piece) => Marks) {
  let cursor = 0;
  for (const block of blocks) {
    const nextPieces: Piece[] = [];
    for (const piece of block.pieces) {
      const next = cursor + piece.text.length;
      const cutStart = Math.max(span.start, cursor);
      const cutEnd = Math.min(span.end, next);
      const push = (text: string, marks: Marks) => {
        if (!text) return;
        const made: Piece = {
          text,
          bold: marks.bold,
          italic: marks.italic,
          underline: marks.underline,
          highlight: marks.highlight,
        };
        const prev = nextPieces[nextPieces.length - 1];
        if (prev && sameMarks(prev, made)) prev.text += text;
        else nextPieces.push(made);
      };
      if (cutStart < cutEnd) {
        const localStart = cutStart - cursor;
        const localEnd = cutEnd - cursor;
        push(piece.text.slice(0, localStart), piece);
        push(piece.text.slice(localStart, localEnd), edit(piece));
        push(piece.text.slice(localEnd), piece);
      } else push(piece.text, piece);
      cursor = next;
    }
    block.pieces = nextPieces.length > 0 ? nextPieces : [{ text: "", ...plain }];
  }
}

function toggleInline(blocks: Block[], span: TextSpan, tool: "bold" | "italic" | "underline") {
  const hits = slices(blocks, span);
  if (hits.length === 0) return;
  const turnOff = hits.every((hit) => hit.piece[tool]);
  mapSpan(blocks, span, (piece) => ({ ...marksOf(piece), [tool]: !turnOff }));
}

function paint(blocks: Block[], span: TextSpan, color: string) {
  const hits = slices(blocks, span);
  if (hits.length === 0) return;
  const turnOff = color !== "" && hits.every((hit) => hit.piece.highlight === color);
  mapSpan(blocks, span, (piece) => ({ ...marksOf(piece), highlight: turnOff ? "" : color }));
}

function applyBlock(blocks: Block[], span: TextSpan, tool: "heading" | "bullets" | "numbers") {
  const indexes = indexesInRange(blocks, span);
  if (indexes.length === 0) return;
  if (tool === "heading") {
    const clear = indexes.every((index) => blocks[index].kind === "h2" && !blocks[index].list);
    for (const index of indexes) {
      blocks[index].kind = clear ? "p" : "h2";
      blocks[index].list = null;
    }
    return;
  }
  const list = tool === "numbers" ? "ol" : "ul";
  const clear = indexes.every((index) => blocks[index].list === list);
  for (const index of indexes) {
    blocks[index].list = clear ? null : list;
    if (!clear) blocks[index].kind = "p";
  }
}

function slices(blocks: Block[], span: TextSpan): { piece: Piece }[] {
  const hits: { piece: Piece }[] = [];
  let cursor = 0;
  for (const block of blocks) {
    for (const piece of block.pieces) {
      const next = cursor + piece.text.length;
      if (span.start < next && span.end > cursor && piece.text) hits.push({ piece });
      cursor = next;
    }
  }
  return hits;
}

function indexesInRange(blocks: Block[], span: TextSpan): number[] {
  const indexes: number[] = [];
  let cursor = 0;
  for (let index = 0; index < blocks.length; index += 1) {
    const next = cursor + textLength(blocks[index]);
    if (span.start < next && span.end > cursor) indexes.push(index);
    cursor = next;
  }
  return indexes.length > 0 ? indexes : [Math.max(0, blocks.length - 1)];
}

function textLength(block: Block): number {
  return block.pieces.reduce((sum, piece) => sum + piece.text.length, 0);
}

function marksOf(piece: Piece): Marks {
  return { bold: piece.bold, italic: piece.italic, underline: piece.underline, highlight: piece.highlight };
}

function sameMarks(left: Marks, right: Marks): boolean {
  return (
    left.bold === right.bold &&
    left.italic === right.italic &&
    left.underline === right.underline &&
    left.highlight === right.highlight
  );
}

function readBlocks(root: HTMLElement): Block[] {
  const blocks: Block[] = [];
  const children = [...root.childNodes];
  if (children.length === 0) return [{ kind: "p", list: null, pieces: [{ text: "", ...plain }] }];

  const pushLoose = (node: Node) => {
    let block = blocks[blocks.length - 1];
    if (!block || block.list || block.kind !== "p") {
      block = { kind: "p", list: null, pieces: [] };
      blocks.push(block);
    }
    pushInline(block, node, plain);
  };

  for (const child of children) {
    if (child instanceof HTMLElement && (child.tagName === "UL" || child.tagName === "OL")) {
      const list = child.tagName === "OL" ? "ol" : "ul";
      for (const item of child.children) {
        if (item instanceof HTMLElement && item.tagName === "LI") addBlock("p", list, item, blocks);
      }
      continue;
    }
    if (child instanceof HTMLElement && child.tagName === "H2") {
      addBlock("h2", null, child, blocks);
      continue;
    }
    if (child instanceof HTMLElement && (child.tagName === "P" || child.tagName === "DIV")) {
      addBlock("p", null, child, blocks);
      continue;
    }
    pushLoose(child);
  }
  if (blocks.length === 0) return [{ kind: "p", list: null, pieces: [{ text: "", ...plain }] }];
  for (const block of blocks) {
    if (block.pieces.length === 0) block.pieces.push({ text: "", ...plain });
  }
  return blocks;
}

function addBlock(kind: "p" | "h2", list: "ul" | "ol" | null, el: HTMLElement, blocks: Block[]) {
  const block: Block = { kind, list, pieces: [] };
  for (const child of el.childNodes) pushInline(block, child, plain);
  blocks.push(block);
}

function pushInline(block: Block, node: Node, marks: Marks) {
  if (node.nodeType === Node.TEXT_NODE) {
    const text = node.textContent ?? "";
    if (text) block.pieces.push({ text, ...marks });
    return;
  }
  if (!(node instanceof HTMLElement) || node.tagName === "BR") return;
  const next = { ...marks };
  if (node.tagName === "STRONG" || node.tagName === "B") next.bold = true;
  if (node.tagName === "EM" || node.tagName === "I") next.italic = true;
  if (node.tagName === "U") next.underline = true;
  if (node.tagName === "MARK") {
    const color = node.getAttribute("data-color") ?? "";
    if ((HIGHLIGHT_COLORS as readonly string[]).includes(color)) next.highlight = color;
  }
  for (const child of node.childNodes) pushInline(block, child, next);
}

function renderBlocks(blocks: Block[]): string {
  let html = "";
  let index = 0;
  while (index < blocks.length) {
    const block = blocks[index];
    if (block.list) {
      const list = block.list;
      const items: string[] = [];
      while (index < blocks.length && blocks[index].list === list) {
        items.push(`<li>${renderPieces(blocks[index].pieces)}</li>`);
        index += 1;
      }
      html += `<${list}>${items.join("")}</${list}>`;
      continue;
    }
    const tag = block.kind === "h2" ? "h2" : "p";
    html += `<${tag}>${renderPieces(block.pieces)}</${tag}>`;
    index += 1;
  }
  return html;
}

function renderPieces(pieces: Piece[]): string {
  const html = pieces.map(renderPiece).join("");
  return html || "<br>";
}

function renderPiece(piece: Piece): string {
  let html = escapeHtml(piece.text);
  if (piece.underline) html = `<u>${html}</u>`;
  if (piece.italic) html = `<em>${html}</em>`;
  if (piece.bold) html = `<strong>${html}</strong>`;
  if ((HIGHLIGHT_COLORS as readonly string[]).includes(piece.highlight)) {
    html = `<mark data-color="${piece.highlight}">${html}</mark>`;
  }
  return html;
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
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
  range.setEnd(end, clamp(endNode ? endOffset : end.data.length, end.data.length));
  return range;
}

function clamp(value: number, max: number): number {
  if (value < 0) return 0;
  if (value > max) return max;
  return value;
}
