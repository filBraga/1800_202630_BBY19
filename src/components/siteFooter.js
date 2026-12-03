// <site-footer></site-footer> — the footer shared by every logged-in page.
const LINKS = [
    ["main.html", "Home"],
    ["profile.html", "Profile"],
    ["puzzleHistory.html", "Puzzles"],
    ["gameRules.html", "Game Rules"],
    ["landing-page.html", "About"],
];

class SiteFooter extends HTMLElement {
    connectedCallback() {
        const items = LINKS.map(([href, label]) =>
            `<li class="nav-item"><a href="${href}" class="nav-link px-2 text-body-secondary">${label}</a></li>`
        ).join("");

        this.innerHTML = `
      <div class="container">
        <footer class="d-flex flex-wrap justify-content-between align-items-center py-3 my-4 border-top">
          <p class="mb-0 text-body-secondary">&copy; 2026 BBY19 Burnaby</p>
          <ul class="nav">${items}</ul>
        </footer>
      </div>`;
    }
}

customElements.define("site-footer", SiteFooter);
