// Renders lesson JSON (sections -> blocks) into HTML.
import { escapeHtml, fmt } from "./utils.js";

const WIRE_COLORS = {
  orange: "#f08c00",
  green: "#2f9e44",
  blue: "#1971c2",
  brown: "#7c4a1e",
};

function wireStyle(name) {
  const lower = name.toLowerCase();
  const base = Object.keys(WIRE_COLORS).find((c) => lower.includes(c));
  const color = WIRE_COLORS[base] || "#999";
  if (lower.startsWith("white")) {
    return `background: repeating-linear-gradient(180deg, #fff 0 10px, ${color} 10px 18px);`;
  }
  return `background: ${color};`;
}

const renderers = {
  p: (b) => `<p>${fmt(b.text)}</p>`,

  tip: (b) => `<div class="tip">${fmt(b.text)}</div>`,

  list: (b) => `
    ${b.title ? `<div class="list-title">${fmt(b.title)}</div>` : ""}
    <ul>${b.items.map((i) => `<li>${fmt(i)}</li>`).join("")}</ul>`,

  ordered: (b) => `
    ${b.title ? `<div class="list-title">${fmt(b.title)}</div>` : ""}
    <ol>${b.items.map((i) => `<li>${fmt(i)}</li>`).join("")}</ol>`,

  table: (b) => `
    <div class="table-wrap"><table>
      <thead><tr>${b.head.map((h) => `<th>${fmt(h)}</th>`).join("")}</tr></thead>
      <tbody>${b.rows
        .map((r) => `<tr>${r.map((c) => `<td>${fmt(c)}</td>`).join("")}</tr>`)
        .join("")}</tbody>
    </table></div>`,

  flow: (b) => `
    <div class="flow">${b.steps
      .map((s) => `<span class="flow-step">${fmt(s)}</span>`)
      .join('<span class="flow-arrow">→</span>')}</div>`,

  code: (b) => `<pre class="code">${escapeHtml(b.text)}</pre>`,

  pinout: (b) => `
    <div class="pinout">
      <div class="pinout-title">${fmt(b.title)}</div>
      <div class="pins">${b.pins
        .map(
          (name, i) => `
          <div class="pin">
            <div class="wire" style="${wireStyle(name)}"></div>
            <div class="pin-num">${i + 1}</div>
            <div>${escapeHtml(name)}</div>
          </div>`
        )
        .join("")}</div>
    </div>`,
};

export function renderLesson(lesson) {
  return lesson.sections
    .map(
      (sec, i) => `
      <section class="card lesson-section" id="sec-${i}">
        <h2>${fmt(sec.heading)}</h2>
        ${sec.blocks.map((b) => (renderers[b.type] ? renderers[b.type](b) : "")).join("")}
      </section>`
    )
    .join("");
}
