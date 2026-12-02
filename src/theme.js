// src/theme.js
// Dark mode, applied globally. Loaded by <site-navbar> (src/components/siteNavbar.js),
// so every logged-in page gets it without touching each HTML file.
//
// Firestore: users/{uid} holds  darkMode (boolean)  and  darkPalette ("midnight" | "ember").
// localStorage keeps a copy ({ darkMode, palette, uid }) that every page paints from, so
// moving between pages costs NO Firestore reads. Firestore stays the source of truth and
// the copy is refreshed from it only when:
//   - the user lands on main.html (the page they arrive on after logging in), or
//   - there is no copy for the signed-in user yet (first visit, new browser, other account).
// When the user changes the theme themselves, setTheme() updates the copy and Firestore.
import "./styles/dark-theme.css";
import { auth, db } from "./firebaseConfig.js";
import { onAuthReady } from "./authentication.js";
import { doc, getDoc, setDoc } from "firebase/firestore";

export const PALETTES = ["midnight", "ember"];
const CACHE_KEY = "theme";

// Set once the user flips a control, so a slow Firestore read can't undo their choice.
let userHasChosen = false;

// What to do for someone who has never picked a mode (no darkMode saved yet).
function defaultDarkMode() {
    return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

// Turn a users/{uid} document into a full theme, filling gaps with defaults.
export function resolveTheme(data = {}) {
    return {
        darkMode:
            typeof data.darkMode === "boolean"
                ? data.darkMode
                : defaultDarkMode(),
        palette: PALETTES.includes(data.darkPalette)
            ? data.darkPalette
            : PALETTES[0],
    };
}

// Paint the page. Bootstrap handles data-bs-theme; dark-theme.css handles the palette.
export function applyTheme({ darkMode, palette }) {
    const root = document.documentElement;
    root.setAttribute("data-bs-theme", darkMode ? "dark" : "light");
    root.setAttribute("data-dark-palette", palette);
}

function readCache() {
    try {
        return JSON.parse(localStorage.getItem(CACHE_KEY));
    } catch {
        return null; // corrupt cache: treated as "no cache"
    }
}

// uid says whose theme this is, so a different account on the same browser
// doesn't inherit it.
function writeCache({ darkMode, palette }, uid) {
    try {
        localStorage.setItem(
            CACHE_KEY,
            JSON.stringify({ darkMode, palette, uid }),
        );
    } catch {
        // private mode / storage full: the cache is only an optimisation
    }
}

const onMainPage = () => window.location.pathname.endsWith("main.html");

// Apply a user's choice immediately, update the cache so every other page picks
// it up without reading Firestore, then save it to Firestore.
// Rejects if the save fails (the page and cache keep the new look either way).
export async function setTheme(theme) {
    userHasChosen = true;
    applyTheme(theme);
    const user = auth.currentUser;
    if (!user) throw new Error("Not signed in");
    writeCache(theme, user.uid);
    await setDoc(
        doc(db, "users", user.uid),
        { darkMode: theme.darkMode, darkPalette: theme.palette },
        { merge: true },
    );
}

// 1) Instant: paint from the cached copy, if any. This is all most pages do.
const cached = readCache();
if (cached) {
    applyTheme(
        resolveTheme({ darkMode: cached.darkMode, darkPalette: cached.palette }),
    );
}

// 2) Authoritative: read Firestore only when the cache can't be trusted
//    (none for this user) or main.html is loading (refresh it once on arrival).
onAuthReady(async (user) => {
    if (!user) return;
    const cacheIsForThisUser = readCache()?.uid === user.uid;
    if (cacheIsForThisUser && !onMainPage()) return;

    try {
        const data = (await getDoc(doc(db, "users", user.uid))).data() || {};
        if (userHasChosen) return; // their own choice beats a slow read
        const theme = resolveTheme(data);
        applyTheme(theme);
        writeCache(theme, user.uid);
    } catch (error) {
        console.error("Error loading theme:", error);
    }
});
