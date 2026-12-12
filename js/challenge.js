// Challenge Mode: a fast survival game.
//
// - Each question has its own short timer.
// - You start with a few lives; a wrong answer or running out of time costs one.
// - The game ends when you run out of lives or questions.
// - Score = correct answers. High score and best streak are saved per question pool.
import { escapeHtml, fmt } from "./utils.js";
import { play } from "./sound.js";
import { TYPE_LABEL, NO_ANSWER, prepare, correctAnswerText, checkId } from "./quiz.js";

export const CHALLENGE_SECONDS = 15; // per question
export const CHALLENGE_LIVES = 3;

let keyController = null;
let timerId = null;

export function stopChallenge() {
  if (keyController) keyController.abort();
  keyController = null;
  clearInterval(timerId);
  timerId = null;
}

// ---- High scores (localStorage) ----
const HS_KEY = (pool) => `reviewer:challenge:${pool}`;

export function getHighScore(pool) {
  try {
    return JSON.parse(localStorage.getItem(HS_KEY(pool))) || null;
  } catch {
    return null;
  }
}

function saveHighScore(pool, score, streak) {
  const prev = getHighScore(pool) || { score: 0, streak: 0 };
  const next = { score: Math.max(prev.score, score), streak: Math.max(prev.streak, streak) };
  localStorage.setItem(HS_KEY(pool), JSON.stringify(next));
  return score > prev.score; // new high score?
}

// opts: { pool, poolLabel, questions, onExit }
export function runChallenge(root, opts) {
  const { pool, poolLabel, backHref } = opts;
  const items = prepare(opts.questions);
  const mistakes = []; // { q, given }
  let index = 0;
  let lives = CHALLENGE_LIVES;
  let score = 0;
  let streak = 0;
  let bestStreak = 0;
  let selected = null;
  let answered = false;
  let qDeadline = 0;

  stopChallenge();
  keyController = new AbortController();
  document.addEventListener("keydown", onKey, { signal: keyController.signal });

  renderQuestion();

  // ---------- Per-question timer ----------
  function startTimer() {
    clearInterval(timerId);
    qDeadline = Date.now() + CHALLENGE_SECONDS * 1000;
    timerId = setInterval(tick, 100);
    tick();
  }

  function tick() {
    const left = Math.max(0, (qDeadline - Date.now()) / 1000);
    const bar = root.querySelector("#countdownBar");
    const label = root.querySelector("#countdownLabel");
    if (bar) {
      bar.style.width = `${(left / CHALLENGE_SECONDS) * 100}%`;
      bar.classList.toggle("low", left <= 5);
    }
    if (label) label.textContent = `${Math.ceil(left)}s`;
    if (left <= 0) {
      clearInterval(timerId);
      lockIn(NO_ANSWER, false);
    }
  }

  // ---------- Rendering ----------
  function hearts() {
    return "❤️".repeat(lives) + "🖤".repeat(CHALLENGE_LIVES - lives);
  }

  function renderQuestion() {
    const q = items[index];
    selected = null;
    answered = false;

    root.innerHTML = `
      <div class="eyebrow">⚡ Challenge Mode · ${escapeHtml(poolLabel)}</div>
      <div class="challenge-hud">
        <span class="lives" title="Lives">${hearts()}</span>
        <span class="hud-item" title="Score">⭐ <strong>${score}</strong></span>
        <span class="hud-item ${streak >= 3 ? "hot" : ""}" title="Streak">🔥 <strong>${streak}</strong></span>
        <span class="hud-item muted">#${index + 1}</span>
      </div>
      <div class="countdown">
        <div class="countdown-track"><div class="countdown-bar" id="countdownBar"></div></div>
        <span class="countdown-label" id="countdownLabel"></span>
      </div>

      <div class="card">
        <span class="q-type">${TYPE_LABEL[q.type]}</span>
        <div class="q-text">${fmt(q.question)}</div>
        ${
          q.type === "id"
            ? `<input class="id-input" id="idInput" type="text" autocomplete="off" placeholder="Type your answer…">`
            : `<div class="choices">${q.choices
                .map(
                  (c, i) => `
                  <button class="choice" data-i="${i}">
                    <span class="key">${i + 1}</span><span>${fmt(c.text)}</span>
                  </button>`
                )
                .join("")}</div>`
        }
        <div id="feedback"></div>
        <div class="actions">
          <button class="btn" id="nextBtn" disabled>Submit</button>
        </div>
        <div class="hint">Tip: press ${q.type === "id" ? "" : "1–" + q.choices.length + " to choose, "}Enter to submit.</div>
      </div>
      <a href="${backHref}" class="muted">← Quit challenge</a>
    `;

    const nextBtn = root.querySelector("#nextBtn");
    nextBtn.addEventListener("click", primaryAction);

    if (q.type === "id") {
      const input = root.querySelector("#idInput");
      input.addEventListener("input", () => {
        if (!answered) nextBtn.disabled = input.value.trim() === "";
      });
      input.focus();
    } else {
      root.querySelectorAll(".choice").forEach((btn) =>
        btn.addEventListener("click", () => choose(Number(btn.dataset.i)))
      );
    }
    startTimer();
  }

  function choose(i) {
    if (answered) return;
    selected = i;
    root.querySelectorAll(".choice").forEach((b, j) => b.classList.toggle("selected", j === i));
    root.querySelector("#nextBtn").disabled = false;
  }

  function primaryAction() {
    const nextBtn = root.querySelector("#nextBtn");
    if (!nextBtn || nextBtn.disabled) return;
    if (answered) return goNext();

    const q = items[index];
    if (q.type === "id") {
      const value = root.querySelector("#idInput").value.trim();
      if (value) lockIn(value, checkId(q, value));
    } else if (selected !== null) {
      lockIn(q.choices[selected].text, q.choices[selected].correct);
    }
  }

  // Records the answer (or a timeout), updates lives/score, shows feedback.
  function lockIn(given, correct) {
    if (answered) return;
    answered = true;
    clearInterval(timerId);
    const q = items[index];

    if (correct) {
      score++;
      streak++;
      bestStreak = Math.max(bestStreak, streak);
    } else {
      lives--;
      streak = 0;
      mistakes.push({ q, given });
    }

    // Update the HUD without re-rendering the question.
    root.querySelector(".lives").textContent = hearts();
    const hud = root.querySelectorAll(".hud-item strong");
    hud[0].textContent = score;
    hud[1].textContent = streak;
    hud[1].parentElement.classList.toggle("hot", streak >= 3);

    play(correct ? "correct" : "wrong");
    showFeedback(q, given, correct);

    const nextBtn = root.querySelector("#nextBtn");
    const over = lives <= 0 || index === items.length - 1;
    nextBtn.disabled = false;
    nextBtn.textContent = over ? "See results" : "Next";
    nextBtn.focus();
  }

  function showFeedback(q, given, correct) {
    if (q.type === "id") {
      const input = root.querySelector("#idInput");
      input.disabled = true;
      input.classList.add(correct ? "correct" : "wrong");
    } else {
      root.querySelectorAll(".choice").forEach((b, j) => {
        b.disabled = true;
        b.classList.remove("selected");
        if (q.choices[j].correct) b.classList.add("correct");
        else if (j === selected && given !== NO_ANSWER) b.classList.add("wrong");
      });
    }
    const heading = correct
      ? streak >= 3
        ? `✔ Correct! 🔥 ${streak} in a row!`
        : "✔ Correct!"
      : given === NO_ANSWER
        ? `⏰ Time’s up! Answer: ${escapeHtml(correctAnswerText(q))}`
        : `✘ Wrong. Answer: ${escapeHtml(correctAnswerText(q))}`;
    root.querySelector("#feedback").innerHTML = `
      <div class="feedback ${correct ? "correct" : "wrong"}">
        <strong>${heading}</strong>
        ${!correct && lives > 0 ? `<div class="explain">You lost a life. ${lives} left.</div>` : ""}
        ${q.explanation ? `<div class="explain">${fmt(q.explanation)}</div>` : ""}
      </div>`;
  }

  function goNext() {
    if (lives <= 0 || index === items.length - 1) return renderGameOver();
    index++;
    renderQuestion();
  }

  function onKey(e) {
    if (!root.querySelector("#nextBtn")) return;
    const q = items[index];
    if (e.key === "Enter") {
      e.preventDefault();
      primaryAction();
      return;
    }
    if (q.type !== "id" && /^[1-9]$/.test(e.key)) {
      const i = Number(e.key) - 1;
      if (i < q.choices.length) choose(i);
    }
  }

  // ---------- Game over ----------
  function renderGameOver() {
    stopChallenge();
    const cleared = lives > 0; // answered every question without running out of lives
    const isNewHigh = saveHighScore(pool, score, bestStreak);
    const high = getHighScore(pool);
    play(isNewHigh || cleared ? "win" : "gameOver");

    root.innerHTML = `
      <div class="eyebrow">⚡ Challenge Mode · ${escapeHtml(poolLabel)}</div>
      <h1>${cleared ? "Challenge cleared! 🏆" : "Game over 💀"}</h1>
      <div class="card">
        <div class="score-big good">⭐ ${score}</div>
        <p>${score} correct answer(s) · Best streak this run: 🔥 ${bestStreak}</p>
        ${isNewHigh ? `<p class="new-high">🎉 New high score!</p>` : ""}
        <p class="muted">High score: ⭐ ${high.score} · Best streak ever: 🔥 ${high.streak}</p>
        <div class="actions">
          <button class="btn" id="againBtn">Play again</button>
          <a class="btn secondary" href="${backHref}">Back to Challenge Mode</a>
        </div>
      </div>

      <h2>Mistakes to review (${mistakes.length})</h2>
      ${
        mistakes.length
          ? mistakes
              .map(
                ({ q, given }) => `
                <div class="review-item wrong">
                  <div>${fmt(q.question)}</div>
                  <div class="ans">Your answer: <strong>${escapeHtml(given)}</strong> ✘</div>
                  <div class="ans">Correct answer: <strong>${escapeHtml(correctAnswerText(q))}</strong></div>
                  ${q.explanation ? `<div class="ans muted">${fmt(q.explanation)}</div>` : ""}
                </div>`
              )
              .join("")
          : `<p class="muted">No mistakes — flawless run! 🎯</p>`
      }
    `;

    root.querySelector("#againBtn").addEventListener("click", () => runChallenge(root, opts));
    window.scrollTo(0, 0);
  }
}
