// Full-text search across all lessons.
//
// Each lesson section becomes one searchable entry. A section matches when it
// contains every word of the query (case-insensitive, in any order).
import { getSubjects, loadJSON } from "./data.js";
import { escapeHtml } from "./utils.js";

let indexPromise = null;

// Plain text of one lesson block (markdown ** markers removed).
function blockText(b) {
  const parts = [];
  if (b.title) parts.push(b.title);
  if (b.text) parts.push(b.text);
  if (b.items) parts.push(...b.items);
  if (b.steps) parts.push(...b.steps);
  if (b.pins) parts.push(...b.pins);
  if (b.head) parts.push(...b.head);
  if (b.rows) parts.push(...b.rows.flat());
  return parts.join(" · ").replace(/\*\*/g, "");
}

// Builds (once) the list of all lesson sections with their text.
export function getIndex() {
  if (!indexPromise) {
    indexPromise = (async () => {
      const subjects = await getSubjects();
      const entries = [];
      for (const subject of subjects) {
        for (const week of subject.weeks) {
          const lesson = await loadJSON(week.lesson);
          lesson.sections.forEach((sec, i) => {
            entries.push({
              subject,
              week,
              lessonTitle: lesson.title,
              sectionIndex: i,
              heading: sec.heading,
              text: sec.blocks.map(blockText).join(" · "),
            });
          });
        }
      }
      return entries;
    })();
    indexPromise.catch(() => (indexPromise = null)); // failed (e.g. offline): retry next time
  }
  return indexPromise;
}

export function terms(query) {
  return query.toLowerCase().split(/\s+/).filter(Boolean);
}

export async function search(query) {
  const words = terms(query);
  if (!words.length) return [];
  const index = await getIndex();

  return index
    .map((e) => {
      const heading = e.heading.toLowerCase();
      const body = e.text.toLowerCase();
      if (!words.every((w) => heading.includes(w) || body.includes(w))) return null;
      // Rank: heading matches first, then by number of occurrences.
      const score = words.reduce(
        (n, w) => n + (heading.includes(w) ? 10 : 0) + body.split(w).length - 1,
        0
      );
      return { ...e, score };
    })
    .filter(Boolean)
    .sort((a, b) => b.score - a.score);
}

function escapeRegex(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function termRegex(words) {
  return new RegExp(`(${words.map(escapeRegex).join("|")})`, "gi");
}

// Escaped HTML with every query word wrapped in <mark>.
export function highlight(text, words) {
  if (!words.length) return escapeHtml(text);
  return escapeHtml(text).replace(termRegex(words.map(escapeHtml)), "<mark>$1</mark>");
}

// A short excerpt of the text around the first match.
export function snippet(text, words, radius = 90) {
  const lower = text.toLowerCase();
  const first = Math.min(...words.map((w) => lower.indexOf(w)).filter((i) => i >= 0));
  if (!isFinite(first)) return highlight(text.slice(0, radius * 2), words) + "…";
  const start = Math.max(0, first - radius);
  const end = Math.min(text.length, first + radius);
  return (start > 0 ? "…" : "") + highlight(text.slice(start, end), words) + (end < text.length ? "…" : "");
}

// Wraps matches inside an already-rendered element with <mark class="hit">.
export function highlightIn(element, words) {
  if (!words.length) return;
  const re = termRegex(words);
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);

  for (const node of nodes) {
    if (!re.test(node.nodeValue)) continue;
    re.lastIndex = 0;
    const frag = document.createDocumentFragment();
    node.nodeValue.split(re).forEach((part, i) => {
      if (!part) return;
      if (i % 2 === 1) {
        const mark = document.createElement("mark");
        mark.className = "hit";
        mark.textContent = part;
        frag.appendChild(mark);
      } else {
        frag.appendChild(document.createTextNode(part));
      }
    });
    node.parentNode.replaceChild(frag, node);
  }
}
