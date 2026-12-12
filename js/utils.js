// Small shared helpers.

export function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// Escapes text, then turns **bold** into <strong>.
export function fmt(str) {
  return escapeHtml(str).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
}

export function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Lowercase and strip everything except letters/digits, for identification answers.
export function normalize(str) {
  return String(str).toLowerCase().replace(/[^a-z0-9]/g, "");
}

// ---- Best scores (localStorage) ----
// Stored as JSON: { percent, correct, wrong }
const KEY = (subjectId, slot) => `reviewer:best:${subjectId}:${slot}`;

export function getBest(subjectId, slot) {
  const raw = localStorage.getItem(KEY(subjectId, slot));
  if (raw === null) return null;
  try {
    const v = JSON.parse(raw);
    // Older versions stored only the percent as a number.
    return typeof v === "number" ? { percent: v } : v;
  } catch {
    return null;
  }
}

export function saveBest(subjectId, slot, result) {
  const prev = getBest(subjectId, slot);
  if (prev === null || result.percent >= prev.percent) {
    localStorage.setItem(KEY(subjectId, slot), JSON.stringify(result));
  }
}

// ✔ correct  ✘ wrong  and percent, for the sidebar and home page.
export function badgeHtml(best) {
  if (best === null) return "";
  const cls = best.percent >= 75 ? "good" : "bad";
  const counts =
    best.correct === undefined
      ? ""
      : `<span class="stat ok" title="Correct">✔ ${best.correct}</span>
         <span class="stat no" title="Wrong">✘ ${best.wrong}</span>`;
  return `<span class="stats">${counts}<span class="badge ${cls}">${best.percent}%</span></span>`;
}
