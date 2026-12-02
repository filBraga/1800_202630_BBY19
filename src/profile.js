import { db } from "./firebaseConfig.js";
import { onAuthReady } from "./authentication.js";
import { doc, getDoc, updateDoc } from "firebase/firestore";
import { resolveTheme, setTheme } from "./theme.js";
import {
    collection,
    getDocs,
    query,
    where,
    documentId,
    setDoc,
    arrayUnion,
    arrayRemove,
} from "firebase/firestore";

// The fields we store in Firestore (email comes from Auth, not from here)
const fields = ["name", "country", "school", "bio"];
const DIFFICULTIES = ["easy", "medium", "hard"];
let currentUser = null;
let favourites = []; // used in Part 3

onAuthReady(async function (user) {
    if (!user) {
        location.href = "index.html";
    } else {
        currentUser = user;

        // 1. Read the document
        const userDoc = await getDoc(doc(db, "users", user.uid));
        const data = userDoc.data() || {};
        favourites = data.favourites || [];

        // 2. Header: avatar initial, name, email
        showHeader(data.name || user.displayName || user.email, user.email);

        // 3. Pre-populate each input (empty string if the field doesn't exist yet)
        fields.forEach((field) => {
            document.getElementById(field + "Input").value = data[field] || "";
        });
        // 4. Notification settings (default to 6pm, matching the reminder sender)
        document.getElementById("notificationsEnabledInput").checked =
            data.notificationsEnabled === true;
        document.getElementById("reminderTimeInput").value =
            data.reminderTime || "18:00";

        // 5. Difficulty preference (same field the sudoku page's dropdown uses).
        // Stays disabled until now so a slow load can't clobber a new choice.
        const difficultyInput = document.getElementById("difficultyInput");
        if (DIFFICULTIES.includes(data.difficulty)) {
            difficultyInput.value = data.difficulty;
        }
        difficultyInput.disabled = false;

        // 5b. Appearance controls (also stay disabled until the saved values are in)
        const theme = resolveTheme(data);
        darkModeInput.checked = theme.darkMode;
        darkPaletteInput.value = theme.palette;
        darkModeInput.disabled = false;
        darkPaletteInput.disabled = false;

        // 6. NOW favourites is filled, so draw the cards
        displayFavourites();
    }
});

// Fill the header: first letter in the circle, name, email
function showHeader(name, email) {
    document.getElementById("avatar").textContent = name
        .charAt(0)
        .toUpperCase(); //Get the first letter of the name in uppercase (e.g. "elmo" → "E")
    document.getElementById("profileName").textContent = name;
    document.getElementById("profileEmail").textContent = email;
}
// ---- (1) What to do when Edit is clicked ----
function enableEdit() {
    fields.forEach(
        (field) => (document.getElementById(field + "Input").disabled = false),
    );
    document.getElementById("saveBtn").disabled = false;
    document.getElementById("nameInput").focus();
}

// ---- (2) Connect it to the button ----
document.getElementById("editBtn").addEventListener("click", enableEdit);

// ---- (1) What to do when the profile form is submitted ----
async function saveProfile(event) {
    event.preventDefault();

    // Build an object from the inputs: { name: "...", country: "...", school: "...", bio: "..." }
    const updates = {};
    fields.forEach((field) => {
        updates[field] = document.getElementById(field + "Input").value;
    });

    try {
        await updateDoc(doc(db, "users", currentUser.uid), updates);

        // Lock the form again, refresh the header, show a confirmation
        fields.forEach(
            (field) =>
                (document.getElementById(field + "Input").disabled = true),
        );
        document.getElementById("saveBtn").disabled = true;
        showHeader(updates.name, currentUser.email);
        const alertBox = document.getElementById("profileAlert");
        alertBox.textContent = "Profile saved!";
        alertBox.classList.remove("d-none");
    } catch (error) {
        alert(
            `Error saving profile:\n${error.code || ""}\n${error.message || error}`,
        );
    }
}

// ---- (2) Connect it to the form ----
document.getElementById("profileForm").addEventListener("submit", saveProfile);

// Bootstrap badge colour for each difficulty (same mapping as main.js)
const DIFFICULTY_BADGE = {
    easy: "text-bg-success",
    medium: "text-bg-warning",
    hard: "text-bg-danger",
};

// ------------------------------------------------------------
// Display Favourite Puzzles
// Retrieves the current user's favourite puzzles from Firestore
// and displays them as cards using the puzzle card template.
// If there are no favourites, displays a message instead.
// ------------------------------------------------------------
async function displayFavourites() {
    const container = document.getElementById("puzzles-go-here");
    const cardTemplate = document.getElementById("puzzleCardTemplate");

    if (favourites.length === 0) {
        container.innerHTML =
            "<p class='text-muted'>You haven't favourited any puzzles yet. Go find some!</p>";
        return;
    }

    // Fetch exactly those puzzles in ONE query
    const q = query(
        collection(db, "puzzles"),
        where(documentId(), "in", favourites),
    );
    const querySnapshot = await getDocs(q);

    // Same card loop as main.js. The callback param is `docSnap` (not `doc`)
    // so it doesn't shadow the `doc()` function imported from firestore.
    querySnapshot.forEach((docSnap) => {
        const newcard = cardTemplate.content.cloneNode(true);
        const puzzle = docSnap.data();

        const level = (puzzle.difficulty || "easy").toLowerCase();

        newcard.querySelector(".card-title").textContent = puzzle.name;
        newcard.querySelector(".card-text").textContent = puzzle.details || "";

        const badge = newcard.querySelector(".card-difficulty");
        badge.textContent = puzzle.difficulty;
        badge.classList.add(DIFFICULTY_BADGE[level] || "text-bg-secondary");

        // sudoku.html / progress.js read ?difficulty= to tag the saved solve time
        newcard.querySelector(".play-btn").href =
            `sudoku.html?difficulty=${encodeURIComponent(level)}&docID=${docSnap.id}`;

        // setupHeart(newcard, docSnap.id); // re-enable once a heart button exists in the template

        container.appendChild(newcard);
    });
}

// ------------------------------------------------------------
// Set Up Favourite Heart
// Displays a filled heart if the hike is already a favourite.
// Adds a click event listener to add or remove the favourite.
// ------------------------------------------------------------

// function setupHeart(card, hikeID) {
//     const heart = card.querySelector(".fav-btn");
//     if (favourites.includes(hikeID)) {
//         heart.classList.replace("bi-heart", "bi-heart-fill");
//     }
//     heart.addEventListener("click", function () {
//         toggleFavourite(heart, hikeID);
//     });
// }

// ------------------------------------------------------------
// Toggle Favourite Hike
// Adds or removes a hike ID from the user's favourites in
// Firestore, then updates the heart icon to match.
// ------------------------------------------------------------

// async function toggleFavourite(heart, hikeID) {
//     const userRef = doc(db, "users", currentUser.uid);
//     if (heart.classList.contains("bi-heart-fill")) {
//         await setDoc(
//             userRef,
//             { favourites: arrayRemove(hikeID) },
//             { merge: true },
//         );
//         heart.classList.replace("bi-heart-fill", "bi-heart");
//     } else {
//         await setDoc(
//             userRef,
//             { favourites: arrayUnion(hikeID) },
//             { merge: true },
//         );
//         heart.classList.replace("bi-heart", "bi-heart-fill");
//     }
// }

// Saves the user's notification settings to Firestore: the on/off flag, the
// preferred reminder time ("HH:MM", 24-hour, as given by <input type="time">),
// and their time zone so the sender can work out when that time is for them.
// Returns true on success, false on failure.
async function saveReminderTime(timeString, enabled) {
    // waitForUser() only exists inside push-notification.js (and isn't exported),
    // but onAuthReady above already stores the signed-in user in `currentUser`.
    const user = currentUser;
    if (!user) return false;

    const settings = {
        notificationsEnabled: enabled,
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    };
    // Only overwrite the stored time when the user actually picked one.
    if (timeString) settings.reminderTime = timeString;

    try {
        await setDoc(doc(db, "users", user.uid), settings, { merge: true });
        return true;
    } catch (error) {
        console.error("Could not save reminder time:", error);
        return false;
    }
}

// Shows a Bootstrap alert in the Notifications card. type: success | warning | danger
function showNotificationAlert(message, type = "success") {
    const box = document.getElementById("notificationAlert");
    box.className = `alert alert-${type}`; // replaces d-none, so the alert becomes visible
    box.textContent = message;
}

// ---- What to do when the notifications form is submitted ----
async function saveNotificationSettings(event) {
    event.preventDefault();

    const toggle = document.getElementById("notificationsEnabledInput");
    const timeValue = document.getElementById("reminderTimeInput").value;
    const saveBtn = document.getElementById("saveNotificationsBtn");

    if (toggle.checked && !timeValue) {
        showNotificationAlert("Please pick a reminder time.", "warning");
        return;
    }

    saveBtn.disabled = true;
    try {
        if (toggle.checked) {
            // Turning ON requires the browser's permission and a device token
            const { requestPermissionAndGetToken } = await import("./push-notification.js");
            const token = await requestPermissionAndGetToken();
            if (!token) {
                toggle.checked = false;
                showNotificationAlert(
                    "Notifications are blocked or unsupported in this browser, so reminders are off.",
                    "warning",
                );
                return;
            }
        }

        const saved = await saveReminderTime(timeValue, toggle.checked);
        if (saved) {
            showNotificationAlert(
                toggle.checked
                    ? `Reminders on. We'll nudge you around ${timeValue}.`
                    : "Reminders turned off.",
            );
        } else {
            showNotificationAlert("Couldn't save your settings. Please try again.", "danger");
        }
    } finally {
        saveBtn.disabled = false;
    }
}

document
    .getElementById("notificationForm")
    .addEventListener("submit", saveNotificationSettings);

// ---- What to do when the difficulty form is submitted ----
// Saves to users/{uid}.difficulty, which main.js reads to pick the daily puzzle.
async function saveDifficulty(event) {
    event.preventDefault();

    const select = document.getElementById("difficultyInput");
    const saveBtn = document.getElementById("saveDifficultyBtn");
    const box = document.getElementById("difficultyAlert");

    if (!currentUser) return;

    saveBtn.disabled = true;
    try {
        await setDoc(
            doc(db, "users", currentUser.uid),
            { difficulty: select.value },
            { merge: true },
        );
        box.className = "alert alert-success";
        box.textContent = `Daily puzzle difficulty set to ${select.value}.`;
    } catch (error) {
        console.error("Could not save difficulty:", error);
        box.className = "alert alert-danger";
        box.textContent = "Couldn't save your difficulty. Please try again.";
    } finally {
        saveBtn.disabled = false;
    }
}

document
    .getElementById("difficultyForm")
    .addEventListener("submit", saveDifficulty);

// ---- Appearance: dark mode switch + colour theme ----
// Both controls apply the new look immediately (via setTheme) and save it to
// users/{uid}; theme.js keeps a local copy that every other page paints from.
const darkModeInput = document.getElementById("darkModeInput");
const darkPaletteInput = document.getElementById("darkPaletteInput");

async function saveAppearance() {
    const box = document.getElementById("themeAlert");
    try {
        await setTheme({
            darkMode: darkModeInput.checked,
            palette: darkPaletteInput.value,
        });
        box.className = "alert alert-success";
        box.textContent = darkModeInput.checked
            ? `Dark mode on (${darkPaletteInput.value}).`
            : "Dark mode off.";
    } catch (error) {
        console.error("Could not save theme:", error);
        box.className = "alert alert-danger";
        box.textContent =
            "Applied here, but couldn't save it to your account. Please try again.";
    }
}

darkModeInput.addEventListener("change", saveAppearance);
darkPaletteInput.addEventListener("change", saveAppearance);
