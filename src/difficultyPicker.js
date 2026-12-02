// src/difficultyPicker.js
// Used only by sudokuDifficulty.html: choose a difficulty, remember it on the
// user's profile, create a session for the new puzzle (so it shows up in
// puzzleHistory.html), then open it at sudoku.html?difficulty=<level>&session=<id>.
// (The change listener below used to live in progress.js, back when the select
// was on the sudoku page.)
import { auth, db } from "./firebaseConfig.js";
import { doc, setDoc } from "firebase/firestore";
import { createBoard, normalizeDifficulty } from "./sudokuGenerator.js";
import { createSession, stashNewSession } from "./sessions.js";

const difficultySelect = document.getElementById("difficulty-select");
const confirmBtn = document.getElementById("submit-difficulty");
const statusMsg = document.getElementById("difficulty-status");

// Saves the choice to users/{uid}.difficulty (main.js uses it to pick the daily
// puzzle). Resolves true if saved, false if logged out or the write failed.
async function saveDifficulty() {
  await auth.authStateReady(); // currentUser is null until Auth has decided
  const user = auth.currentUser;
  if (!user) {
    statusMsg.textContent = "Log in to save your difficulty.";
    return false;
  }
  try {
    await setDoc(
      doc(db, "users", user.uid),
      { difficulty: difficultySelect.value },
      { merge: true },
    );
    statusMsg.textContent = "";
    return true;
  } catch (error) {
    console.error("Error saving difficulty:", error);
    statusMsg.textContent = "Couldn't save your difficulty (check your connection or Firestore rules).";
    return false;
  }
}

difficultySelect.addEventListener("change", saveDifficulty);

confirmBtn.addEventListener("click", async () => {
  const level = normalizeDifficulty(difficultySelect.value);
  if (!level) return;
  confirmBtn.disabled = true;

  // Wait for every write so leaving the page can't cancel it. A failure
  // shouldn't stop them from playing, so we navigate either way.
  await saveDifficulty();

  let url = `sudoku.html?difficulty=${encodeURIComponent(level)}`;
  const user = auth.currentUser;
  if (user) {
    try {
      const board = { ...createBoard(level), puzzleCode: null, difficulty: level };
      const sessionId = await createSession(user.uid, board);
      stashNewSession(sessionId, board); // lets sudoku.js skip re-reading it
      url += `&session=${encodeURIComponent(sessionId)}`;
    } catch (error) {
      console.error("Error creating puzzle session:", error);
      statusMsg.textContent = "Couldn't save this puzzle to your history.";
    }
  }
  window.location.href = url;
});
