// src/sudokuGenerator.js
// Pure sudoku helpers (no DOM, no Firebase) so both sudoku.js (playing) and
// main.js (seeding the daily puzzle) can share them.
//
// Boards are stored in Firestore as 81-character strings, row by row, with
// "0" for a blank cell. Firestore rejects nested arrays, so a 9x9 array can't
// be saved as-is; a string is compact and easy to validate in firestore.rules.
//   puzzles/{code}.givens / .solution
//   users/{uid}/sessions/{id}.givens / .solution / .puzzleCode

export const SUDOKU_GRID_WIDTH = 9;
export const SUDOKU_GRID_HEIGHT = 9;

const REMOVAL_FRACTION = {
    easy: 0.3,
    medium: 0.5,
    hard: 0.7,
};

// "easy" | "medium" | "hard" (case-insensitive), or null for anything else.
export function normalizeDifficulty(value) {
    const level = typeof value === "string" ? value.toLowerCase() : "";
    return Object.hasOwn(REMOVAL_FRACTION, level) ? level : null;
}

const isValidPlacement = (board, row, col, num) => {
    // Check row
    for (let j = 0; j < SUDOKU_GRID_WIDTH; j++) {
        if (board[row][j] === num) return false;
    }

    // Check column
    for (let i = 0; i < SUDOKU_GRID_HEIGHT; i++) {
        if (board[i][col] === num) return false;
    }

    // Check subgrid
    const boxWidth = Math.sqrt(SUDOKU_GRID_WIDTH);
    const boxHeight = Math.sqrt(SUDOKU_GRID_HEIGHT);

    const boxRow = Math.floor(row / boxHeight) * boxHeight;
    const boxCol = Math.floor(col / boxWidth) * boxWidth;

    for (let i = boxRow; i < boxRow + boxHeight; i++) {
        for (let j = boxCol; j < boxCol + boxWidth; j++) {
            if (board[i][j] === num) return false;
        }
    }

    return true;
};

export const countSolutions = (board, limit = 2) => {
    const findEmptyCell = () => {
        for (let i = 0; i < SUDOKU_GRID_HEIGHT; i++) {
            for (let j = 0; j < SUDOKU_GRID_WIDTH; j++) {
                if (board[i][j] === "") {
                    return [i, j];
                }
            }
        }

        return null;
    };

    const emptyCell = findEmptyCell();

    if (!emptyCell) return 1;

    const [row, col] = emptyCell;
    let count = 0;

    for (let num = 1; num <= SUDOKU_GRID_WIDTH; num++) {
        if (isValidPlacement(board, row, col, num)) {
            const nextBoard = board.map((r) => [...r]);

            nextBoard[row][col] = num;

            count += countSolutions(nextBoard, limit - count);

            if (count >= limit) return count;
        }
    }

    return count;
};

const shuffle = (array, random = Math.random) =>
    array.reduce(
        (result, _, i) => {
            const j = i + Math.floor(random() * (array.length - i));

            const temp = result[i];
            result[i] = result[j];
            result[j] = temp;

            return result;
        },
        [...array],
    );

export const generatePuzzle = (
    board,
    difficulty = "medium",
    random = Math.random,
) => {
    if (!Object.hasOwn(REMOVAL_FRACTION, difficulty)) {
        throw new Error("Invalid difficulty");
    }

    if (countSolutions(board) !== 1) {
        throw new Error("Input board must have exactly one solution");
    }

    const puzzle = board.map((row) => [...row]);

    const cells = Array.from(
        { length: SUDOKU_GRID_WIDTH * SUDOKU_GRID_HEIGHT },
        (_, index) => [
            Math.floor(index / SUDOKU_GRID_WIDTH),
            index % SUDOKU_GRID_WIDTH,
        ],
    );

    const shuffledCells = shuffle(cells, random);

    const targetRemovals = Math.floor(cells.length * REMOVAL_FRACTION[difficulty]);

    let removed = 0;

    for (const [row, col] of shuffledCells) {
        if (removed >= targetRemovals) break;

        const originalValue = puzzle[row][col];

        puzzle[row][col] = "";

        if (countSolutions(puzzle) === 1) {
            removed++;
        } else {
            puzzle[row][col] = originalValue;
        }
    }

    return puzzle;
};

// A full, valid, solved grid built by shuffling a known-good pattern.
export function generateSudokuBoard() {
    const size = 9;
    const board = [];

    // Shuffle an array randomly
    const shuffleInPlace = (array) => {
        for (let i = array.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [array[i], array[j]] = [array[j], array[i]];
        }
        return array;
    };

    // Shuffle the digits 1–9
    const numbers = shuffleInPlace([1, 2, 3, 4, 5, 6, 7, 8, 9]);

    // Shuffle the order of the 3 row groups
    const rowGroups = shuffleInPlace([0, 1, 2]);

    // Shuffle the order of the 3 column groups
    const colGroups = shuffleInPlace([0, 1, 2]);

    const rows = [];
    const cols = [];

    for (const group of rowGroups) {
        for (const row of shuffleInPlace([0, 1, 2])) {
            rows.push(group * 3 + row);
        }
    }

    for (const group of colGroups) {
        for (const col of shuffleInPlace([0, 1, 2])) {
            cols.push(group * 3 + col);
        }
    }

    for (let r = 0; r < size; r++) {
        const currentRow = [];

        for (let c = 0; c < size; c++) {
            const pattern =
                (rows[r] * 3 + Math.floor(rows[r] / 3) + cols[c]) % 9;
            currentRow.push(numbers[pattern]);
        }

        board.push(currentRow);
    }

    return board;
}

// ---- Storage format -------------------------------------------------------

const ENCODED_GRID = /^[0-9]{81}$/;

export const isEncodedGrid = (value) =>
    typeof value === "string" && ENCODED_GRID.test(value);

// 9x9 array (blank = "") -> "530070000..." (blank = "0")
export const encodeGrid = (grid) =>
    grid
        .flat()
        .map((value) => (value === "" ? 0 : value))
        .join("");

// "530070000..." -> 9x9 array (blank = "")
export const decodeGrid = (encoded) =>
    Array.from({ length: SUDOKU_GRID_HEIGHT }, (_, row) =>
        Array.from({ length: SUDOKU_GRID_WIDTH }, (_, col) => {
            const digit = Number(encoded[row * SUDOKU_GRID_WIDTH + col]);
            return digit === 0 ? "" : digit;
        }),
    );

// Generate a brand-new board: { givens, solution } as encoded strings.
export function createBoard(difficulty) {
    const solved = generateSudokuBoard();
    const puzzle = generatePuzzle(solved, normalizeDifficulty(difficulty) ?? "medium");
    return { givens: encodeGrid(puzzle), solution: encodeGrid(solved) };
}

// Is this Firestore data (a puzzles doc or a session) safe to play?
// Both fields must be 81-digit strings, and the stored givens must agree with
// the stored solution.
export function isUsableBoard(data) {
    if (!isEncodedGrid(data?.givens) || !isEncodedGrid(data?.solution)) {
        return false;
    }

    // A real solution has no blanks, and a board with no givens at all has
    // many solutions, so neither is playable.
    if (data.solution.includes("0")) return false;
    if (!/[1-9]/.test(data.givens)) return false;

    // Every given must be the same digit the solution has in that cell.
    return [...data.givens].every(
        (digit, i) => digit === "0" || digit === data.solution[i],
    );
}
