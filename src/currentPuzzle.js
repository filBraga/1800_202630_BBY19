// src/currentPuzzle.js
// Tiny shared slot telling progress.js which board sudoku.js put on screen, so
// the saved session can carry the exact grid (givens/solution/puzzleCode).
// ES modules are singletons per page, so both scripts see the same variable.
//
// Shape: { givens, solution, difficulty,
//          puzzleCode  (daily doc id, or null),
//          sessionId   (users/{uid}/sessions doc for this play, or null),
//          sessionDone (that session already has solvedAt) }
let current = null;

export const setCurrentPuzzle = (puzzle) => {
    current = puzzle;
};

export const getCurrentPuzzle = () => current;
