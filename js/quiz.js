// Quiz engine: multiple choice (mcq), true/false (tf), identification (id).
//
// instant = true  -> feedback + explanation after every question (weekly quiz)
// instant = false -> no feedback until the end (mock exam)
// timeLimit       -> optional, in seconds; when it runs out the quiz ends
//                    and unanswered questions count as wrong
// limit           -> optional; ask only this many questions, picked at random
//                    (a new set on every take, including Retry)
import { escapeHtml, fmt, shuffle, normalize } from "./utils.js";
import { play } from "./sound.js";

export const TYPE_LABEL = { mcq: "Multiple Choice", tf: "True or False", id: "Identification" };
const PASSING = 75;
const WARN_SECONDS = 60; // timer turns red in the last minute
export const NO_ANSWER = "(no answer — time's up)";

let keyController = null;
let timerId = null;

// Removes the keyboard listener and timer of a running quiz (call when leaving the page).
export function stopQuiz() {
  if (keyController) keyController.abort();
  keyController = null;
  clearInterval(timerId);
  timerId = null;
}

export function formatTime(totalSeconds) {
  const s = Math.max(0, Math.ceil(totalSeconds));
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, "0")}`;
}

// Turns raw JSON questions into a uniform shape with shuffled choices.
export function prepare(questions) {
  return shuffle(questions).map((q) => {
    if (q.type === "mcq") {
      const choices = shuffle(q.choices.map((text, i) => ({ text, correct: i === q.answer })));
      return { ...q, choices };
    }
    if (q.type === "tf") {
      return {
        ...q,
        choices: [
          { text: "True", correct: q.answer === true },
          { text: "False", correct: q.answer === false },
        ],
      };
    }
    return { ...q, choices: null };
  });
}

export function correctAnswerText(q) {
  if (q.type === "id") return q.answer;
  return q.choices.find((c) => c.correct).text;
}

export function checkId(q, given) {
  const n = normalize(given);
  if (!n) return false;
  return [q.answer, ...(q.accept || [])].some((a) => normalize(a) === n);
}

export function runQuiz(root, opts) {
  const { title, subtitle, instant, onFinish, backHref, backLabel, timeLimit, limit } = opts;
  const items = prepare(opts.questions).slice(0, limit); // prepare() shuffles first
  const results = []; // { given, correct }
  let index = 0;
  let selected = null; // chosen choice index (mcq/tf)
  let answered = false; // instant mode: has the current question been checked?
  const startedAt = Date.now();
  const deadline = timeLimit ? startedAt + timeLimit * 1000 : null;
  let timedOut = false;

  stopQuiz();
  keyController = new AbortController();
  document.addEventListener("keydown", onKey, { signal: keyController.signal });
  if (deadline) timerId = setInterval(tick, 250);

  renderQuestion();

  // ---------- Timer ----------
  function secondsLeft() {
    return (deadline - Date.now()) / 1000;
  }

  function tick() {
    const left = secondsLeft();
    const el = root.querySelector("#timer");
    if (el) {
      el.textContent = `⏱ ${formatTime(left)}`;
      el.classList.toggle("low", left <= WARN_SECONDS);
    }
    if (left <= 0) timeUp();
  }

  function timeUp() {
    timedOut = true;
    for (let i = 0; i < items.length; i++) {
      if (!results[i]) results[i] = { given: NO_ANSWER, correct: false };
    }
    index = items.length;
    renderResults();
  }

  // ---------- Rendering ----------
  function renderQuestion() {
    const q = items[index];
    selected = null;
    answered = false;
    const score = results.filter((r) => r.correct).length;

    root.innerHTML = `
      <div class="eyebrow">${escapeHtml(subtitle)}</div>
      <h1>${escapeHtml(title)}</h1>
      <div class="quiz-meta">
        <span>Question ${index + 1} of ${items.length}</span>
        ${
          instant
            ? `<span class="stats">
                 <span class="stat ok" title="Correct">✔ ${score}</span>
                 <span class="stat no" title="Wrong">✘ ${index - score}</span>
               </span>`
            : ""
        }
        ${deadline ? `<span class="timer" id="timer"></span>` : ""}
      </div>
      <div class="progress"><div class="progress-bar" style="width:${(index / items.length) * 100}%"></div></div>

      <div class="card">
        <span class="q-type">${TYPE_LABEL[q.type]}${q.week ? ` · Week ${q.week}` : ""}</span>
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
          <button class="btn" id="nextBtn" disabled>${instant ? "Submit" : "Next"}</button>
        </div>
        <div class="hint">Tip: press ${q.type === "id" ? "" : "1–" + q.choices.length + " to choose, "}Enter to ${instant ? "submit" : "continue"}. You can still change your answer before pressing ${instant ? "Submit" : "Next"}.</div>
      </div>
      <a href="${backHref}" class="muted">← ${escapeHtml(backLabel)}</a>
    `;

    if (deadline) tick();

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
  }

  function choose(i) {
    if (answered) return;
    selected = i;
    root.querySelectorAll(".choice").forEach((b, j) => b.classList.toggle("selected", j === i));
    // Only selects; the answer is locked in when the user presses Submit/Next,
    // so an accidental tap can still be changed.
    root.querySelector("#nextBtn").disabled = false;
  }

  // "Submit" in instant mode, "Next" otherwise / after submitting.
  function primaryAction() {
    const q = items[index];
    const nextBtn = root.querySelector("#nextBtn");
    if (nextBtn.disabled) return;

    if (instant && answered) return goNext();

    const { given, correct } = grade(q);
    if (given === null) return;
    results[index] = { given, correct };

    if (!instant) return goNext();

    answered = true;
    play(correct ? "correct" : "wrong");
    showFeedback(q, correct);
    nextBtn.textContent = index === items.length - 1 ? "See results" : "Next";
    nextBtn.focus();
  }

  function grade(q) {
    if (q.type === "id") {
      const value = root.querySelector("#idInput").value.trim();
      if (!value) return { given: null };
      return { given: value, correct: checkId(q, value) };
    }
    if (selected === null) return { given: null };
    return { given: q.choices[selected].text, correct: q.choices[selected].correct };
  }

  function showFeedback(q, correct) {
    if (q.type === "id") {
      const input = root.querySelector("#idInput");
      input.disabled = true;
      input.classList.add(correct ? "correct" : "wrong");
    } else {
      root.querySelectorAll(".choice").forEach((b, j) => {
        b.disabled = true;
        b.classList.remove("selected");
        if (q.choices[j].correct) b.classList.add("correct");
        else if (j === selected) b.classList.add("wrong");
      });
    }
    root.querySelector("#feedback").innerHTML = `
      <div class="feedback ${correct ? "correct" : "wrong"}">
        <strong>${correct ? "✔ Correct!" : `✘ Wrong. Answer: ${escapeHtml(correctAnswerText(q))}`}</strong>
        ${q.explanation ? `<div class="explain">${fmt(q.explanation)}</div>` : ""}
      </div>`;
  }

  function goNext() {
    index++;
    if (index < items.length) renderQuestion();
    else renderResults();
  }

  function onKey(e) {
    if (index >= items.length) return;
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

  // ---------- Results ----------
  function renderResults() {
    stopQuiz();
    const score = results.filter((r) => r.correct).length;
    const percent = Math.round((score / items.length) * 100);
    const passed = percent >= PASSING;
    const unanswered = results.filter((r) => r.given === NO_ANSWER).length;
    if (onFinish) onFinish({ percent, correct: score, wrong: items.length - score });
    if (passed) play("win");

    root.innerHTML = `
      <div class="eyebrow">${escapeHtml(subtitle)}</div>
      <h1>Results — ${escapeHtml(title)}</h1>
      <div class="card">
        <div class="score-big ${passed ? "good" : "bad"}">${percent}%</div>
        <p>${score} out of ${items.length} correct. ${
          passed ? "Nice work, you passed! 🎉" : `Needs more review. The target is ${PASSING}%.`
        }</p>
        ${
          deadline
            ? `<p class="muted">${
                timedOut
                  ? `⏰ Time’s up! ${unanswered} unanswered question(s) were counted as wrong.`
                  : `⏱ Time used: ${formatTime((Date.now() - startedAt) / 1000)} of ${formatTime(timeLimit)}`
              }</p>`
            : ""
        }
        <div class="actions">
          <button class="btn" id="retryBtn">${limit < opts.questions.length ? "Retry (new questions)" : "Retry (reshuffled)"}</button>
          <a class="btn secondary" href="${backHref}">${escapeHtml(backLabel)}</a>
        </div>
      </div>

      <h2>Review</h2>
      <div class="filter-row">
        <button class="btn secondary" data-filter="wrong">Wrong only (${items.length - score})</button>
        <button class="btn secondary" data-filter="all">Show all</button>
      </div>
      <div id="reviewList"></div>
    `;

    root.querySelector("#retryBtn").addEventListener("click", () => runQuiz(root, opts));
    root.querySelectorAll("[data-filter]").forEach((b) =>
      b.addEventListener("click", () => renderReview(b.dataset.filter))
    );
    renderReview(score === items.length ? "all" : "wrong");
    window.scrollTo(0, 0);
  }

  function renderReview(filter) {
    const list = root.querySelector("#reviewList");
    const rows = items
      .map((q, i) => ({ q, r: results[i], n: i + 1 }))
      .filter(({ r }) => filter === "all" || !r.correct);

    list.innerHTML = rows.length
      ? rows
          .map(
            ({ q, r, n }) => `
            <div class="review-item ${r.correct ? "correct" : "wrong"}">
              <div><strong>${n}.</strong> ${fmt(q.question)}</div>
              <div class="ans">Your answer: <strong>${escapeHtml(r.given)}</strong> ${r.correct ? "✔" : "✘"}</div>
              ${r.correct ? "" : `<div class="ans">Correct answer: <strong>${escapeHtml(correctAnswerText(q))}</strong></div>`}
              ${q.explanation ? `<div class="ans muted">${fmt(q.explanation)}</div>` : ""}
            </div>`
          )
          .join("")
      : `<p class="muted">No mistakes — perfect score! 🎯</p>`;
  }
}
