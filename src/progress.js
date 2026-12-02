// src/progress.js
// Puzzle timer (Start / Pause / Stop) + saving solve time to Firestore.
// Stop fires the "puzzle-solved" event; the listener below saves it.
// Later, sudoku.js can fire the same event when the board is solved.
import { auth, db } from "./firebaseConfig.js";
import {
  collection,
  addDoc,
  getDocs,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  query,
  where,
  increment,
  serverTimestamp,
} from "firebase/firestore";
// same module sudoku.js loads, so there's only one Bootstrap instance on the page
import { dateKey, nextStreak } from "./streakUtils.js";
import { getCurrentPuzzle } from "./currentPuzzle.js";
import { Modal } from "bootstrap/dist/js/bootstrap.bundle.min.js";

const display = document.getElementById("timer-display");
const startBtn = document.getElementById("timer-start");
const pauseBtn = document.getElementById("timer-pause");
const stopBtn = document.getElementById("timer-stop");
const statusMsg = document.getElementById("timer-status");

let elapsedMs = 0; // time from earlier runs (before a pause)
let startedAt = null; // Date.now() of the current run, null when not running
let tick = null;

const totalSeconds = () =>
  Math.floor((elapsedMs + (startedAt ? Date.now() - startedAt : 0)) / 1000);

function render() {
  const s = totalSeconds();
  display.textContent = `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
  startBtn.disabled = startedAt !== null;
  pauseBtn.disabled = startedAt === null;
  stopBtn.disabled = s === 0 && startedAt === null;
}

startBtn.addEventListener("click", () => {
  startedAt = Date.now();
  tick = setInterval(render, 250);
  statusMsg.textContent = "";
  render();
});

pauseBtn.addEventListener("click", () => {
  elapsedMs += Date.now() - startedAt;
  startedAt = null;
  clearInterval(tick);
  render();
});

stopBtn.addEventListener("click", () => {
  const seconds = totalSeconds();
  clearInterval(tick);
  elapsedMs = 0;
  startedAt = null;
  render();
  document.dispatchEvent(
    new CustomEvent("puzzle-solved", {
      detail: {
        puzzle: "sudoku",
        // difficulty is picked on sudokuDifficulty.html; sudoku.js records the
        // one in play for this board.
        difficulty: getCurrentPuzzle()?.difficulty ?? "medium",
        seconds,
      },
    }),
  );
});

document.addEventListener("puzzle-solved", async (event) => {
  const { puzzle, difficulty, seconds } = event.detail;
  const user = auth.currentUser;
  if (!user) {
    statusMsg.textContent = "Log in to save your time.";
    return;
  }
  const compareEl = document.getElementById("solve-compare");
  compareEl.textContent = "";
  try {
    // Read the previous same-difficulty session before saving this one.
    // Sorted in JS so Firestore doesn't need a composite index.
    const sessionsRef = collection(db, "users", user.uid, "sessions");
    // Only finished sessions count: started ones have no time to compare with.
    const prev = (await getDocs(query(sessionsRef, where("difficulty", "==", difficulty)))).docs
      .map((d) => d.data())
      .filter((s) => s.solvedAt && typeof s.seconds === "number")
      .sort((a, b) => (b.solvedAt?.toMillis() ?? 0) - (a.solvedAt?.toMillis() ?? 0))[0];
    const time = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
    const diff = prev ? prev.seconds - seconds : 0;
    compareEl.textContent = !prev
      ? `${time} - first time on ${difficulty}`
      : diff === 0
        ? `${time} - same as last time`
        : `${time} - ${Math.abs(diff)} s ${diff > 0 ? "faster" : "slower"} than last time!`;

    // sudoku.js / difficultyPicker.js already created a session when the puzzle
    // started: finish that one. If there isn't one (logged-out start, or this
    // session was already finished and is being replayed) save a new session,
    // with the board so puzzleHistory.html can reopen it.
    const board = getCurrentPuzzle();
    if (board?.sessionId && !board.sessionDone) {
      await updateDoc(doc(sessionsRef, board.sessionId), {
        seconds,
        solvedAt: serverTimestamp(),
      });
      board.sessionDone = true;
    } else {
      await addDoc(sessionsRef, {
        puzzle,
        difficulty,
        seconds,
        solvedAt: serverTimestamp(),
        ...(board && {
          givens: board.givens,
          solution: board.solution,
          puzzleCode: board.puzzleCode,
        }),
      });
    }
    const userRef = doc(db, "users", user.uid);
    const data = (await getDoc(userRef)).data() || {};
    const streak = nextStreak(data);
    // merge: works even if the user doc is missing these fields (or missing entirely)
    await setDoc(
      userRef,
      {
        totalPuzzleSeconds: increment(seconds),
        streak,
        bestStreak: Math.max(streak, data.bestStreak || 0),
        lastPlayedDate: dateKey(),
      },
      { merge: true },
    );
    statusMsg.textContent = `Saved ${seconds}s. Nice work!`;
  } catch (error) {
    console.error("Error saving puzzle time:", error);
    statusMsg.textContent = "Couldn't save your time (check your connection or Firestore rules).";
  }
});

// Encouraging message after every puzzle; works logged out too.
document.addEventListener("puzzle-solved", async () => {
  let text = "Nice work! That's time well spent off the feed.";
  try {
    const snap = await getDocs(collection(db, "messages"));
    if (!snap.empty) text = snap.docs[Math.floor(Math.random() * snap.size)].data().text || text;
  } catch (error) {
    console.error("Error loading messages:", error);
  }
  document.getElementById("motivation-message").textContent = text;
  Modal.getOrCreateInstance("#motivation-modal").show();
});

render();
