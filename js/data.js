// Loads JSON content (subjects, lessons, quizzes) with a simple cache.

const cache = new Map();

export async function loadJSON(path) {
  if (cache.has(path)) return cache.get(path);
  const res = await fetch(path);
  if (!res.ok) throw new Error(`Failed to load ${path} (${res.status})`);
  const data = await res.json();
  cache.set(path, data);
  return data;
}

export async function getSubjects() {
  const data = await loadJSON("data/subjects.json");
  return data.subjects;
}

export async function findSubject(subjectId) {
  const subjects = await getSubjects();
  return subjects.find((s) => s.id === subjectId) || null;
}

// All questions of a subject, each tagged with its week (for the mock exam).
export async function getAllQuestions(subject) {
  const quizzes = await Promise.all(subject.weeks.map((w) => loadJSON(w.quiz)));
  return quizzes.flatMap((quiz, i) =>
    quiz.questions.map((q) => ({ ...q, week: subject.weeks[i].week }))
  );
}
