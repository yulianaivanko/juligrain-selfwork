/* Спільний скрипт усіх сторінок JuliGrain: меню, тема, фільтр послуг, прайс у <dialog>,
   лінивий iframe, поява карток і Vercel Web Analytics. */

// ---------- Мобільне меню ----------
const menuButton = document.querySelector(".menu-toggle");
const navigation = document.querySelector("#site-navigation");
function closeMenu(focus = false) {
  navigation.classList.add("hidden");
  menuButton.setAttribute("aria-expanded", "false");
  menuButton.setAttribute("aria-label", "Відкрити меню");
  if (focus) menuButton.focus();
}
menuButton.addEventListener("click", () => {
  const open = menuButton.getAttribute("aria-expanded") !== "true";
  navigation.classList.toggle("hidden", !open);
  menuButton.setAttribute("aria-expanded", String(open));
  menuButton.setAttribute("aria-label", open ? "Закрити меню" : "Відкрити меню");
});
navigation.querySelectorAll("a").forEach((a) => a.addEventListener("click", () => closeMenu()));
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    document.querySelectorAll(".nav-services[open]").forEach((d) => (d.open = false));
    if (menuButton.getAttribute("aria-expanded") === "true") closeMenu(true);
  }
});
matchMedia("(min-width:768px)").addEventListener("change", () => closeMenu());
document.addEventListener("click", (e) =>
  document.querySelectorAll(".nav-services[open]").forEach((d) => {
    if (!d.contains(e.target)) d.open = false;
  }),
);

// ---------- Світла / темна тема (Tailwind darkMode: "class" + localStorage) ----------
(() => {
  const KEY = "juligrain-theme";
  const root = document.documentElement;
  const toggle = document.querySelector("[data-theme-toggle]");
  const system = matchMedia("(prefers-color-scheme: dark)");
  const read = () => {
    try { return localStorage.getItem(KEY); } catch { return null; } // приватний режим / вимкнене сховище
  };
  function apply(dark) {
    root.classList.toggle("dark", dark);
    if (toggle) toggle.setAttribute("aria-pressed", String(dark));
  }
  apply(root.classList.contains("dark")); // клас уже поставив inline-скрипт у <head> до малювання
  toggle?.addEventListener("click", () => {
    const dark = !root.classList.contains("dark");
    apply(dark);
    try { localStorage.setItem(KEY, dark ? "dark" : "light"); } catch { /* вибір діє до перезавантаження */ }
  });
  // Поки користувач нічого не обирав вручну — слідуємо за темою системи
  system.addEventListener("change", (e) => {
    if (!read()) apply(e.matches);
  });
})();

// ---------- Фільтр послуг (кнопки, пункти меню та ?category= в адресі) ----------
const filters = [...document.querySelectorAll("[data-filter]")];
function filterServices(category) {
  if (!filters.some((b) => b.dataset.filter === category)) category = "all";
  filters.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.filter === category)));
  const cards = [...document.querySelectorAll("[data-render='services'] [data-category]")];
  cards.forEach((c) => (c.hidden = category !== "all" && c.dataset.category !== category));
  // Мало карток — сітка змінює вигляд, щоб поруч не лишалось порожнього місця
  const shown = cards.filter((c) => !c.hidden);
  const grid = shown[0]?.parentElement;
  if (grid) {
    const wide = shown.length < 3;
    grid.classList.toggle("is-wide", wide);
    grid.classList.toggle("is-three", shown.length === 3);
    cards.forEach((c) => c.classList.toggle("is-last", c === shown.at(-1)));
    if (wide) shown.forEach((c) => (c.querySelector("img").sizes = "(min-width: 768px) 42vw, 92vw"));
  }
  const url = new URL(location.href);
  if (category === "all") url.searchParams.delete("category");
  else url.searchParams.set("category", category);
  history.replaceState(null, "", url);
}
filters.forEach((b) => b.addEventListener("click", () => filterServices(b.dataset.filter)));
if (filters.length) {
  document.querySelectorAll("[data-category-link]").forEach((a) =>
    a.addEventListener("click", (event) => {
      event.preventDefault(); // уже на сторінці послуг — фільтруємо без перезавантаження
      filterServices(a.dataset.categoryLink);
      a.closest("details").open = false;
      document.getElementById("catalog")?.scrollIntoView();
    }),
  );
  document.addEventListener("juli:rendered", (e) => {
    if (e.detail.name === "services") filterServices(new URLSearchParams(location.search).get("category") || "all");
  });
}

// ---------- Зовнішні сервіси (YouTube, карта) завантажуються лише біля видимої області ----------
function loadNearbyMedia(element) {
  element.src = element.dataset.src;
  element.removeAttribute("data-src");
}
const deferredMedia = document.querySelectorAll("iframe[data-src]");
if ("IntersectionObserver" in window) {
  const observer = new IntersectionObserver((entries) => {
    entries.forEach(({ isIntersecting, target }) => {
      if (!isIntersecting) return;
      observer.unobserve(target);
      loadNearbyMedia(target);
    });
  }, { rootMargin: "300px" });
  deferredMedia.forEach((element) => observer.observe(element));
} else {
  deferredMedia.forEach(loadNearbyMedia);
}

// Карта Google: заставка з кнопкою → iframe лише після кліку (без ~500 КБ сторонніх скриптів на старті)
document.querySelectorAll("[data-map-src]").forEach((box) => {
  box.querySelector("[data-map-load]").addEventListener("click", () => {
    const map = document.createElement("iframe");
    map.id = box.id;
    map.className = "h-80 w-full rounded-2xl border-0 bg-linen shadow-ambient md:h-96 dark:bg-night-2";
    map.src = box.dataset.mapSrc;
    map.title = box.dataset.mapTitle;
    map.referrerPolicy = "no-referrer-when-downgrade";
    map.allowFullscreen = true;
    box.replaceWith(map);
    map.focus(); // клавіатурний фокус не губиться разом із натиснутою кнопкою
  });
});

// Видимий фокус для iframe: коли фокус клавіатури всередині, сам елемент не отримує :focus
// Лише для клавіатури: після дотику чи кліку рамка не потрібна.
let keyboardUser = false;
document.addEventListener("keydown", (e) => { if (e.key === "Tab") keyboardUser = true; }, true);
document.addEventListener("pointerdown", () => { keyboardUser = false; }, true);
window.addEventListener("blur", () => setTimeout(() => {
  if (!keyboardUser) return;
  const active = document.activeElement;
  if (active && active.tagName === "IFRAME") active.classList.add("iframe-focused");
}));
window.addEventListener("focus", () => document.querySelectorAll(".iframe-focused").forEach((f) => f.classList.remove("iframe-focused")));
document.addEventListener("focusin", () => document.querySelectorAll(".iframe-focused").forEach((f) => f.classList.remove("iframe-focused")));

// ---------- Прайс у модальному вікні (<dialog>) ----------
// Картки створює data.js після fetch, тому слухаємо кліки делегуванням на document.
(() => {
  const dialog = document.getElementById("price-dialog");
  if (!dialog) return;
  if (typeof dialog.showModal !== "function") {
    // Старий браузер без <dialog>: показуємо прайс просто в картці
    document.addEventListener("click", (event) => {
      const button = event.target.closest("[data-price-open]");
      if (!button) return;
      const next = button.nextElementSibling;
      if (next) next.remove();
      else button.after(window.JuliData.priceContent(button.dataset.priceOpen));
    });
    return;
  }
  const body = dialog.querySelector("[data-price-body]");
  const title = dialog.querySelector("[data-price-title]");
  const eyebrow = dialog.querySelector("[data-price-eyebrow]");
  let opener = null;

  function close() {
    if (!dialog.open || dialog.classList.contains("is-closing")) return;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    dialog.classList.add("is-closing");
    setTimeout(() => {
      dialog.classList.remove("is-closing");
      dialog.close();
    }, reduce ? 0 : 180);
  }

  document.addEventListener("click", (event) => {
    const button = event.target.closest("[data-price-open]");
    if (!button) return;
    const card = button.closest(".service-card");
    const content = window.JuliData.priceContent(button.dataset.priceOpen);
    if (!content) return;
    title.textContent = card.querySelector("h2, h3").textContent.trim();
    eyebrow.textContent = card.querySelector(".service-content > p").textContent.trim();
    body.replaceChildren(content);
    body.scrollTop = 0;
    opener = button;
    document.documentElement.classList.add("overflow-hidden");
    dialog.showModal();
  });
  dialog.querySelector("[data-price-close]").addEventListener("click", close);
  dialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    close();
  });
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) close(); // клік по затемненому фону
  });
  dialog.addEventListener("close", () => {
    document.documentElement.classList.remove("overflow-hidden");
    if (opener) opener.focus();
  });
})();

// ---------- Плавна поява карток під час прокрутки (лише якщо анімації не вимкнено) ----------
(() => {
  if (!("IntersectionObserver" in window) || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const observer = new IntersectionObserver((entries) => {
    entries.forEach(({ isIntersecting, target }) => {
      if (!isIntersecting) return;
      target.classList.add("is-visible");
      observer.unobserve(target);
    });
  }, { rootMargin: "0px 0px -60px 0px" });
  document.addEventListener("juli:rendered", () =>
    document.querySelectorAll(".service-card:not(.reveal)").forEach((card, index) => {
      card.classList.add("reveal");
      card.style.transitionDelay = `${(index % 3) * 90}ms`;
      observer.observe(card);
    }),
  );
  filters.forEach((control) =>
    control.addEventListener("click", () =>
      document.querySelectorAll(".service-card.reveal:not([hidden])").forEach((card) => {
        card.classList.add("is-visible"); // відфільтровані картки показуємо одразу
      }),
    ),
  );
})();

// ---------- Vercel Web Analytics ----------
// Скрипт віддає сам хостинг Vercel за адресою /_vercel/insights/. Локально й на інших хостингах
// його немає, тому підключаємо лише на *.vercel.app — без помилок 404 у консолі під час розробки.
if (location.hostname.endsWith(".vercel.app")) {
  window.va = window.va || function () { (window.vaq = window.vaq || []).push(arguments); };
  const insights = document.createElement("script");
  insights.src = "/_vercel/insights/script.js";
  insights.defer = true;
  document.head.append(insights);
}
