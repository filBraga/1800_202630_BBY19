import "bootstrap/dist/css/bootstrap.min.css";
import "bootstrap/dist/js/bootstrap.bundle.min.js";
import "./styles/index.css";
import "../styles/sudoku.css";

import { onAuthReady } from "./authentication.js";
import { auth, db } from "./firebaseConfig.js";
import { doc, getDoc, updateDoc, serverTimestamp } from "firebase/firestore";
import {
    createSession,
    readSession,
    saveProgress,
    takeStashedSession,
} from "./sessions.js";
import {
    createBoard,
    decodeGrid,
    generateSudokuBoard,
    isEncodedGrid,
    isUsableBoard,
    normalizeDifficulty,
} from "./sudokuGenerator.js";
import { getCurrentPuzzle, setCurrentPuzzle } from "./currentPuzzle.js";

const params = new URLSearchParams(window.location.search);
const sessionId = params.get("session"); // users/{uid}/sessions/{id} (history "Open")
const docID = params.get("docID"); // puzzles/{code} (the daily puzzle card)
const difficulty = normalizeDifficulty(params.get("difficulty"));

// A bare sudoku.html has no difficulty to play, so send the player to the picker.
const needsPicker = !sessionId && !docID && !difficulty;
if (needsPicker) window.location.replace("sudokuDifficulty.html");

// Resolves with the signed-in user (or null) once Firebase Auth has decided.
const waitForUser = () =>
    new Promise((resolve) => {
        let unsubscribe = null;
        unsubscribe = onAuthReady((user) => {
            unsubscribe?.();
            resolve(user);
        });
    });

// Which board do we play? Returns
//   { givens, solution, puzzleCode, difficulty, sessionId, sessionDone }.
//   1. ?session=  -> the exact board saved on that session (history "Open",
//                    or a puzzle just started from sudokuDifficulty.html)
//   2. ?docID=    -> the daily puzzle. Each user keeps ONE session per day,
//                    whose id is the daily doc's id, so their board stays the
//                    same however many times they come back. The first visit
//                    copies the shared board from puzzles/{docID}.
//   3. otherwise  -> a fresh random board, not stored anywhere
async function loadBoard() {
    if (sessionId) {
        // Just started from the picker: it handed us the board, no read needed.
        const stashed = takeStashedSession(sessionId);
        if (stashed) {
            return {
                givens: stashed.givens,
                solution: stashed.solution,
                puzzleCode: stashed.puzzleCode,
                difficulty: normalizeDifficulty(stashed.difficulty) ?? difficulty,
                sessionId,
                sessionDone: false,
            };
        }

        const user = await waitForUser();
        if (user) {
            const session = await readSession(user.uid, sessionId);
            if (isUsableBoard(session)) {
                return {
                    givens: session.givens,
                    solution: session.solution,
                    puzzleCode: session.puzzleCode ?? null,
                    difficulty: normalizeDifficulty(session.difficulty) ?? difficulty,
                    sessionId,
                    sessionDone: Boolean(session.solvedAt),
                    elapsedSeconds: session.elapsedSeconds,
                    progress: session.progress,
                    notes: session.notes,
                };
            }
        }
    }

    if (docID) {
        const user = await waitForUser();

        // Already played (or started) today's puzzle: same board again.
        if (user) {
            const own = await readSession(user.uid, docID);
            if (isUsableBoard(own)) {
                return {
                    givens: own.givens,
                    solution: own.solution,
                    puzzleCode: docID,
                    difficulty: normalizeDifficulty(own.difficulty) ?? difficulty,
                    sessionId: docID,
                    sessionDone: Boolean(own.solvedAt),
                    elapsedSeconds: own.elapsedSeconds,
                    progress: own.progress,
                    notes: own.notes,
                };
            }
        }

        const board = await loadSharedBoard(docID);
        const loaded = {
            givens: board.givens,
            solution: board.solution,
            puzzleCode: docID,
            difficulty: difficulty ?? normalizeDifficulty(board.difficulty),
            sessionId: null,
            sessionDone: false,
        };

        if (user) {
            try {
                await createSession(user.uid, loaded, docID);
                loaded.sessionId = docID;
            } catch (error) {
                console.error("Couldn't start a session for today's puzzle:", error);
            }
        }
        return loaded;
    }

    return {
        ...createBoard(difficulty),
        puzzleCode: null,
        difficulty,
        sessionId: null,
        sessionDone: false,
    };
}

// The shared board on puzzles/{code}. Older daily docs have no board yet; try
// to store one (the rules only allow this while the doc has no givens, so if
// another player got there first our write is denied and we read theirs).
// If it still can't be stored we use a local one; loadBoard() then pins it to
// this user's own session so it at least stays constant for them.
async function loadSharedBoard(code) {
    const ref = doc(db, "puzzles", code);
    const stored = (await getDoc(ref)).data();
    if (isUsableBoard(stored)) return stored;

    const fresh = createBoard(difficulty ?? normalizeDifficulty(stored?.difficulty));
    try {
        await updateDoc(ref, { ...fresh, last_updated: serverTimestamp() });
        return fresh;
    } catch (error) {
        const winner = (await getDoc(ref)).data();
        return isUsableBoard(winner) ? winner : fresh;
    }
}

let currentlySelected = null;

const drawGrid = (width, height) => {
    const boardValues = generateSudokuBoard();
    const board = document.getElementById("sudoku-board");

    board.style.gridTemplateColumns = `repeat(${width}, 1fr)`;

    for (let i = 0; i < width * height; i++) {
        const row = Math.floor(i / width);
        const col = i % width;
        const box = document.createElement("div");

        box.textContent = boardValues[row][col];
        box.classList.add(
            "d-flex",
            "justify-content-center",
            "align-items-center",
            "border",
            "border-dark",
            "border-2",
        );
        box.style.userSelect = "none";
        box.addEventListener("click", (event) => {
            const boxClicked = event.currentTarget;

            if (currentlySelected === null) {
                currentlySelected = boxClicked;
                currentlySelected.style.background = "yellow";
                return;
            }

            if (currentlySelected === boxClicked) {
                currentlySelected.style.background = "white";
                return;
            }

            currentlySelected.style.background = "white";
            currentlySelected = boxClicked;
            currentlySelected.style.background = "yellow";
        });

        board.appendChild(box);
    }
};

//drawGrid(9, 9);

let candidateMode = false;
let selectedCell = null;

const board = document.getElementById("board");
const numberButtons = document.getElementById("numbers");

// Store the state of all 81 cells
const cells = [];

// ---- Saving progress to users/{uid}/sessions/{id} ---------------------------

// 81-char string, row by row: the player's number, or "0" for an empty cell.
const encodeProgress = () => cells.map((cell) => cell.value ?? 0).join("");

// Flat array of 81 ints. Bit (n-1) set means pencil mark n is on in that cell.
const encodeNotes = () =>
    cells.map((cell) =>
        [...cell.candidates].reduce((mask, n) => mask | (1 << (n - 1)), 0),
    );

// Put previously saved entries back on the board. Ignores anything malformed,
// and never touches givens.
function restoreSaved(saved) {
    if (!isEncodedGrid(saved?.progress)) return;

    cells.forEach((cell, i) => {
        if (cell.given) return;

        const digit = Number(saved.progress[i]);
        cell.value = digit === 0 ? null : digit;

        const mask = Array.isArray(saved.notes) ? saved.notes[i] : 0;
        if (cell.value === null && Number.isInteger(mask)) {
            for (let n = 1; n <= 9; n++) {
                if (mask & (1 << (n - 1))) cell.candidates.add(n);
            }
        }

        renderCell(cell);
    });
}

// Write the current board to Firestore. No-ops when there's nobody to save
// for (logged out, no session) or the puzzle is already finished.
async function flushSave() {
    const puzzle = getCurrentPuzzle();
    const user = auth.currentUser;
    if (!user || !puzzle?.sessionId || puzzle.sessionDone) return;

    try {
        await saveProgress(user.uid, puzzle.sessionId, {
            progress: encodeProgress(),
            notes: encodeNotes(),
        });
    } catch (error) {
        console.error("Couldn't save puzzle progress:", error);
    }
}

// Called after every change to a cell (number, pencil mark, or erase).
function scheduleSave() {
    // Write straight away on every change.
    flushSave();
}

function buildBoard(boardPuzzle, saved) {
    for (let i = 0; i < 81; i++) {
        const given = boardPuzzle[Math.floor(i / 9)][i % 9];

        const cell = document.createElement("div");
        cell.classList.add("cell");

        const actualNumber = document.createElement("span");
        actualNumber.classList.add("actual-number");
        actualNumber.innerText = given;

        const candidatesContainer = document.createElement("div");
        candidatesContainer.classList.add("candidates");

        const candidateElements = [];

        // Create 9 candidate positions
        for (let n = 1; n <= 9; n++) {
            const candidate = document.createElement("span");
            candidatesContainer.appendChild(candidate);
            candidateElements.push(candidate);
        }

        cell.appendChild(actualNumber);
        cell.appendChild(candidatesContainer);

        // Data for this cell. Givens are locked in: they carry their number as
        // `value` so the board can be checked against the stored solution.
        const cellData = {
            element: cell,
            given: given !== "",
            value: given !== "" ? given : null,
            candidates: new Set(),
            actualElement: actualNumber,
            candidateElements: candidateElements,
        };

        cells.push(cellData);

        // Select cell
        cell.addEventListener("click", () => {
            selectCell(cellData);
        });

        board.appendChild(cell);
    }

    restoreSaved(saved);
}

async function init() {
    if (needsPicker) return;

    let loaded;
    try {
        loaded = await loadBoard();
    } catch (error) {
        // Offline or blocked by rules: still let them play a random board.
        console.error("Couldn't load the stored puzzle, using a random one:", error);
        loaded = {
            ...createBoard(difficulty),
            puzzleCode: null,
            difficulty,
            sessionId: null,
            sessionDone: false,
        };
    }

    setCurrentPuzzle(loaded);
    buildBoard(decodeGrid(loaded.givens), loaded);

    // Board is on screen: progress.js starts the timer.
    document.dispatchEvent(new CustomEvent("board-ready"));
}

init();

// Select a cell
function selectCell(cellData) {
    if (selectedCell) {
        selectedCell.element.classList.remove("selected");
    }

    selectedCell = cellData;

    selectedCell.element.classList.add("selected");
}

// Enter a number
function enterNumber(number) {
    if (!selectedCell || selectedCell.given) return;

    if (candidateMode) {
        toggleCandidate(selectedCell, number);
    } else {
        setCellValue(selectedCell, number);
    }
}

// Toggle candidate number
function toggleCandidate(cell, number) {
    // Don't add candidates to filled cells
    if (cell.value !== null) return;

    if (cell.candidates.has(number)) {
        cell.candidates.delete(number);
    } else {
        cell.candidates.add(number);
    }

    renderCell(cell);
    scheduleSave();
}

// Set actual number
function setCellValue(cell, number) {
    cell.value = number;

    // Clear candidates
    cell.candidates.clear();

    renderCell(cell);
    scheduleSave();

    // The last empty cell was just filled: check the whole board.
    if (cells.every((c) => c.value !== null)) validate();
}

// Compare the player's board with the solved board (boardNumbers).
// Marks wrong cells red, and on success tells progress.js to stop the timer.
function validate() {
    const puzzle = getCurrentPuzzle();
    if (!puzzle?.solution) return false;

    const boardNumbers = decodeGrid(puzzle.solution);
    let correct = true;

    cells.forEach((cell, i) => {
        const expected = boardNumbers[Math.floor(i / 9)][i % 9];
        const wrong = cell.value !== null && cell.value !== expected;
        cell.element.classList.toggle("wrong", wrong);
        if (cell.value !== expected) correct = false;
    });

    const status = document.getElementById("timer-status");
    if (correct) {
        status.textContent = "Solved! Well done.";
        document.dispatchEvent(new CustomEvent("board-solved"));
    } else {
        const full = cells.every((c) => c.value !== null);
        status.textContent = full
            ? "Not quite, check the red cells."
            : "No mistakes so far, keep going!";
    }
    return correct;
}

document.getElementById("validate-button").addEventListener("click", validate);

// Erase cell
function eraseCell(cell) {
    cell.value = null;
    cell.candidates.clear();
    cell.element.classList.remove("wrong");

    renderCell(cell);
    scheduleSave();
}

// Update cell appearance
function renderCell(cell) {
    cell.actualElement.textContent = cell.value !== null ? cell.value : "";

    cell.candidateElements.forEach((element, index) => {
        const number = index + 1;

        element.textContent = cell.candidates.has(number) ? number : "";
    });
}

// Create number buttons
for (let n = 1; n <= 9; n++) {
    const button = document.createElement("button");

    button.textContent = n;
    button.dataset.number = n;
    button.classList.add("number-button");

    button.addEventListener("click", () => {
        enterNumber(n);
    });

    numberButtons.appendChild(button);
}

// Mode controls
const normalButton = document.getElementById("normal-button");
const pencilButton = document.getElementById("pencil-button");
const eraseButton = document.getElementById("erase-button");

normalButton.addEventListener("click", () => {
    candidateMode = false;

    normalButton.classList.add("active");
    pencilButton.classList.remove("active");
});

pencilButton.addEventListener("click", () => {
    candidateMode = true;

    pencilButton.classList.add("active");
    normalButton.classList.remove("active");
});

eraseButton.addEventListener("click", () => {
    if (!selectedCell || selectedCell.given) return;

    eraseCell(selectedCell);
});

// Keyboard input
document.addEventListener("keydown", (event) => {
    if (!selectedCell) return;

    if (event.key >= "1" && event.key <= "9") {
        enterNumber(Number(event.key));
    }

    if (event.key === "Backspace" || event.key === "Delete") {
        if (!selectedCell.given) eraseCell(selectedCell);
    }

    if (event.key === "Escape") {
        if (selectedCell) {
            selectedCell.element.classList.remove("selected");
            selectedCell = null;
        }
    }
});
