// src/progress.js
// Puzzle timer + saving solve time to Firestore.
// sudoku.js fires "board-ready" once the board is on screen (the timer starts)
// and "board-solved" when it matches the solution (the timer stops and fires
// "puzzle-solved"; the listener below saves it).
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
const statusMsg = document.getElementById("timer-status");

let startedAt = null; // Date.now() when the board appeared, null when not running
let finalSeconds = 0; // time shown after the puzzle is solved
let tick = null;

const totalSeconds = () =>
  startedAt ? Math.floor((Date.now() - startedAt) / 1000) : finalSeconds;

function render() {
  const s = totalSeconds();
  display.textContent = `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

// ---- Keeping the time of an unfinished puzzle --------------------------------
// Saved as `elapsedSeconds` on the session. `seconds` + `solvedAt` still mean
// "finished", so streak / social are unaffected; timeSpent.js reads both.
const SAVE_EVERY_MS = 15000;
const backupKey = (uid, sessionId) => `elapsed:${uid}:${sessionId}`;

// Time already spent on this puzzle. The localStorage copy covers a Firestore
// write that the browser cancelled because the page was closing.
function resumedSeconds() {
  const board = getCurrentPuzzle();
  if (!board?.sessionId || board.sessionDone) return 0;
  let backup = 0;
  const user = auth.currentUser;
  try {
    if (user) backup = Number(localStorage.getItem(backupKey(user.uid, board.sessionId))) || 0;
  } catch {
    // storage blocked: use the Firestore value
  }
  return Math.max(board.elapsedSeconds || 0, backup);
}

async function saveElapsed() {
  const board = getCurrentPuzzle();
  const user = auth.currentUser;
  if (startedAt === null || !user || !board?.sessionId || board.sessionDone) return;
  const elapsedSeconds = totalSeconds();
  try {
    localStorage.setItem(backupKey(user.uid, board.sessionId), elapsedSeconds);
  } catch {
    // storage blocked or full: Firestore is still tried below
  }
  try {
    await updateDoc(doc(db, "users", user.uid, "sessions", board.sessionId), {
      elapsedSeconds,
      elapsedAt: serverTimestamp(), // which day timeSpent.js counts it on
    });
  } catch (error) {
    console.error("Error saving elapsed time:", error);
  }
}

function startTimer() {
  startedAt = Date.now() - resumedSeconds() * 1000; // carry on where they left off
  tick = setInterval(render, 250);
  statusMsg.textContent = "";
  render();
}

function stopTimer() {
  if (startedAt === null) return; // already solved: don't save twice
  const seconds = totalSeconds();
  clearInterval(tick);
  finalSeconds = seconds;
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
}

// sudoku.js may have shown the board before this module loaded; it calls
// setCurrentPuzzle() right before drawing, so that means it's already up.
if (getCurrentPuzzle()) startTimer();
else document.addEventListener("board-ready", startTimer, { once: true });
document.addEventListener("board-solved", stopTimer);

// Save while playing and on the way out (saveElapsed does nothing once solved).
setInterval(saveElapsed, SAVE_EVERY_MS);
window.addEventListener("pagehide", saveElapsed);
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") saveElapsed();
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
