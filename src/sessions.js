// src/sessions.js
// users/{uid}/sessions helpers shared by the difficulty picker and sudoku.js.
//
// A session is created when a puzzle is STARTED (so puzzleHistory.html can list
// and reopen it) and gets `seconds` + `solvedAt` when it's finished
// (progress.js). Sessions without `solvedAt` show up as "Started" in history and
// are ignored by streak / time-spent / social, which filter on solvedAt.
import { db } from "./firebaseConfig.js";
import {
    collection,
    addDoc,
    doc,
    getDoc,
    setDoc,
    updateDoc,
    serverTimestamp,
} from "firebase/firestore";
import { isUsableBoard } from "./sudokuGenerator.js";

export const sessionRef = (uid, id) => doc(db, "users", uid, "sessions", id);

// board: { difficulty, givens, solution, puzzleCode }
// With `id`, the session has that exact doc id (used for the daily puzzle so a
// user gets one session per day, not one per page load). Without it, Firestore
// picks a random id. Returns the id.
export async function createSession(uid, board, id = null) {
    const data = {
        puzzle: "sudoku",
        difficulty: board.difficulty,
        givens: board.givens,
        solution: board.solution,
        puzzleCode: board.puzzleCode ?? null,
        startedAt: serverTimestamp(),
    };
    if (id) {
        await setDoc(sessionRef(uid, id), data);
        return id;
    }
    return (await addDoc(collection(db, "users", uid, "sessions"), data)).id;
}

// Save what the player has filled in so far, so "Open" in history resumes it.
//   progress: 81-char string, row by row, "0" = empty (same format as givens)
//   notes:    flat array of 81 ints; bit (n-1) set = pencil mark n in that cell
// (Firestore rejects nested arrays, hence the flat shapes.)
export async function saveProgress(uid, id, { progress, notes }) {
    await updateDoc(sessionRef(uid, id), {
        progress,
        notes,
        lastSavedAt: serverTimestamp(),
    });
}

// Hand-off for a puzzle that was JUST started: the picker already has the board
// in memory and has just written it, so sudoku.js can use it instead of paying
// for a Firestore round trip (the first request on a page also has to open the
// connection, ~300ms). The board never changes after creation, so it can't be
// stale. sessionStorage is per-tab and the entry is removed on first use, so a
// refresh (or a replay after solving) goes back to reading the real session.
const HANDOFF_KEY = "justStartedSession";

export function stashNewSession(id, board) {
    try {
        sessionStorage.setItem(
            HANDOFF_KEY,
            JSON.stringify({
                id,
                givens: board.givens,
                solution: board.solution,
                difficulty: board.difficulty,
                puzzleCode: board.puzzleCode ?? null,
            }),
        );
    } catch {
        // storage blocked or full: sudoku.js just reads the session instead
    }
}

// The stashed board if it belongs to session `id` and is usable, else null.
export function takeStashedSession(id) {
    try {
        const raw = sessionStorage.getItem(HANDOFF_KEY);
        sessionStorage.removeItem(HANDOFF_KEY);
        const stashed = JSON.parse(raw);
        return stashed?.id === id && isUsableBoard(stashed) ? stashed : null;
    } catch {
        return null;
    }
}

// The session's data, or undefined if it doesn't exist.
export async function readSession(uid, id) {
    return (await getDoc(sessionRef(uid, id))).data();
}
