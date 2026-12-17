// "What's new" pop-up. Shows once per device for each version in data/updates.json.
// To announce a new update: edit the items there and change "version".
import { loadJSON } from "./data.js";
import { escapeHtml, fmt } from "./utils.js";

const SEEN_KEY = "reviewer:seenUpdate";
const onHome = () => ["", "#", "#/"].includes(location.hash);

export async function initWhatsNew() {
  const update = await loadJSON("data/updates.json").catch(() => null);
  if (!update || localStorage.getItem(SEEN_KEY) === update.version) return;

  // Only pop up on the home page, so it never covers a running quiz or timer.
  if (onHome()) return show(update);
  window.addEventListener("hashchange", function check() {
    if (!onHome()) return;
    window.removeEventListener("hashchange", check);
    show(update);
  });
}

function show(update) {
  localStorage.setItem(SEEN_KEY, update.version); // seen: don't show on the next open

  const dialog = document.createElement("dialog");
  dialog.className = "whatsnew";
  dialog.setAttribute("aria-labelledby", "whatsnewTitle");
  dialog.innerHTML = `
    <h2 id="whatsnewTitle">🎉 ${escapeHtml(update.title)}</h2>
    <ul>${update.items
      .map((i) => `<li><span class="whatsnew-icon" aria-hidden="true">${escapeHtml(i.icon)}</span><span>${fmt(i.text)}</span></li>`)
      .join("")}</ul>
    <button class="btn" autofocus>Got it</button>`;

  dialog.querySelector("button").addEventListener("click", () => dialog.close());
  dialog.addEventListener("click", (e) => e.target === dialog && dialog.close()); // tap outside
  dialog.addEventListener("keydown", (e) => e.stopPropagation()); // keep page shortcuts quiet
  dialog.addEventListener("close", () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
}
