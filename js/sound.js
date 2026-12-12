// Sound effects generated with the Web Audio API (no audio files needed).
// The on/off setting is saved in localStorage.

const KEY = "reviewer:sound";
let ctx = null;

export function isSoundOn() {
  return localStorage.getItem(KEY) !== "off";
}

export function setSoundOn(on) {
  localStorage.setItem(KEY, on ? "on" : "off");
}

function audio() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === "suspended") ctx.resume();
  return ctx;
}

// Plays one note. start/duration are in seconds from now.
function note(freq, start, duration, { type = "sine", volume = 0.18, slideTo = null } = {}) {
  const ac = audio();
  if (!ac) return;
  const t0 = ac.currentTime + start;
  const osc = ac.createOscillator();
  const gain = ac.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + duration);

  // Quick attack, smooth release (avoids clicks).
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.exponentialRampToValueAtTime(volume, t0 + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

  osc.connect(gain).connect(ac.destination);
  osc.start(t0);
  osc.stop(t0 + duration + 0.02);
}

const SOUNDS = {
  // Bright rising "ding-ding"
  correct() {
    note(659.25, 0, 0.12, { type: "triangle" }); // E5
    note(987.77, 0.09, 0.22, { type: "triangle" }); // B5
  },
  // Low descending "bwomp"
  wrong() {
    note(220, 0, 0.28, { type: "sawtooth", volume: 0.08, slideTo: 140 });
    note(110, 0, 0.28, { type: "sine", volume: 0.12, slideTo: 80 });
  },
  // Little victory arpeggio
  win() {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) =>
      note(f, i * 0.1, 0.25, { type: "triangle", volume: 0.15 })
    );
  },
  // Sad descending notes
  gameOver() {
    [392, 329.63, 261.63].forEach((f, i) => note(f, i * 0.18, 0.3, { type: "triangle", volume: 0.14 }));
  },
};

export function play(name) {
  if (!isSoundOn() || !SOUNDS[name]) return;
  try {
    SOUNDS[name]();
  } catch {
    // Audio is optional; never let it break the quiz.
  }
}
