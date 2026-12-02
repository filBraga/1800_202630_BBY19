// mainv2.js
// "View your old puzzles!" section: lists the signed-in user's completed and
// started puzzles from Firestore (users/{uid}/sessions).
//
// A session is "completed" when it has a `solvedAt` timestamp (this is what
// src/progress.js writes when a puzzle is finished). Anything without one
// is treated as "started". An explicit `status` field wins if it's present.
import { onAuthReady } from "/src/authentication.js";
import { db } from "/src/firebaseConfig.js";
import { collection, getDocs } from "firebase/firestore";

const DIFFICULTY_BADGE = {
    easy: "text-bg-success",
    medium: "text-bg-warning",
    hard: "text-bg-danger",
};

function getStatus(session) {
    if (session.status) return session.status;
    return session.solvedAt ? "completed" : "started";
}

// A daily puzzle's session stores the code of the shared puzzles/{code} doc.
// Generated puzzles (from the difficulty picker) and older sessions have none.
const isDaily = (session) => Boolean(session.puzzleCode);

// Firestore Timestamp -> JS Date (or null if the field is missing/pending).
function toDate(timestamp) {
    return timestamp?.toDate ? timestamp.toDate() : null;
}

function formatSeconds(seconds) {
    const m = String(Math.floor(seconds / 60)).padStart(2, "0");
    const s = String(seconds % 60).padStart(2, "0");
    return `${m}:${s}`;
}

// The date a session is listed under (and shows in its row): when it was
// solved, otherwise when it was started. 0 if neither has resolved yet.
const sessionTime = (session) =>
    (toDate(session.solvedAt) || toDate(session.startedAt))?.getTime() ?? 0;

// Used by Array.sort: newest first.
const compareNewestFirst = (a, b) => sessionTime(b) - sessionTime(a);

// Sections shown on the page, in order. Sessions whose difficulty isn't one
// of these (older docs) go in a final "Other" section.
const LEVELS = ["easy", "medium", "hard"];

// -> [{ label, sessions }] for each non-empty section, newest first inside.
function groupByDifficulty(sessions) {
    const groups = Object.fromEntries([...LEVELS, "other"].map((l) => [l, []]));

    for (const session of sessions) {
        const level = (session.difficulty || "").toLowerCase();
        groups[LEVELS.includes(level) ? level : "other"].push(session);
    }

    return Object.entries(groups)
        .filter(([, list]) => list.length > 0)
        .map(([level, list]) => ({
            label: level.charAt(0).toUpperCase() + level.slice(1),
            sessions: list.sort(compareNewestFirst),
        }));
}

// One section: a heading plus a list-group of that difficulty's rows.
function buildSection({ label, sessions }) {
    const section = document.createElement("section");
    section.className = "mb-4";

    const heading = document.createElement("h3");
    heading.className = "h5 mt-3";
    heading.textContent = `${label} (${sessions.length})`;

    const list = document.createElement("div");
    list.className = "list-group";
    sessions.forEach((session) => list.appendChild(buildRow(session)));

    section.append(heading, list);
    return section;
}

function buildRow(session) {
    const status = getStatus(session);
    const level = (session.difficulty || "").toLowerCase();

    const row = document.createElement("div");
    row.className =
        "list-group-item d-flex justify-content-between align-items-center";

    const info = document.createElement("div");
    const title = document.createElement("div");
    title.className = "fw-semibold";
    const puzzleName = session.puzzle || "puzzle";
    title.textContent = puzzleName.charAt(0).toUpperCase() + puzzleName.slice(1);

    if (level) {
        const badge = document.createElement("span");
        badge.className = `badge ms-2 ${DIFFICULTY_BADGE[level] || "text-bg-secondary"}`;
        badge.textContent = level.charAt(0).toUpperCase() + level.slice(1);
        title.appendChild(badge);
    }

    // Daily puzzles carry the shared puzzles/{code} id; generated ones don't.
    const kind = document.createElement("span");
    kind.className = `badge ms-2 ${
        isDaily(session) ? "text-bg-primary" : "text-bg-light border"
    }`;
    kind.textContent = isDaily(session) ? "Daily" : "Generated";
    title.appendChild(kind);

    const detail = document.createElement("small");
    detail.className = "text-body-secondary";
    const when = toDate(session.solvedAt) || toDate(session.startedAt);
    const parts = [];
    if (when) parts.push(when.toLocaleDateString());
    if (status === "completed" && typeof session.seconds === "number") {
        parts.push(`Solved in ${formatSeconds(session.seconds)}`);
    }
    detail.textContent = parts.join(" · ");

    info.append(title, detail);

    const statusBadge = document.createElement("span");
    statusBadge.className = `badge rounded-pill ${
        status === "completed" ? "text-bg-success" : "text-bg-secondary"
    }`;
    statusBadge.textContent = status === "completed" ? "Completed" : "Started";

    // Same query-string convention as the daily card in src/main.js.
    // `session` is the Firestore doc ID of this entry under users/{uid}/sessions.
    const openBtn = document.createElement("a");
    openBtn.className = "btn btn-sm btn-primary";
    openBtn.textContent = status === "completed" ? "Open" : "Continue";
    openBtn.href =
        `sudoku.html?difficulty=${encodeURIComponent(level || "easy")}` +
        `&session=${encodeURIComponent(session.id)}`;

    const actions = document.createElement("div");
    actions.className = "d-flex align-items-center gap-2";
    actions.append(statusBadge, openBtn);

    row.append(info, actions);
    return row;
}

// Fetch this user's sessions and render them into #old-puzzles-go-here.
async function displayOldPuzzles(uid) {
    const container = document.getElementById("old-puzzles-go-here");
    if (!container) return;

    try {
        const snap = await getDocs(collection(db, "users", uid, "sessions"));
        container.replaceChildren();

        if (snap.empty) {
            container.textContent =
                "No puzzles yet. Play today's puzzle to get started!";
            return;
        }

        const sessions = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        groupByDifficulty(sessions).forEach((group) =>
            container.appendChild(buildSection(group)),
        );
    } catch (error) {
        console.error("Error loading old puzzles: ", error);
        container.textContent = "Couldn't load your puzzles. Please try again.";
    }
}

onAuthReady((user) => {
    if (!user) return; // main.js already redirects logged-out users
    displayOldPuzzles(user.uid);
});
