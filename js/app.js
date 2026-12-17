// App entry: hash router + views (home, lesson, quiz, mock exam, challenge).
//
// Routes:
//   #/                          home
//   #/s/<subject>/w/<week>      lesson
//   #/s/<subject>/w/<week>/quiz weekly quiz
//   #/s/<subject>/mock          mock exam (all weeks, shuffled)
//   #/s/<subject>/w/<week>/sec/<i>/<query>  lesson, scrolled to a section with the query highlighted
//   #/search/<query>            search all lessons
//   #/challenge                 challenge mode: pick a question pool
//   #/challenge/<pool>          challenge game ("all" or a subject id)
import { getSubjects, findSubject, loadJSON, getAllQuestions } from "./data.js";
import { renderLesson } from "./lesson.js";
import { runQuiz, stopQuiz } from "./quiz.js";
import { runChallenge, stopChallenge, getHighScore, CHALLENGE_SECONDS, CHALLENGE_LIVES } from "./challenge.js";
import { escapeHtml, getBest, saveBest, badgeHtml } from "./utils.js";
import { isSoundOn, setSoundOn, play } from "./sound.js";
import { search, terms, snippet, highlight, highlightIn } from "./search.js";
import { initOffline, renderOfflineCard } from "./offline.js";
import { initWhatsNew } from "./whatsnew.js";

const app = document.getElementById("app");
const nav = document.getElementById("nav");
const sidebar = document.getElementById("sidebar");

// Mock exam: how many random questions per take, and seconds allowed per question.
const MOCK_QUESTION_COUNT = 50;
const MOCK_SECONDS_PER_QUESTION = 60;

// Inline style that switches the accent color to the subject color.
const accentStyle = (s) => (s.color ? `style="--primary:${s.color}"` : "");

const weekHref = (s, w) => `#/s/${s.id}/w/${w.week}`;
const quizHref = (s, w) => `${weekHref(s, w)}/quiz`;
const mockHref = (s) => `#/s/${s.id}/mock`;

// 📖 not taken yet, ✅ passed (75%+), 🔁 needs review
function statusIcon(best) {
  if (!best) return "📖";
  return best.percent >= 75 ? "✅" : "🔁";
}

// Progress of a subject: how many of its weekly quizzes + mock exam are passed.
function subjectProgress(s) {
  const slots = [...s.weeks.map((w) => `w${w.week}`), "mock"];
  const bests = slots.map((slot) => getBest(s.id, slot));
  return {
    passed: bests.filter((b) => b && b.percent >= 75).length,
    taken: bests.filter(Boolean).length,
    total: slots.length,
  };
}

function progressBar(passed, total) {
  const pct = total ? Math.round((passed / total) * 100) : 0;
  return `<div class="meter" title="${pct}%"><div class="meter-fill" style="width:${pct}%"></div></div>`;
}

// ---------- Sidebar ----------
async function renderNav() {
  const subjects = await getSubjects();
  const current = location.hash || "#/";
  const link = (href, icon, label, best = null) =>
    `<a class="nav-link ${current.startsWith(href) ? "active" : ""}" href="${href}">
       <span class="nav-row"><span class="nav-icon">${icon}</span><span>${label}</span></span>
       ${best ? `<span class="nav-stats">${badgeHtml(best)}</span>` : ""}
     </a>`;

  nav.innerHTML =
    link("#/", "🏠", "Home") +
    link("#/search", "🔍", "Search lessons") +
    link("#/challenge", "⚡", "Challenge Mode") +
    subjects
      .map((s) => {
        const mock = getBest(s.id, "mock");
        return `
        <div class="nav-subject accent" ${accentStyle(s)}>
          <div class="nav-subject-title"><span class="nav-icon">${s.icon || "📚"}</span>${escapeHtml(s.code)}</div>
          ${s.weeks
            .map((w) => {
              const best = getBest(s.id, `w${w.week}`);
              return link(weekHref(s, w), statusIcon(best), `Week ${w.week}: ${escapeHtml(w.title)}`, best);
            })
            .join("")}
          ${link(mockHref(s), mock ? statusIcon(mock) : "📝", "Mock Exam", mock)}
        </div>`;
      })
      .join("") +
    `<div class="nav-legend">📖 not yet taken · ✅ passed · 🔁 review again</div>`;

  // Home link should only be active on the home page itself.
  const home = nav.querySelector('a[href="#/"]');
  home.classList.toggle("active", current === "#/" || current === "");
}

// ---------- Views ----------
async function viewHome() {
  const subjects = await getSubjects();
  const progress = subjects.map(subjectProgress);
  const passed = progress.reduce((n, p) => n + p.passed, 0);
  const total = progress.reduce((n, p) => n + p.total, 0);
  const overallPct = total ? Math.round((passed / total) * 100) : 0;
  const high = getHighScore("all");

  app.innerHTML = `
    <div class="hero">
      <h1>Prelim Reviewer</h1>
      <p class="muted">Read each week’s lesson first, then take its quiz. When you’re ready, try the Mock Exam, which mixes questions from all weeks. Passing target: 75%.</p>
    </div>

    <div class="card progress-card">
      <div class="progress-head">
        <div>
          <div class="eyebrow">Your progress</div>
          <h2>${passed} of ${total} quizzes passed</h2>
        </div>
        <div class="progress-pct">${overallPct}%</div>
      </div>
      <div style="--grad: linear-gradient(90deg, ${[...subjects, ...subjects].slice(0, Math.max(2, subjects.length)).map((s) => s.color || "var(--primary)").join(", ")})">${progressBar(passed, total)}</div>
      <p class="muted small">${
        passed === total
          ? "Everything passed. You’re ready for the prelims! 🎓"
          : "Pass every weekly quiz and every mock exam (75%+) to reach 100%."
      }</p>
    </div>

    <a class="card challenge-banner" href="#/challenge">
      <div class="challenge-icon">⚡</div>
      <div class="challenge-text">
        <h2>Challenge Mode</h2>
        <p class="muted">${CHALLENGE_SECONDS} seconds per question, ${CHALLENGE_LIVES} lives. How long can you survive?</p>
      </div>
      <div class="challenge-score">${high ? `⭐ ${high.score}<span>high score</span>` : `<span>Play →</span>`}</div>
    </a>

    <div class="subject-grid">
      ${subjects
        .map(
          (s, i) => `
          <div class="card subject-card accent" ${accentStyle(s)}>
            <div class="eyebrow">${s.icon || "📚"} ${escapeHtml(s.code)}</div>
            <h2>${escapeHtml(s.name)}</h2>
            <div class="subject-progress">
              ${progressBar(progress[i].passed, progress[i].total)}
              <span class="muted small">${progress[i].passed}/${progress[i].total} passed</span>
            </div>
            <ul class="week-list">
              ${s.weeks
                .map(
                  (w) => `
                  <li><a href="${weekHref(s, w)}">
                    <span>${statusIcon(getBest(s.id, `w${w.week}`))} Week ${w.week}: ${escapeHtml(w.title)}</span>
                    ${badgeHtml(getBest(s.id, `w${w.week}`))}
                  </a></li>`
                )
                .join("")}
            </ul>
            <div class="actions">
              <a class="btn" href="${mockHref(s)}">📝 Take Mock Exam</a>
            </div>
          </div>`
        )
        .join("")}
    </div>

    <div class="card offline-card" id="offlineCard"></div>`;
  renderOfflineCard();
}

// focus = { section, query }: scroll to a section and highlight the search words.
async function viewLesson(subject, week, focus = null) {
  const lesson = await loadJSON(week.lesson);
  const quiz = await loadJSON(week.quiz);
  const idx = subject.weeks.indexOf(week);
  const next = subject.weeks[idx + 1];

  app.innerHTML = `
    <div class="eyebrow">${escapeHtml(subject.code)} · Week ${week.week} · Lesson</div>
    <h1>${escapeHtml(lesson.title)}</h1>
    <p class="muted">Read through the lesson first. A ${quiz.questions.length}-question quiz is waiting at the end.</p>
    ${renderLesson(lesson)}
    <div class="card">
      <h2>Ready for the quiz?</h2>
      <p class="muted">${quiz.questions.length} questions · Multiple choice, True/False, and Identification · Every answer comes with an explanation.</p>
      <div class="actions">
        <a class="btn" href="${quizHref(subject, week)}">Start Week ${week.week} Quiz →</a>
        ${next ? `<a class="btn secondary" href="${weekHref(subject, next)}">Skip to Week ${next.week} lesson</a>` : ""}
      </div>
    </div>`;

  if (focus) {
    const words = terms(focus.query);
    app.querySelectorAll(".lesson-section").forEach((sec) => highlightIn(sec, words));
    const target = document.getElementById(`sec-${focus.section}`);
    if (target) {
      target.classList.add("focused");
      target.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }
}

// ---------- Search ----------
const searchHref = (q) => `#/search/${encodeURIComponent(q)}`;

async function viewSearch(query) {
  app.innerHTML = `
    <div class="eyebrow">🔍 Search</div>
    <h1>Search lessons</h1>
    <div class="search-box">
      <span class="search-icon">🔍</span>
      <input id="searchInput" type="search" autocomplete="off"
        placeholder="Try “cache”, “T568B”, “star topology”…" value="${escapeHtml(query)}">
    </div>
    <div id="searchResults"></div>`;

  const input = document.getElementById("searchInput");
  const results = document.getElementById("searchResults");
  let timer = null;

  async function update() {
    const q = input.value.trim();
    // Keep the URL in sync without triggering a full re-route.
    history.replaceState(null, "", q ? searchHref(q) : "#/search");
    results.innerHTML = await renderSearchResults(q);
  }

  input.addEventListener("input", () => {
    clearTimeout(timer);
    timer = setTimeout(update, 150);
  });
  input.focus();
  input.setSelectionRange(input.value.length, input.value.length);
  results.innerHTML = await renderSearchResults(query);
}

async function renderSearchResults(query) {
  const words = terms(query);
  if (!words.length) {
    return `<p class="muted">Type a word or phrase to search all ${(await getSubjects()).length} subjects’ lessons.</p>`;
  }
  const hits = await search(query);
  if (!hits.length) {
    return `<p class="muted">No lessons found for “${escapeHtml(query)}”. Try a shorter or different word.</p>`;
  }
  return `
    <p class="muted small">${hits.length} section${hits.length === 1 ? "" : "s"} found</p>
    ${hits
      .map(
        (h) => `
        <a class="card search-result accent" ${accentStyle(h.subject)}
           href="${weekHref(h.subject, h.week)}/sec/${h.sectionIndex}/${encodeURIComponent(query)}">
          <div class="result-meta">
            <span class="pill">${h.subject.icon || "📚"} ${escapeHtml(h.subject.code)}</span>
            <span class="muted small">Week ${h.week.week} · ${escapeHtml(h.lessonTitle)}</span>
          </div>
          <h3>${highlight(h.heading, words)}</h3>
          <p class="result-snippet">${snippet(h.text, words)}</p>
        </a>`
      )
      .join("")}`;
}

async function viewQuiz(subject, week) {
  const quiz = await loadJSON(week.quiz);
  runQuiz(app, {
    title: quiz.title,
    subtitle: `${subject.code} · Week ${week.week}`,
    questions: quiz.questions,
    instant: true,
    backHref: weekHref(subject, week),
    backLabel: "Back to lesson",
    onFinish: (result) => {
      saveBest(subject.id, `w${week.week}`, result);
      renderNav();
    },
  });
}

async function viewMock(subject) {
  const questions = await getAllQuestions(subject);
  const count = Math.min(MOCK_QUESTION_COUNT, questions.length);
  const timeLimit = count * MOCK_SECONDS_PER_QUESTION;
  app.innerHTML = `
    <div class="eyebrow">${escapeHtml(subject.code)} · Mock Exam</div>
    <h1>${escapeHtml(subject.name)} — Mock Exam</h1>
    <div class="card">
      <p><strong>${count} random questions</strong> out of ${questions.length} from ${subject.weeks.length === 1 ? `Week ${subject.weeks[0].week}` : `Week ${subject.weeks[0].week} to Week ${subject.weeks[subject.weeks.length - 1].week}`}. You get a different set every take.</p>
      <p><strong>⏱ Time limit: ${Math.round(timeLimit / 60)} minutes</strong> (${MOCK_SECONDS_PER_QUESTION} seconds per question). The timer starts when you press Start.</p>
      <p class="muted">Just like a real exam, you get no feedback while answering. If time runs out, the exam ends and unanswered questions count as wrong. Your score and a full review appear at the end.</p>
      <div class="actions"><button class="btn" id="startMock">Start Mock Exam</button></div>
    </div>`;

  document.getElementById("startMock").addEventListener("click", () =>
    runQuiz(app, {
      title: "Mock Exam",
      subtitle: subject.code,
      questions,
      instant: false,
      timeLimit,
      limit: count,
      backHref: "#/",
      backLabel: "Back to home",
      onFinish: (result) => {
        saveBest(subject.id, "mock", result);
        renderNav();
      },
    })
  );
}

// Question pools for Challenge Mode: every subject, plus each subject alone.
async function challengePools() {
  const subjects = await getSubjects();
  return [
    { id: "all", label: "All subjects", icon: "🎯", subjects },
    ...subjects.map((s) => ({ id: s.id, label: s.code, icon: s.icon || "📚", color: s.color, subjects: [s] })),
  ];
}

async function viewChallengeSetup() {
  const pools = await challengePools();
  const counts = await Promise.all(
    pools.map(async (p) => (await Promise.all(p.subjects.map(getAllQuestions))).flat().length)
  );

  app.innerHTML = `
    <div class="eyebrow">⚡ Challenge Mode</div>
    <h1>How long can you survive?</h1>
    <div class="card">
      <ul class="rules">
        <li>⏱ <strong>${CHALLENGE_SECONDS} seconds</strong> per question</li>
        <li>❤️ <strong>${CHALLENGE_LIVES} lives</strong>: a wrong answer or running out of time costs one</li>
        <li>🔥 Build a <strong>streak</strong> by answering correctly in a row</li>
        <li>⭐ Your score is the number of correct answers. Beat your high score!</li>
      </ul>
    </div>
    <h2>Choose your questions</h2>
    <div class="pool-grid">
      ${pools
        .map((p, i) => {
          const high = getHighScore(p.id);
          return `
          <a class="card pool-card accent" href="#/challenge/${p.id}" ${p.color ? `style="--primary:${p.color}"` : ""}>
            <div class="pool-icon">${p.icon}</div>
            <h3>${escapeHtml(p.label)}</h3>
            <div class="muted small">${counts[i]} questions</div>
            <div class="pool-high">${high ? `⭐ ${high.score} · 🔥 ${high.streak}` : "Not played yet"}</div>
          </a>`;
        })
        .join("")}
    </div>`;
}

async function viewChallenge(poolId) {
  const pool = (await challengePools()).find((p) => p.id === poolId);
  if (!pool) return viewNotFound();
  const questions = (await Promise.all(pool.subjects.map(getAllQuestions))).flat();
  runChallenge(app, {
    pool: pool.id,
    poolLabel: pool.label,
    questions,
    backHref: "#/challenge",
  });
}

function viewNotFound() {
  app.innerHTML = `<h1>Page not found</h1><p><a href="#/">Go home</a></p>`;
}

// ---------- Router ----------
async function route() {
  stopQuiz();
  stopChallenge();
  restartPageAnimation();
  setSidebar(false);
  window.scrollTo(0, 0);
  renderNav();

  const parts = (location.hash.replace(/^#\/?/, "") || "").split("/").filter(Boolean);
  await applySubjectAccent(parts[0] === "s" ? parts[1] : null);

  try {
    if (parts.length === 0) return await viewHome();

    if (parts[0] === "search") return await viewSearch(decodeURIComponent(parts[1] || ""));

    if (parts[0] === "challenge") {
      return parts[1] ? await viewChallenge(parts[1]) : await viewChallengeSetup();
    }

    if (parts[0] === "s") {
      const subject = await findSubject(parts[1]);
      if (!subject) return viewNotFound();

      if (parts[2] === "mock") return await viewMock(subject);

      if (parts[2] === "w") {
        const week = subject.weeks.find((w) => String(w.week) === parts[3]);
        if (!week) return viewNotFound();
        if (parts[4] === "quiz") return await viewQuiz(subject, week);
        if (parts[4] === "sec") {
          return await viewLesson(subject, week, {
            section: Number(parts[5]),
            query: decodeURIComponent(parts[6] || ""),
          });
        }
        return await viewLesson(subject, week);
      }
    }
    viewNotFound();
  } catch (err) {
    console.error(err);
    if (!navigator.onLine) {
      app.innerHTML = `
        <div class="card">
          <h2>You’re offline 📡</h2>
          <p class="muted">This page isn’t saved on this device yet. Connect to the internet, then press <strong>Download for offline</strong> on the home page so everything works next time.</p>
          <div class="actions"><a class="btn" href="#/">Go home</a></div>
        </div>`;
      return;
    }
    app.innerHTML = `
      <div class="card">
        <h2>Couldn’t load the data 😕</h2>
        <p>${escapeHtml(err.message)}</p>
        <p class="muted">If you opened <code>index.html</code> directly (file://), the browser blocks loading the JSON files.
        Run it from a local server instead — for example <strong>Live Server</strong> in VS Code, or <code>python -m http.server</code> in this folder.</p>
      </div>`;
  }
}

// ---------- Page accent & animation ----------
async function applySubjectAccent(subjectId) {
  // A load error is reported by the router's own try/catch, so ignore it here.
  const subject = subjectId ? await findSubject(subjectId).catch(() => null) : null;
  if (subject && subject.color) document.body.style.setProperty("--primary", subject.color);
  else document.body.style.removeProperty("--primary");
}

function restartPageAnimation() {
  app.style.animation = "none";
  void app.offsetHeight; // force reflow so the animation plays again
  app.style.animation = "";
}

// ---------- Dark mode ----------
const themeBtn = document.getElementById("themeBtn");

function updateThemeButton() {
  const dark = document.documentElement.dataset.theme === "dark";
  themeBtn.textContent = dark ? "☀️" : "🌙";
  themeBtn.title = dark ? "Switch to light mode" : "Switch to dark mode";
}

themeBtn.addEventListener("click", () => {
  const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  document.documentElement.dataset.theme = next;
  localStorage.setItem("reviewer:theme", next);
  updateThemeButton();
});
updateThemeButton();

// ---------- Sound on/off ----------
const soundBtn = document.getElementById("soundBtn");

function updateSoundButton() {
  const on = isSoundOn();
  soundBtn.textContent = on ? "🔊" : "🔇";
  soundBtn.title = on ? "Mute sound effects" : "Turn on sound effects";
}

soundBtn.addEventListener("click", () => {
  setSoundOn(!isSoundOn());
  updateSoundButton();
  play("correct"); // quick preview when turning sound on
});
updateSoundButton();

// ---------- Mobile menu ----------
const menuBtn = document.getElementById("menuBtn");

// Opens/closes the sidebar and swaps the button icon between ☰ and ✕.
function setSidebar(open) {
  sidebar.classList.toggle("open", open);
  menuBtn.textContent = open ? "✕" : "☰";
  menuBtn.setAttribute("aria-label", open ? "Close menu" : "Open menu");
  menuBtn.setAttribute("aria-expanded", String(open));
}

menuBtn.addEventListener("click", () => setSidebar(!sidebar.classList.contains("open")));
document.getElementById("backdrop").addEventListener("click", () => setSidebar(false));
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") setSidebar(false);
  // "/" opens search (unless you are typing somewhere).
  const typing = ["INPUT", "TEXTAREA"].includes(document.activeElement?.tagName);
  if (e.key === "/" && !typing) {
    e.preventDefault();
    location.hash = "#/search";
  }
});
window.addEventListener("hashchange", route);
route();
initOffline();
initWhatsNew();
