/**
 * Mock-дані JuliGrain: асинхронне завантаження data.json (fetch + async/await) і рендеринг
 * напрямів, прайсу, відгуків та FAQ. Розмітка створюється через DOM API (createElement + textContent),
 * тому текст із JSON ніколи не інтерпретується як HTML.
 */
(() => {
  "use strict";

  const DATA_URL = "data.json?v=20261203b";
  const TIMEOUT_MS = 8000;
  let request = null; // один спільний запит на сторінку (віджет і каталог отримують ті самі дані)
  let loaded = null; // уже завантажені дані: прайс для модального вікна будується з них на вимогу

  const money = new Intl.NumberFormat("uk-UA", { maximumFractionDigits: 0 });
  const formatUAH = (n) => `${money.format(n)} грн`;

  /** Мінімальна перевірка структури: краще показати помилку, ніж «зламаний» каталог. */
  function validate(data) {
    const ok =
      data && Array.isArray(data.services) && Array.isArray(data.reviews) &&
      data.services.every((s) => s.id && s.title && Array.isArray(s.groups) &&
        s.groups.every((g) => g.name && Array.isArray(g.items) &&
          g.items.every((i) => typeof i.name === "string" && Number.isFinite(i.price) && i.price > 0)));
    if (!ok) throw new Error("Некоректна структура data.json");
    return data;
  }

  /** Завантажує data.json з тайм-аутом; невдалий запит можна повторити (кеш скидається). */
  async function loadData() {
    if (request) return request;
    request = (async () => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
      try {
        const response = await fetch(DATA_URL, { signal: controller.signal });
        if (!response.ok) throw new Error(`Сервер відповів ${response.status}`);
        loaded = validate(await response.json());
        return loaded;
      } catch (error) {
        request = null;
        throw error.name === "AbortError" ? new Error("Сервер не відповів за 8 секунд") : error;
      } finally {
        clearTimeout(timer);
      }
    })();
    return request;
  }

  /** Створює елемент: h("p", { class: "..." }, "текст", child). Рядки додаються як текстові вузли. */
  function h(tag, attrs = {}, ...children) {
    const node = document.createElement(tag);
    Object.entries(attrs).forEach(([key, value]) => {
      if (value === false || value == null) return;
      if (key === "class") node.className = value;
      else node.setAttribute(key, value === true ? "" : value);
    });
    children.flat().forEach((child) => child != null && node.append(child));
    return node;
  }

  const IMG_CLASS = "aspect-[3/2] w-full object-cover";
  // eager = картка в першому екрані: її фото — LCP, тож lazy лише затримав би його (Lighthouse: lcp-lazy-loaded)
  const picture = (service, sizes, eager = false, priority = false) =>
    h("img", {
      src: `${service.image}.webp`,
      srcset: `${service.image}-480w.webp 480w, ${service.image}-680w.webp 680w, ${service.image}.webp 960w`,
      sizes,
      alt: service.alt,
      width: 960,
      height: 640,
      loading: eager ? "eager" : "lazy",
      fetchpriority: priority ? "high" : null,
      decoding: "async",
      class: IMG_CLASS,
    });

  const durationText = (minutes) => (minutes ? `${minutes} хв` : "за консультацією");

  /** Прайс напряму. Будується лише при відкритті вікна (app.js), а не для всіх карток одразу:
      так у DOM сторінки немає 178 прихованих рядків прайсу (менший DOM — швидший рендер). */
  function priceContent(service, updated) {
    const box = h("div", { class: "service-price-content" });
    service.groups.forEach((group) => {
      box.append(
        h("h4", { class: "price-group-title" }, group.name),
        h("ul", { class: "price-list" },
          group.items.map((item) =>
            h("li", {},
              h("span", { class: "price-name" }, item.name),
              h("span", { class: "price-meta" }, h("strong", {}, formatUAH(item.price)), h("span", {}, durationText(item.minutes)))))),
      );
    });
    box.append(h("p", { class: "price-source mt-4 text-xs !leading-relaxed text-muted dark:text-stone-300" },
      `Ціни актуальні на ${new Date(updated).toLocaleDateString("uk-UA")}. Остаточну вартість підтверджує майстер.`));
    return box;
  }

  const count = (service) => service.groups.reduce((sum, g) => sum + g.items.length, 0);
  const minPrice = (service) => Math.min(...service.groups.flatMap((g) => g.items.map((i) => i.price)));

  /** До 6 прикладів із прайсу для широкої картки: по черзі з кожної групи, без повторів тієї самої процедури. */
  function priceExamples(service, limit = 6) {
    const key = (name) => name.toLowerCase().split(/[\s(]+/).slice(0, 3).join(" ");
    const seen = new Set();
    const queues = service.groups.map((g) =>
      g.items.filter((item) => !seen.has(key(item.name)) && seen.add(key(item.name))));
    const result = [];
    for (let i = 0; result.length < limit && queues.some((q) => i < q.length); i++) {
      queues.forEach((q) => i < q.length && result.length < limit && result.push(q[i]));
    }
    return result;
  }

  const RENDERERS = {
    /** Головна: компактні картки напрямів із посиланням на прайс. */
    directions(root, data) {
      root.replaceChildren(...data.services.map((service) =>
        h("article", { class: "service-card group", "data-category": service.category },
          h("div", { class: "overflow-hidden bg-linen dark:bg-night-2" }, picture(service, "(min-width: 1024px) 30vw, (min-width: 640px) 45vw, 92vw")),
          h("div", { class: "service-content" },
            h("p", { class: "mb-3 text-xs font-semibold uppercase tracking-[0.15em] text-muted dark:text-stone-300" }, service.eyebrow),
            h("h3", { class: "mb-3 break-words font-display text-2xl font-semibold leading-tight" }, service.title),
            h("p", { class: "mb-5 text-sm text-muted dark:text-stone-300" }, service.description),
            h("p", { class: "mt-auto flex flex-wrap items-center justify-between gap-3 border-t border-[#ddd7d0] pt-4 text-sm dark:border-stone-700" },
              h("span", { class: "text-muted dark:text-stone-300" }, `${count(service)} позицій · від ${formatUAH(minPrice(service))}`),
              h("a", { href: `services.html?category=${service.category}#catalog`, class: "inline-flex min-h-11 items-center font-semibold underline underline-offset-4" }, "Ціни →"))))));
    },

    /** Сторінка послуг: повні картки з кнопкою прайсу та фільтрами за категорією. */
    services(root, data) {
      root.replaceChildren(...data.services.map((service, index) =>
        h("article", { class: "service-card group", "data-category": service.category, id: `service-${service.id}` },
          h("div", { class: "service-photo overflow-hidden bg-linen dark:bg-night-2" }, picture(service, "(min-width: 1024px) 30vw, (min-width: 640px) 45vw, 92vw", index < 3, index === 0)),
          h("div", { class: "service-content" },
            h("p", { class: "mb-3 text-xs font-semibold uppercase tracking-[0.15em] text-muted dark:text-stone-300" }, service.eyebrow),
            // на сторінці послуг h1 → h2 картки (без пропуску рівня заголовка)
            h("h2", { class: "mb-3 break-words font-display text-2xl font-semibold leading-tight" }, service.title),
            h("p", { class: "mb-5 text-sm text-muted dark:text-stone-300" }, service.description),
            // видно лише у широкій картці (після фільтра), див. .service-grid.is-wide
            h("div", { class: "service-preview mb-6" },
              h("p", { class: "mb-2 text-xs font-semibold uppercase tracking-[0.12em] text-muted dark:text-stone-300" }, "Приклади з прайсу"),
              h("ul", { class: "grid gap-x-8 lg:grid-cols-2" },
                priceExamples(service).map((item) =>
                  h("li", { class: "flex items-start justify-between gap-4 border-b border-[#ddd7d0] py-2.5 text-sm dark:border-stone-700" },
                    h("span", { class: "min-w-0 [overflow-wrap:anywhere]" }, item.name),
                    h("strong", { class: "shrink-0 whitespace-nowrap" }, formatUAH(item.price))))),
              h("a", {
                href: "booking.html",
                class: "button mt-6 inline-flex min-h-12 items-center justify-center rounded-lg bg-sage px-6 py-3 font-semibold text-white transition duration-200 hover:bg-deep dark:bg-moss dark:hover:bg-sage",
              }, "Розрахувати візит")),
            h("div", { class: "mt-auto border-t border-[#ddd7d0] pt-1 dark:border-stone-700" },
              h("button", {
                type: "button",
                class: "price-open flex min-h-11 w-full items-center justify-between gap-4 py-2.5 text-left text-sm font-semibold transition-colors hover:text-[#8C7A6B] dark:hover:text-gold",
                "aria-haspopup": "dialog",
                "data-price-open": service.id,
              }, `Ціни та тривалість · ${count(service)}`, h("span", { "aria-hidden": "true", class: "text-lg" }, "→")))))));
      const date = document.querySelector('[data-render="price-date"]');
      if (date) date.textContent = `Прайс оновлено ${new Date(data.updated).toLocaleDateString("uk-UA")}. Ціни демонстраційні, остаточну вартість підтверджує майстер.`;
    },

    /** Відгуки: слайди для Swiper. Після рендеру plugins.js ініціалізує слайдер. */
    reviews(root, data) {
      root.replaceChildren(...data.reviews.map((review) => {
        const initials = review.name.split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase();
        const rating = Math.max(0, Math.min(5, Math.round(review.rating)));
        return h("div", { class: "swiper-slide testimonial-card !flex h-auto flex-col justify-between" },
          h("div", {},
            h("div", { class: "stars mb-4", role: "img", "aria-label": `Оцінка ${rating} з 5` }, h("span", { "aria-hidden": "true" }, "★".repeat(rating) + "☆".repeat(5 - rating))),
            h("p", { class: "text-muted dark:text-stone-300" }, `“${review.text}”`)),
          h("div", { class: "mt-6 flex items-center gap-3" },
            h("span", { class: "flex h-12 w-12 shrink-0 items-center justify-center rounded-full border-2 border-gold bg-sage font-display text-lg font-semibold text-cream", "aria-hidden": "true" }, initials),
            h("div", {}, h("strong", { class: "block" }, review.name), h("span", { class: "block text-sm text-muted dark:text-stone-300" }, review.service))));
      }));
      document.dispatchEvent(new CustomEvent("juli:reviews-ready"));
    },

    /** FAQ: нативні <details>, працюють з клавіатури без JavaScript-логіки. */
    faq(root, data) {
      root.replaceChildren(...(data.faq || []).map((item) =>
        h("details", { class: "group rounded-2xl border border-stone-300 bg-linen p-5 dark:border-stone-700 dark:bg-night-2" },
          h("summary", { class: "flex min-h-11 cursor-pointer list-none items-center justify-between gap-4 font-semibold [&::-webkit-details-marker]:hidden" },
            item.q, h("span", { class: "text-xl transition-transform group-open:rotate-45 motion-reduce:transition-none", "aria-hidden": "true" }, "+")),
          h("p", { class: "mt-3 text-muted dark:text-stone-300" }, item.a))));
    },
  };

  /** Стан завантаження / помилки з кнопкою повторної спроби. */
  function setStatus(name, state, message) {
    const box = document.querySelector(`[data-status="${name}"]`);
    if (!box) return;
    box.hidden = state === "ready";
    // Під час завантаження видно каркасні картки, а текст стану чує лише екранний диктор —
    // так рамка повідомлення не з'являється й не зникає, і макет не «стрибає» (CLS).
    box.classList.toggle("sr-only", state === "loading");
    box.replaceChildren(message);
    if (state === "error") {
      box.append(" ", h("button", {
        type: "button",
        class: "ml-1 inline-flex min-h-11 items-center rounded-lg border border-sage px-4 font-semibold text-sage hover:bg-linen dark:border-stone-300 dark:text-stone-100 dark:hover:bg-night-3",
        "data-retry": name,
      }, "Спробувати ще раз"));
    }
  }

  async function render(name, root) {
    setStatus(name, "loading", "Завантажуємо дані…");
    root.setAttribute("aria-busy", "true");
    try {
      const data = await loadData();
      RENDERERS[name](root, data);
      setStatus(name, "ready", "");
      document.dispatchEvent(new CustomEvent("juli:rendered", { detail: { name } }));
    } catch (error) {
      console.warn("JuliGrain data.json:", error);
      root.replaceChildren(); // прибираємо каркасні картки — лишається зрозуміле повідомлення
      setStatus(name, "error", `Не вдалося завантажити дані (${error.message}). Перевірте з'єднання або зателефонуйте +380 77 888 35 35.`);
    } finally {
      root.removeAttribute("aria-busy");
    }
  }

  function start() {
    document.querySelectorAll("[data-render]").forEach((root) => {
      if (RENDERERS[root.dataset.render]) render(root.dataset.render, root);
    });
    document.addEventListener("click", (event) => {
      const retry = event.target.closest("[data-retry]");
      if (!retry) return;
      const root = document.querySelector(`[data-render="${retry.dataset.retry}"]`);
      if (root) render(retry.dataset.retry, root);
    });
  }

  window.JuliData = {
    load: loadData,
    formatUAH,
    /** Прайс напряму для модального вікна (дані вже завантажені на момент кліку по картці). */
    priceContent(id) {
      const service = loaded && loaded.services.find((s) => s.id === id);
      return service ? priceContent(service, loaded.updated) : null;
    },
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
