# Stop Doom

## Overview

Stop Doom is a web app made by BCIT students to help people reduce their doomscrolling. Instead of scrolling through a feed, users solve a daily Sudoku puzzle and track their time spent, streaks and friends' progress.

Live app: https://bby19-10d48.web.app

---

## Features

- Email and password sign up and login
- Daily Sudoku puzzle matched to your chosen difficulty (easy, medium or hard)
- Freshly generated puzzles on demand from the difficulty picker
- Pencil mode, erase, board validation and a solve timer
- Saved progress and puzzle history, so unfinished puzzles can be reopened
- Daily streak, best streak, and time spent today, over the last 7 days and all time
- Friend requests by email, with friends' streaks and puzzle time
- Optional daily reminder push notifications at a time you choose
- Motivational message after solving a puzzle
- Dark mode with two colour themes (Midnight and Ember)

---

## Technologies Used

- **Frontend**: HTML, CSS, JavaScript, [Bootstrap](https://getbootstrap.com/)
- **Build Tool**: [Vite](https://vitejs.dev/)
- **Backend**: [Firebase](https://firebase.google.com/) Authentication, Hosting and Cloud Messaging
- **Database**: [Firestore](https://firebase.google.com/products/firestore)
- **Automation**: [GitHub Actions](https://docs.github.com/actions) for deployment and hourly reminder checks

---

## Usage

To run the application locally:

1.  **Clone** the repository.
2.  **Install dependencies** by running `npm install` in the project root directory.
3.  **Configure Firebase** by creating a `.env` file in the project root with the `VITE_FIREBASE_*` variables listed in `.env.example`.
4.  **Start the development server** by running the command: `npm run dev`.
5.  Open your browser and visit the local address shown in your terminal (usually `http://localhost:5173` or similar).

Once the application is running:

1. Sign up to create an account, or log in.
2. Play the daily puzzle from the home page. You can change its difficulty on the Profile page.
3. Check your progress on the Time Spent, Daily Streak and Friends pages, and revisit puzzles from the Puzzles link in the footer.

---

## Project Structure

```
1800_202630_BBY19/
├── .github/workflows/
├── public/
├── scripts/
│   └── sendReminders.js
├── src/
│   ├── components/
│   ├── styles/
│   └── *.js
├── styles/
├── *.html
├── .env.example
├── firebase.json
├── firestore.rules
├── vite.config.js
├── package.json
├── package-lock.json
├── LICENSE
└── README.md
```

---

## Contributors

- **Marcelo Lizama** - BCIT CST Student who is really into programming. In his down time he enjoys working out, going on walks and reading fiction.
- **Filipe Braga** - A BCIT CST student from Brazil who is passionate about software development, cloud technologies, and problem-solving. Outside of school, I enjoy gaming, exploring new tech, and taking care of my two cats!
- **Ryan Wright** - BCIT CST Student from USA. Who is looking forward to learning a lot of new content this term. I enjoy skiing and mountian biking outside of coding and gaming.

---

## Acknowledgments

- Starter code from the BCIT COMP 1800 Projects 1 course
- [Bootstrap](https://getbootstrap.com/), [Bootstrap Icons](https://icons.getbootstrap.com/) and [Material Design Icons](https://pictogrammers.com/library/mdi/)
- [Jolly Lodger](https://fonts.google.com/specimen/Jolly+Lodger) font from Google Fonts

---

## Limitations and Future Work

### Limitations

- Sudoku is the only puzzle type
- Reminders are only accurate to the hour and may arrive late
- The "Take a break" button and "Contact" link do not lead anywhere yet

### Future Work

- Add rewards and badges to the Daily Streak page
- Let users mark puzzles as favourites (the heart button is not yet built)
- Carry the timer over when resuming a puzzle
- The timer restarts when an unfinished puzzle is reopened, so previous time is not tracked

---

## License

This project is licensed under the MIT License. See the LICENSE file for details.
