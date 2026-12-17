// Offline download + app install (the "Use it offline" card on the home page).
import { getSubjects } from "./data.js";

const CACHE = "reviewer-v1"; // keep in sync with sw.js
const WANTED_KEY = "reviewer:offline"; // set once the user has downloaded everything

// Every app file except the lessons and quizzes, which come from subjects.json.
// Added a new css/js/font file? List it here too.
const APP_FILES = [
  "./",
  "index.html",
  "manifest.webmanifest",
  "css/style.css",
  "js/app.js",
  "js/challenge.js",
  "js/data.js",
  "js/lesson.js",
  "js/offline.js",
  "js/quiz.js",
  "js/search.js",
  "js/sound.js",
  "js/theme.js",
  "js/utils.js",
  "js/whatsnew.js",
  "fonts/inter.woff2",
  "fonts/jetbrains-mono.woff2",
  "fonts/plus-jakarta-sans.woff2",
  "icons/icon-180.png",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/icon-maskable-512.png",
  "data/subjects.json",
  "data/updates.json",
];

const supported = "serviceWorker" in navigator && "caches" in window;
const installed = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.platform) && navigator.maxTouchPoints > 1);

let installPrompt = null; // Chrome/Edge's saved "install" event
let state = "idle"; // idle | downloading | ready | error
let progress = 0; // 0 to 100

async function allFiles() {
  const subjects = await getSubjects();
  const content = subjects.flatMap((s) => s.weeks.flatMap((w) => [w.lesson, w.quiz]));
  return [...APP_FILES, ...content].map((path) => new URL(path, document.baseURI).href);
}

async function isDownloaded() {
  const cache = await caches.open(CACHE);
  const hits = await Promise.all((await allFiles()).map((url) => cache.match(url)));
  return hits.every(Boolean);
}

async function download() {
  if (state === "downloading") return;
  state = "downloading";
  progress = 0;
  render();
  try {
    const cache = await caches.open(CACHE);
    const files = await allFiles();
    let done = 0;
    await Promise.all(
      files.map(async (url) => {
        const response = await fetch(url, { cache: "no-cache" });
        if (!response.ok) throw new Error(`${url} (${response.status})`);
        await cache.put(url, response);
        progress = Math.round((++done / files.length) * 100);
        render();
      })
    );
    localStorage.setItem(WANTED_KEY, "yes");
    navigator.storage?.persist?.().catch(() => {}); // ask the browser not to clear it
    state = "ready";
  } catch (err) {
    console.error("Offline download failed:", err);
    state = (await isDownloaded().catch(() => false)) ? "ready" : "error";
  }
  render();
}

async function install() {
  if (!installPrompt) return;
  const event = installPrompt;
  installPrompt = null; // the browser allows each prompt only once
  event.prompt();
  await event.userChoice;
  render();
}

// Fills the card if the home page is open; does nothing on other pages.
function render() {
  const card = document.getElementById("offlineCard");
  if (!card) return;

  if (!supported) {
    card.innerHTML = `
      <h2>📥 Use it offline</h2>
      <p class="muted">Offline mode is not available here. Open the reviewer from its https:// link in an updated browser.</p>`;
    return;
  }

  const status = {
    idle: "Download all lessons and quizzes once, then review anywhere, even without internet.",
    downloading: `Downloading… ${progress}%`,
    ready: "✅ Ready offline. All lessons and quizzes are saved on this device and update when you’re online.",
    error: "⚠️ The download didn’t finish. Check your internet connection and try again.",
  }[state];

  const downloadLabel = { idle: "Download for offline", downloading: "Downloading…", error: "Try again" }[state];
  let installHint = "";
  if (!installed() && !installPrompt) {
    installHint = isIOS
      ? "To install on iPhone or iPad: open this page in Safari, tap Share, then “Add to Home Screen”. Open the app once while online."
      : "To install: open your browser’s menu and choose “Install app” or “Add to Home screen”, if available.";
  }

  card.innerHTML = `
    <h2>📥 Use it offline</h2>
    <p class="muted" role="status">${status}</p>
    ${state === "downloading" ? `<div class="meter"><div class="meter-fill" style="width:${progress}%; animation:none"></div></div>` : ""}
    <div class="actions">
      ${downloadLabel ? `<button class="btn" id="downloadBtn" ${state === "downloading" ? "disabled" : ""}>${downloadLabel}</button>` : ""}
      ${installPrompt ? `<button class="btn secondary" id="installBtn">Install app</button>` : ""}
    </div>
    ${installHint ? `<p class="muted small">${installHint}</p>` : ""}`;

  card.querySelector("#downloadBtn")?.addEventListener("click", download);
  card.querySelector("#installBtn")?.addEventListener("click", install);
}

export { render as renderOfflineCard };

export async function initOffline() {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault(); // show our own button instead of the browser's banner
    installPrompt = e;
    render();
  });
  // Installing means they want it on their device, so download everything too.
  window.addEventListener("appinstalled", () => {
    installPrompt = null;
    download();
  });

  if (!supported) return;
  try {
    await navigator.serviceWorker.register("sw.js");
    if (await isDownloaded()) state = "ready";
    render();
    // Keep a downloaded copy up to date (this also picks up newly added weeks).
    const wanted = localStorage.getItem(WANTED_KEY) || installed();
    if (wanted && navigator.onLine) await refresh();
  } catch (err) {
    console.error("Offline setup failed:", err);
  }
}

// First run of an installed app: visible download. Later runs: quiet update.
async function refresh() {
  if (state !== "ready") return download();
  const cache = await caches.open(CACHE);
  await Promise.all(
    (await allFiles()).map(async (url) => {
      const response = await fetch(url, { cache: "no-cache" }).catch(() => null);
      if (response && response.ok) await cache.put(url, response);
    })
  );
}
