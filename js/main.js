const menuButton = document.getElementById("menuButton");
const menuPanel = document.getElementById("menuPanel");

function setMenuState(isOpen) {
    menuPanel.hidden = !isOpen;

    menuButton.setAttribute(
        "aria-expanded",
        String(isOpen)
    );

    menuButton.setAttribute(
        "aria-label",
        isOpen ? "Закрыть меню" : "Открыть меню"
    );
}

menuButton.addEventListener("click", () => {
    const isOpen =
        menuButton.getAttribute("aria-expanded") === "true";

    setMenuState(!isOpen);
});

document.addEventListener("click", (event) => {
    if (
        !menuButton.contains(event.target) &&
        !menuPanel.contains(event.target)
    ) {
        setMenuState(false);
    }
});

document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !menuPanel.hidden) {
        setMenuState(false);
        menuButton.focus();
    }
});

menuPanel.querySelectorAll("a").forEach((link) => {
    link.addEventListener("click", () => {
        setMenuState(false);
    });
});


/* Временная обработка нажатий на книги */

document.querySelectorAll(".book").forEach((book) => {

    book.addEventListener("click", () => {

        const bookId = book.dataset.book;

        console.log("Выбрана книга:", bookId);

    });

});