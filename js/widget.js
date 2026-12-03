/**
 * Калькулятор візиту JuliGrain.
 * Послуги, ціни й тривалість завантажуються асинхронно з data.json (спільний JuliData.load() з js/data.js),
 * тож калькулятор і сторінка «Послуги» завжди показують однаковий прайс. Vanilla JS в IIFE, без глобальних змінних;
 * дані користувача виводяться лише через textContent.
 */
(() => {
  "use strict";

  const MAX_ITEMS = 10;
  const RECIPIENT_MAX = 30;
  const NAME_RE = /^[\p{L}][\p{L}\s'ʼ’-]*$/u;
  const ERROR_CLASSES = ["border-red-600", "focus:border-red-600", "focus:ring-red-600/30", "bg-red-50", "dark:border-red-400", "dark:bg-red-950/40"];
  const NORMAL_CLASSES = ["border-stone-300", "focus:border-sage", "focus:ring-gold/60", "bg-white", "dark:border-stone-700", "dark:bg-night-3"];
  const MSG = {
    noService: "Оберіть послугу зі списку.",
    duplicate: "Ця послуга вже є у вашому візиті.",
    tooMany: `За один візит можна обрати до ${MAX_ITEMS} послуг. Для більшого запиту зв'яжіться з адміністраторкою.`,
    pastDate: "Оберіть сьогоднішню або майбутню дату.",
    recipient: `Ім'я може містити лише літери, пробіл, апостроф або дефіс (до ${RECIPIENT_MAX} символів).`,
  };

  const money = new Intl.NumberFormat("uk-UA", { maximumFractionDigits: 0 });
  const formatUAH = (n) => `${money.format(n)} грн`;
  const clean = (text) => String(text || "").replace(/\s+/g, " ").replace(/\(\s+/g, "(").replace(/\s+\)/g, ")").trim();

  /** «МАНІКЮР» → «Манікюр»; звичайні назви лишаються як є. */
  function groupName(text) {
    const t = clean(text);
    return t === t.toUpperCase() ? t.charAt(0) + t.slice(1).toLowerCase() : t;
  }

  const todayISO = () => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  };

  function formatDuration(minutes) {
    if (!minutes) return "—";
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return [h ? `${h} год` : "", m ? `${m} хв` : ""].filter(Boolean).join(" ");
  }

  /** Перетворює data.json у групи калькулятора: [{ name, services: [{ id, name, price, minutes }] }]. */
  function groupsFromData(data) {
    const groups = [];
    data.services.forEach((service) =>
      service.groups.forEach((group) => {
        const current = { name: groupName(group.name), services: [] };
        group.items.forEach((item) => {
          const name = clean(item.name);
          const price = Number(item.price);
          if (!name || !Number.isFinite(price) || price <= 0) return; // пропускаємо пошкоджені записи
          const minutes = Number.isInteger(item.minutes) && item.minutes > 0 ? item.minutes : 0;
          current.services.push({ id: `${groups.length}-${current.services.length}`, name, price, minutes, category: service.category });
        });
        if (current.services.length) groups.push(current);
      }),
    );
    groups.forEach(assignFamilies);
    groups.forEach((g) =>
      g.services.forEach((s) => {
        const slot = SLOT_RULES.find(([, re]) => re.test(s.name));
        s.slot = slot ? `slot|${slot[0]}` : s.family || "";
        s.slotText = slot ? slot[2] : "";
      }),
    );
    return groups;
  }

  /**
   * Варіанти однієї процедури (довжина, складність, зона, техніка, тривалість).
   * В одному візиті може бути лише один варіант: немає сенсу записуватись на стрижку
   * і 1, і 2 довжини або на чоловічу стрижку машинкою і машинкою+ножицями одночасно.
   */
  const FAMILY_RULES = [
    ["Жіноча стрижка", /^Жіноча стрижка/i],
    ["Укладка волосся", /^Укладка волосся/i],
    ["Накрутка", /^Накрутка/i],
    ["Зачіска", /(^|\s)зачіска \d/i],
    ["Фарбування в один колір", /^Фарбування\/тонування в один колір/i],
    ["Прикореневе фарбування", /^Прикореневе фарбування/i],
    ["Миття голови", /^Миття голови для жінок/i],
    ["Експрес догляд Dr/Sorbie", /^Експрес догляд/i],
    ["Колагенова маска", /^Колагенова маска/i],
    ["Реконструкція Dr. Sorbie", /Dr\. Sorbie/i],
    ["Реконструкція Na Golovy", /Na Golovy/i],
    ["Реконструкція Black Label", /Black Label/i],
    ["Lebel Абсолютне щастя", /^Lebel/i],
    ["Чоловіча стрижка", /чоловіча стрижка/i],
    ["Консультація косметолога", /^Консультація косметолога/i],
    ["Міофасціальний масаж обличчя", /^Міофасціальний масаж/i],
    ["Вогонь і лід Is Clinical", /^Вогонь і лід/i],
    ["Пілінг PRX-T33", /^Пілінг PRX/i],
    ["Пілінг Bioreppel", /^Пілінг Bioreppel/i],
    ["Лімфодренажний масаж + LED", /^Лімфодренажний масаж обличчя/i],
    ["Базовий догляд BDR", /^Базовий догляд за чутливою/i],
    ["Електростатичний лімфодренажний масаж", /^Електростатичний лімфодренажний/i],
    ["Ботулінотерапія міжбрів’я", /^Ділянка міжбрів/i],
    ["Нарощення нігтів", /нарощення нігтів|корекція нарощення/i],
    ["Покриття нігтів", /^Покриття/i],
    ["Зняття гель-лаку", /^Зняття гель-лаку/i],
    ["Манікюр", /манікюр|^Комплекс біологічний/i],
    ["Педикюр", /педикюр/i],
    ["Брови", /брів/i],
    ["Вії", /вій/i],
    ["Cryo T-Shock антивікова терапія", /антивікова терапія/i],
    ["Cryo T-Shock целюліт", /целюліт \d/i],
    ["Cryo T-Shock: живіт", /на животі/i],
    ["Cryo T-Shock: стегна", /на стегнах/i],
    ["Cryo T-Shock: руки", /на руках/i],
  ];

  /** Тут назви варіантів відрізняються в середині, тому показуємо повну назву кожного. */
  const FULL_LABELS = new Set([
    "Консультація косметолога",
    "Міофасціальний масаж обличчя",
    "Вогонь і лід Is Clinical",
    "Лімфодренажний масаж + LED",
    "Базовий догляд BDR",
    "Зняття гель-лаку",
  ]);

  /**
   * Послуги, які за один візит роблять лише раз, навіть якщо це різні рядки прайсу:
   * жіноча й підліткова стрижка разом — дивно, тому решта стає неактивною.
   */
  const SLOT_RULES = [
    ["Стрижка", /стрижк/i, "стрижку"],
    ["Миття голови", /^Миття голови/i, "миття голови"],
    // не можна фарбуватися водночас у чорний і в блонд
    ["Фарбування волосся", /^Фарбування\/тонування|^Прикореневе фарбування|вихід з чорного|^Тотал блонд|^Техніка фарбування/i, "фарбування волосся"],
    ["Укладка", /^Укладка волосся|^Накрутка|зачіска \d|^Вирівнювання волосся/i, "укладку чи зачіску"],
    ["Догляд за волоссям", /^Реконструкція волосся|^Зволоження волосся|^Експрес догляд|^Колагенова маска|^Lebel/i, "догляд за волоссям"],
    ["Консультація", /^Консультація косметолога/i, "консультацію"],
    ["Масаж обличчя", /масаж (обличчя|шия)|^Міофасціальний масаж|^Тонізуючий масаж|^Зволожуючий масаж/i, "масаж обличчя"],
    ["Пілінг", /^Пілінг|^Re-action/i, "пілінг"],
    ["Маска", /^Маска /i, "маску"],
    ["Манікюр", /манікюр|^Комплекс біологічний|^Комплекс (корекція )?нарощення|^Комплекс класичний \(/i, "манікюр"],
    ["Зняття покриття", /^Зняття (гель-лаку|звичайного лаку)/i, "зняття покриття"],
    ["Педикюр", /педикюр/i, "педикюр"],
    ["Cryo обличчя", /^Cryo t-shock (зморшки|обличчя|корекція|тонізація|стимуляція|антивікова)/i, "Cryo T-Shock для обличчя"],
    ["Антицелюлітний", /целюліт/i, "антицелюлітний масаж"],
  ];

  const capitalize = (text) => text.charAt(0).toUpperCase() + text.slice(1);

  /** Позначає варіанти: s.family (ключ), s.familyTitle (назва процедури), s.option (що обирають). */
  function assignFamilies(group) {
    const buckets = new Map();
    group.services.forEach((s) => {
      const rule = FAMILY_RULES.find(([, re]) => re.test(s.name));
      if (!rule) return;
      if (!buckets.has(rule[0])) buckets.set(rule[0], []);
      buckets.get(rule[0]).push(s);
    });
    buckets.forEach((members, ruleTitle) => {
      if (members.length < 2) return; // одна послуга — звичайний рядок
      const words = members.map((s) => s.name.split(" "));
      let common = 0;
      while (words.every((w) => w[common] !== undefined && w[common].toLowerCase() === words[0][common].toLowerCase())) common++;
      const sameName = words.every((w) => w.length === common);
      if (!sameName) {
        // спільний початок — назва процедури; решта — варіант («1 довжина», «На плойку 2 довжина»)
        while (common > 0 && words.some((w) => w.length === common)) common--; // кожному варіанту лишаємо хоча б слово
        while (common > 0 && /^[\p{L}]{1,2}$/u.test(words[0][common - 1])) common--; // не обриваємо на «на», «і», «та»
      }
      let labels = sameName
        ? members.map((s) => formatDuration(s.minutes) || s.name) // однакові назви — різниться лише тривалість
        : words.map((w) => w.slice(common).join(" ").replace(/^\((.*)\)$/, "$1").trim());
      if (FULL_LABELS.has(ruleTitle)) labels = members.map((s) => s.name);
      labels = labels.map((l, i) =>
        labels.indexOf(l) !== labels.lastIndexOf(l) && members[i].minutes ? `${l}, ${formatDuration(members[i].minutes)}` : l
      );
      const title = sameName ? members[0].name : common >= 2 && !FULL_LABELS.has(ruleTitle) ? words[0].slice(0, common).join(" ") : ruleTitle;
      // впорядковуємо варіанти: 1, 2, 3 довжина; спершу «На плойку», потім «На утюжок»
      const order = members.map((s, i) => ({ s, label: labels[i] }));
      if (!sameName) order.sort((x, y) => x.label.localeCompare(y.label, "uk", { numeric: true }));
      order.forEach(({ s, label }, i) => {
        members[i] = s;
        labels[i] = label;
      });
      members.forEach((s, i) => {
        s.family = `${group.name}|${ruleTitle}`;
        s.familyTitle = title;
        s.option = capitalize(labels[i]);
        s.optionOrder = i;
      });
    });
  }

  async function initCalculator(root) {
    const el = {};
    root.querySelectorAll("[data-calc]").forEach((node) => {
      el[node.dataset.calc.replace(/-(\w)/g, (_, c) => c.toUpperCase())] = node;
    });
    const required = ["form", "open", "list", "empty", "total", "count", "duration", "send"];
    const missing = required.filter((key) => !el[key]);
    if (missing.length) {
      console.warn("Калькулятор візиту: не знайдено елементи", missing);
      return;
    }

    // Поки йде запит до data.json, кнопка вибору недоступна й показує стан завантаження
    el.open.disabled = true;
    if (el.openLabel) el.openLabel.textContent = "Завантажуємо прайс…";
    let groups = [];
    try {
      groups = groupsFromData(await window.JuliData.load());
    } catch (error) {
      console.warn("Калькулятор візиту:", error);
    }
    el.open.disabled = false;
    if (!groups.length) {
      el.open.disabled = true;
      if (el.openLabel) el.openLabel.textContent = "Прайс недоступний";
      if (el.openHint) el.openHint.textContent = "Запишіться за телефоном +380 77 888 35 35";
      el.note.textContent = "Не вдалося завантажити прайс. Зателефонуйте нам, і ми все розрахуємо.";
      return;
    }
    const byId = new Map();
    groups.forEach((g) => g.services.forEach((s) => byId.set(s.id, { ...s, group: g.name })));
    const selected = [];
    const families = new Map(); // ключ → { key, title, members }
    groups.forEach((g) =>
      g.services.forEach((s) => {
        if (!s.family) return;
        if (!families.has(s.family)) families.set(s.family, { key: s.family, title: s.familyTitle, members: [] });
        families.get(s.family).members.push(s);
      })
    );
    families.forEach((f) => {
      f.members.sort((a, b) => a.optionOrder - b.optionOrder);
      // «Не знаю, яку обрати»: довжину чи вид процедури підкаже майстер на консультації
      const first = f.members[0];
      const timed = f.members.map((m) => m.minutes).filter(Boolean);
      f.consult = {
        id: `${first.id}-consult`,
        name: `${f.title} — варіант підкаже майстер`,
        price: Math.min(...f.members.map((m) => m.price)),
        minutes: timed.length ? Math.min(...timed) : 0,
        undecided: true,
        family: f.key,
        slot: first.slot,
        slotText: first.slotText,
        option: "Підкаже майстер",
        group: first.group,
      };
      byId.set(f.consult.id, f.consult);
    });
    const expanded = new Set(); // відкриті у вікні вибору процедури з варіантами

    function setError(input, box, message) {
      if (!box) return;
      const invalid = Boolean(message);
      box.textContent = message;
      box.classList.toggle("hidden", !invalid);
      input.setAttribute("aria-invalid", String(invalid));
      input.classList.remove(...(invalid ? NORMAL_CLASSES : ERROR_CLASSES));
      input.classList.add(...(invalid ? ERROR_CLASSES : NORMAL_CLASSES));
    }

    // ---------- Додавання й видалення ----------
    function showServiceError(message) {
      if (!el.serviceError) return;
      el.serviceError.textContent = message;
      el.serviceError.classList.toggle("hidden", !message);
    }

    /** Обрана послуга, через яку цю обрати не можна (той самий «слот»: стрижка, довжина…), або null. */
    function blockedBy(service) {
      if (!service || !service.slot) return null;
      return selected.find((s) => s.slot === service.slot && s.id !== service.id) || null;
    }
    const blockedHint = (service) => (service.slotText ? `Уже обрано ${service.slotText}` : "Уже обрано інший варіант");

    /** Додає послугу за id. Повертає текст помилки або "". */
    function add(id) {
      const service = byId.get(id);
      if (!service) return MSG.noService;
      if (selected.some((s) => s.id === service.id)) return MSG.duplicate;
      // інший варіант тієї самої процедури (довжина, зона, техніка) або друга стрижка — не додаємо
      const taken = blockedBy(service);
      if (taken) return `У візиті вже є «${taken.name}». Щоб обрати іншу, спершу приберіть цю послугу.`;
      if (selected.length >= MAX_ITEMS) return MSG.tooMany;
      selected.push(service);
      showServiceError("");
      render();
      if (el.listBox) el.listBox.scrollTop = el.listBox.scrollHeight;
      return "";
    }

    function remove(id) {
      const index = selected.findIndex((s) => s.id === id);
      if (index === -1) return;
      selected.splice(index, 1);
      render();
      const buttons = el.list.querySelectorAll("button");
      (buttons[Math.min(index, buttons.length - 1)] || el.open).focus();
    }

    /** Бажана дата: порожня (необов'язково) або не раніше за сьогодні. */
    function dateValue() {
      if (!el.date || !el.date.value) return { value: "" };
      if (el.date.value < todayISO()) return { error: MSG.pastDate };
      return { value: el.date.value.split("-").reverse().join(".") };
    }

    function recipientValue() {
      if (!el.gift || !el.gift.checked || !el.recipient) return { value: "" };
      const value = clean(el.recipient.value);
      if (value && (value.length > RECIPIENT_MAX || !NAME_RE.test(value))) return { error: MSG.recipient };
      return { value };
    }

    // ---------- Відображення ----------
    function render() {
      el.list.replaceChildren(
        ...selected.map((s) => {
          const li = document.createElement("li");
          li.className = "flex items-start justify-between gap-3 rounded-lg bg-white/10 px-3 py-2.5 text-sm";
          const info = document.createElement("div");
          info.className = "min-w-0 [overflow-wrap:anywhere]";
          const title = document.createElement("p");
          title.className = "font-semibold text-white";
          title.textContent = s.name;
          const meta = document.createElement("p");
          meta.className = "text-stone-300";
          meta.textContent = s.undecided
            ? `від ${formatUAH(s.price)} · уточнить майстер`
            : [formatUAH(s.price), s.minutes ? formatDuration(s.minutes) : "час уточнюється"].join(" · ");
          info.append(title, meta);
          const del = document.createElement("button");
          del.type = "button";
          del.className = "inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-white/30 text-lg text-white transition hover:bg-white/15";
          del.setAttribute("aria-label", `Прибрати: ${s.name}`);
          del.textContent = "×";
          del.addEventListener("click", () => remove(s.id));
          li.append(info, del);
          return li;
        })
      );
      el.empty.classList.toggle("hidden", selected.length > 0);

      const total = selected.reduce((sum, s) => sum + s.price, 0);
      const minutes = selected.reduce((sum, s) => sum + s.minutes, 0);
      const unknownTime = selected.some((s) => !s.minutes || s.undecided);
      const approx = selected.some((s) => s.undecided) ? "від " : ""; // ціну уточнить майстер
      el.count.textContent = String(selected.length);
      el.duration.textContent = selected.length ? formatDuration(minutes) + (unknownTime ? " + уточнюється" : "") : "—";
      el.total.textContent = approx + formatUAH(total);

      const recipient = recipientValue();
      if (el.recipient) setError(el.recipient, el.recipientError, recipient.error || "");
      if (el.recipient) el.recipient.disabled = !(el.gift && el.gift.checked);
      if (el.note) {
        el.note.textContent = el.gift && el.gift.checked && selected.length
          ? `Подарунковий сертифікат${recipient.value ? ` на ім'я: ${recipient.value}` : ""}`
          : "";
      }
      const date = dateValue();
      if (el.date) setError(el.date, el.dateError, date.error || "");
      el.send.disabled = !selected.length || Boolean(recipient.error) || Boolean(date.error);
      if (el.openLabel) el.openLabel.textContent = selected.length ? "Додати ще послугу" : "Обрати послуги";
      if (el.openHint) el.openHint.textContent = selected.length ? `Обрано: ${selected.length} з ${MAX_ITEMS}` : "Пошук по прайсу";
      if (picker && picker.open) renderPicker();
    }

    // ---------- Вікно вибору послуг: пошук, напрями, додавання одним дотиком ----------
    const picker = document.getElementById("service-picker");
    const pickerList = picker && picker.querySelector("[data-picker-list]");
    const pickerChips = picker && picker.querySelector("[data-picker-chips]");
    const pickerSearch = picker && picker.querySelector("#picker-search");
    const pickerMsg = picker && picker.querySelector("[data-picker-msg]");
    let activeGroup = -1; // -1 — усі напрями

    const normalize = (text) => text.toLowerCase().replace(/[ʼ’']/g, "'");

    function pickerMessage(message, tone = "error") {
      pickerMsg.textContent = message;
      pickerMsg.classList.toggle("hidden", !message);
      const info = tone === "info";
      pickerMsg.classList.toggle("bg-red-50", !info);
      pickerMsg.classList.toggle("text-red-700", !info);
      pickerMsg.classList.toggle("bg-linen", info);
      pickerMsg.classList.toggle("dark:bg-night-2", info);
      pickerMsg.classList.toggle("dark:bg-red-950/40", !info);
      pickerMsg.classList.toggle("dark:text-red-300", !info);
      pickerMsg.classList.toggle("text-sage", info);
      pickerMsg.classList.toggle("dark:text-stone-100", info);
      pickerMsg.setAttribute("role", info ? "status" : "alert");
    }

    function renderChips() {
      const chip = (label, index) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className =
          "min-h-10 shrink-0 whitespace-nowrap rounded-full border border-stone-300 px-4 py-2 text-sm transition hover:border-sage aria-pressed:border-sage aria-pressed:bg-sage aria-pressed:text-white dark:border-stone-600 dark:hover:border-stone-300 dark:aria-pressed:border-moss dark:aria-pressed:bg-moss";
        b.textContent = label;
        b.setAttribute("aria-pressed", String(index === activeGroup));
        b.addEventListener("click", () => {
          activeGroup = index;
          renderChips();
          renderPicker();
          pickerList.scrollTop = 0;
        });
        return b;
      };
      pickerChips.replaceChildren(chip("Усі", -1), ...groups.map((g, i) => chip(g.name, i)));
      pickerChips.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: "nearest", inline: "nearest" });
      updateChipArrows();
    }

    // Напрями гортаються вбік: коліщатком миші, стрілками по краях (комп'ютер) або пальцем (телефон)
    const chipsPrev = picker && picker.querySelector("[data-chips-prev]");
    const chipsNext = picker && picker.querySelector("[data-chips-next]");
    function updateChipArrows() {
      if (!chipsPrev || !chipsNext) return;
      const fine = matchMedia("(pointer: fine)").matches;
      const max = pickerChips.scrollWidth - pickerChips.clientWidth;
      const show = (btn, visible) => {
        btn.classList.toggle("hidden", !visible);
        btn.classList.toggle("flex", visible);
      };
      show(chipsPrev, fine && pickerChips.scrollLeft > 4);
      show(chipsNext, fine && pickerChips.scrollLeft < max - 4);
    }
    if (pickerChips) {
      pickerChips.addEventListener(
        "wheel",
        (event) => {
          if (Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return; // тачпад гортає вбік сам
          if (pickerChips.scrollWidth <= pickerChips.clientWidth) return;
          event.preventDefault();
          pickerChips.scrollLeft += event.deltaY;
        },
        { passive: false }
      );
      pickerChips.addEventListener("scroll", updateChipArrows, { passive: true });
      window.addEventListener("resize", updateChipArrows);
      const step = (dir) => pickerChips.scrollBy({ left: dir * pickerChips.clientWidth * 0.7, behavior: reduceMotionPicker() ? "auto" : "smooth" });
      chipsPrev?.addEventListener("click", () => step(-1));
      chipsNext?.addEventListener("click", () => step(1));
    }
    function reduceMotionPicker() {
      return matchMedia("(prefers-reduced-motion: reduce)").matches;
    }

    const metaText = (s) => [formatUAH(s.price), s.minutes ? formatDuration(s.minutes) : "час уточнюється"].join(" · ");
    const variantsWord = (n) => {
      const a = n % 10;
      const b = n % 100;
      return a === 1 && b !== 11 ? "варіант" : a >= 2 && a <= 4 && (b < 12 || b > 14) ? "варіанти" : "варіантів";
    };

    function pickerIcon(state) {
      const icon = document.createElement("span");
      icon.setAttribute("aria-hidden", "true");
      icon.className =
        state === "blocked"
          ? "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-stone-300 text-xl leading-none text-stone-400 dark:border-stone-700 dark:text-stone-500"
          : state === "chosen"
          ? "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-sage text-white dark:bg-moss"
          : "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-sage text-xl leading-none text-sage transition group-hover/row:bg-sage group-hover/row:text-white dark:border-stone-300 dark:text-stone-100 dark:group-hover/row:bg-moss";
      icon.textContent = state === "chosen" ? "✓" : state === "open" ? "−" : "+";
      return icon;
    }

    function pickerRow(title, metaLine, attrs) {
      const row = document.createElement("button");
      row.type = "button";
      Object.entries(attrs).forEach(([k, v]) => row.setAttribute(k, v));
      row.className =
        "group/row flex w-full items-center justify-between gap-3 border-b border-stone-200 py-3 text-left transition hover:bg-linen/70 dark:border-stone-700 dark:hover:bg-night-3 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-gold";
      const info = document.createElement("span");
      info.className = "min-w-0";
      const name = document.createElement("span");
      name.className = "block text-[15px] leading-snug";
      name.textContent = title;
      const meta = document.createElement("span");
      meta.className = "mt-0.5 block text-sm text-muted dark:text-stone-300";
      meta.textContent = metaLine;
      info.append(name, meta);
      row.append(info);
      return row;
    }

    function disableRow(row) {
      row.disabled = true;
      row.classList.remove("hover:bg-linen/70", "dark:hover:bg-night-3");
      row.classList.add("cursor-not-allowed", "text-stone-400", "dark:text-stone-500");
      row.querySelectorAll(".text-muted").forEach((m) => {
        m.classList.remove("text-muted", "dark:text-stone-300");
        m.classList.add("text-stone-400", "dark:text-stone-500");
      });
    }

    /** Рядок процедури з варіантами: дотик відкриває вибір довжини / зони / техніки. */
    function familyNodes(family) {
      const chosen = selected.find((s) => s.family === family.key);
      const taken = chosen ? null : blockedBy(family.members[0]); // напр. уже обрано іншу стрижку
      const open = expanded.has(family.key) && !taken;
      const min = Math.min(...family.members.map((s) => s.price));
      const n = family.members.length;
      const row = pickerRow(
        family.title,
        chosen
          ? `${chosen.option} · ${chosen.undecided ? "від " : ""}${formatUAH(chosen.price)}`
          : taken
            ? blockedHint(family.members[0])
            : `від ${formatUAH(min)} · ${n} ${variantsWord(n)}`,
        {
          "data-family": family.key,
          "aria-expanded": String(open),
          "aria-label": `${family.title}: ${chosen ? `обрано ${chosen.option}` : taken ? `недоступно, ${blockedHint(family.members[0]).toLowerCase()}` : `оберіть один із ${n} ${variantsWord(n)}`}`,
        }
      );
      if (taken) disableRow(row);
      row.append(pickerIcon(chosen ? "chosen" : taken ? "blocked" : open ? "open" : "add"));
      if (!open) return [row];

      const box = document.createElement("div");
      box.className = "grid gap-2 border-b border-stone-200 pb-3 pt-1 sm:grid-cols-2 dark:border-stone-700";
      box.setAttribute("role", "group");
      box.setAttribute("aria-label", `Варіанти: ${family.title}`);
      if (chosen) {
        const tip = document.createElement("p");
        tip.className = "text-xs text-muted sm:col-span-2 dark:text-stone-300";
        tip.textContent = "Щоб обрати інший варіант, спершу зніміть обраний — натисніть на нього ще раз.";
        box.append(tip);
      }
      [...family.members, family.consult].forEach((s) => {
        const isChosen = chosen && chosen.id === s.id;
        const locked = chosen && !isChosen;
        const option = document.createElement("button");
        option.type = "button";
        option.dataset.id = s.id;
        option.dataset.name = s.name;
        option.setAttribute("aria-pressed", String(Boolean(isChosen)));
        option.setAttribute("aria-label", `${family.title}, ${s.option}, ${formatUAH(s.price)}${isChosen ? ", у візиті — натисніть, щоб прибрати" : ""}`);
        option.className =
          "flex min-h-12 items-center justify-between gap-3 rounded-lg border px-3 py-2 text-left transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold " +
          (isChosen
            ? "border-sage bg-sage text-white dark:border-moss dark:bg-moss"
            : locked
              ? `${s.undecided ? "border-dashed" : ""} cursor-not-allowed border-stone-200 bg-stone-100 text-stone-400 dark:border-stone-700 dark:bg-night-2 dark:text-stone-500`
              : `${s.undecided ? "border-dashed border-stone-400" : "border-stone-300"} bg-white hover:border-sage dark:border-stone-600 dark:bg-night-3 dark:hover:border-stone-300`);
        if (locked) option.disabled = true;
        const info = document.createElement("span");
        info.className = "min-w-0";
        const label = document.createElement("span");
        label.className = "block text-sm font-semibold leading-snug";
        label.textContent = s.undecided ? "Не знаю, яку обрати" : s.option;
        const meta = document.createElement("span");
        meta.className = `block text-xs ${isChosen ? "text-stone-200" : locked ? "text-stone-400 dark:text-stone-500" : "text-muted dark:text-stone-300"}`;
        meta.textContent = s.undecided ? `Підкаже майстер на консультації · від ${formatUAH(s.price)}` : metaText(s);
        info.append(label, meta);
        const mark = document.createElement("span");
        mark.setAttribute("aria-hidden", "true");
        mark.className = `inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-xs ${isChosen ? "border-white bg-white text-sage" : "border-stone-400 dark:border-stone-500"}`;
        mark.textContent = isChosen ? "✓" : "";
        option.append(info, mark);
        box.append(option);
      });
      return [row, box];
    }

    function renderPicker() {
      const query = normalize(pickerSearch.value.trim());
      const nodes = [];
      groups.forEach((g, gi) => {
        if (activeGroup !== -1 && gi !== activeGroup) return;
        const rows = [];
        const seen = new Set();
        g.services.forEach((s) => {
          if (!s.family) {
            if (query && !normalize(s.name).includes(query)) return;
            const chosen = selected.some((x) => x.id === s.id);
            const taken = chosen ? null : blockedBy(s);
            const row = pickerRow(s.name, taken ? `${metaText(s)} · ${blockedHint(s)}` : metaText(s), {
              "data-id": s.id,
              "aria-pressed": String(chosen),
              "aria-label": `${s.name}, ${formatUAH(s.price)}${chosen ? ", у візиті — натисніть, щоб прибрати" : taken ? `, недоступно: ${blockedHint(s).toLowerCase()}` : ""}`,
            });
            if (taken) disableRow(row);
            row.append(pickerIcon(chosen ? "chosen" : taken ? "blocked" : "add"));
            rows.push(row);
            return;
          }
          if (seen.has(s.family)) return;
          seen.add(s.family);
          const family = families.get(s.family);
          const hit = !query || normalize(family.title).includes(query) || family.members.some((m) => normalize(m.name).includes(query));
          if (hit) rows.push(...familyNodes(family));
        });
        if (!rows.length) return;
        const heading = document.createElement("p");
        heading.className = "sticky top-0 z-10 bg-cream pb-1 pt-4 text-xs font-semibold uppercase tracking-[0.12em] text-muted dark:bg-night dark:text-stone-300";
        heading.textContent = g.name;
        nodes.push(heading, ...rows);
      });
      if (!nodes.length) {
        const empty = document.createElement("p");
        empty.className = "py-10 text-center text-muted dark:text-stone-300";
        empty.textContent = "Нічого не знайдено. Спробуйте інше слово або напрям «Усі».";
        nodes.push(empty);
      }
      pickerList.replaceChildren(...nodes);
      const total = selected.reduce((sum, s) => sum + s.price, 0);
      picker.querySelector("[data-picker-count]").textContent = selected.length ? `Обрано: ${selected.length}` : "Нічого не обрано";
      const approx = selected.some((s) => s.undecided) ? "від " : "";
      picker.querySelector("[data-picker-total]").textContent = selected.length ? approx + formatUAH(total) : "";
    }

    function closePicker() {
      if (!picker.open || picker.classList.contains("is-closing")) return;
      picker.classList.add("is-closing");
      setTimeout(() => {
        picker.classList.remove("is-closing");
        picker.close();
      }, matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 180);
    }

    if (picker && typeof picker.showModal === "function") {
      el.open.addEventListener("click", () => {
        pickerSearch.value = "";
        pickerMessage("");
        expanded.clear();
        renderChips();
        renderPicker();
        pickerList.scrollTop = 0;
        document.documentElement.classList.add("overflow-hidden");
        picker.showModal();
        updateChipArrows();
        // на телефоні не відкриваємо клавіатуру одразу — спершу видно список
        if (matchMedia("(pointer: fine)").matches) pickerSearch.focus();
      });
      const focusIn = (selector) => pickerList.querySelector(selector)?.focus({ preventScroll: true });
      pickerList.addEventListener("click", (event) => {
        const familyRow = event.target.closest("button[data-family]");
        if (familyRow) {
          const key = familyRow.dataset.family;
          if (!expanded.delete(key)) expanded.add(key);
          renderPicker();
          focusIn(`button[data-family="${CSS.escape(key)}"]`);
          return;
        }
        const row = event.target.closest("button[data-id]");
        if (!row) return;
        const id = row.dataset.id;
        const family = byId.get(id)?.family;
        if (selected.some((s) => s.id === id)) {
          selected.splice(selected.findIndex((s) => s.id === id), 1);
          pickerMessage("");
          render();
        } else {
          pickerMessage(add(id));
        }
        if (family) expanded.delete(family); // варіант обрано — згортаємо
        renderPicker();
        focusIn(family ? `button[data-family="${CSS.escape(family)}"]` : `button[data-id="${CSS.escape(id)}"]`);
      });
      pickerSearch.addEventListener("input", () => {
        renderPicker();
        pickerList.scrollTop = 0;
      });
      picker.querySelectorAll("[data-picker-close]").forEach((b) => b.addEventListener("click", closePicker));
      picker.addEventListener("cancel", (event) => {
        event.preventDefault();
        closePicker();
      });
      picker.addEventListener("click", (event) => {
        if (event.target === picker) closePicker();
      });
      picker.addEventListener("close", () => {
        document.documentElement.classList.remove("overflow-hidden");
        el.open.focus();
      });
    }

    // ---------- Вікно підтвердження запису: ім'я, телефон, коментар ----------
    const dialog = document.getElementById("booking-dialog");
    const bookingForm = document.getElementById("booking-form");
    const reduceMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
    const bookingField = (id) => ({ input: document.getElementById(id), error: document.getElementById(`${id}-error`) });
    const nameField = bookingField("booking-name");
    const phoneField = bookingField("booking-phone");
    const showFieldError = (field, message) => setError(field.input, field.error, message);

    function normalizePhone(raw) {
      const digits = raw.replace(/\D/g, "");
      if (/^0\d{9}$/.test(digits)) return `+38${digits}`;
      if (/^380\d{9}$/.test(digits)) return `+${digits}`;
      return raw.trim();
    }
    function checkName() {
      const value = clean(nameField.input.value);
      const message = !value
        ? "Вкажіть ваше ім'я."
        : value.length < 2 || !NAME_RE.test(value)
          ? "Ім'я може містити лише літери, пробіл, апостроф або дефіс."
          : "";
      showFieldError(nameField, message);
      return !message;
    }
    function checkPhone() {
      const value = normalizePhone(phoneField.input.value);
      phoneField.input.value = value;
      const message = !value ? "Вкажіть номер телефону." : /^\+380\d{9}$/.test(value) ? "" : "Номер у форматі +380XXXXXXXXX.";
      showFieldError(phoneField, message);
      return !message;
    }

    function closeBooking() {
      if (!dialog.open || dialog.classList.contains("is-closing")) return;
      dialog.classList.add("is-closing");
      setTimeout(() => {
        dialog.classList.remove("is-closing");
        dialog.close();
      }, reduceMotion() ? 0 : 180);
    }

    function openBooking() {
      if (!selected.length || !dialog || typeof dialog.showModal !== "function") return;
      const recipient = recipientValue();
      const date = dateValue();
      if (recipient.error || date.error) return;
      const time = el.time ? el.time.value : "";
      const gift = el.gift && el.gift.checked;
      dialog.querySelector("[data-booking-summary]").replaceChildren(
        ...selected.map((s) => {
          const li = document.createElement("li");
          li.className = "flex justify-between gap-3";
          const name = document.createElement("span");
          name.textContent = s.name;
          const price = document.createElement("span");
          price.className = "shrink-0 font-semibold";
          price.textContent = (s.undecided ? "від " : "") + formatUAH(s.price);
          li.append(name, price);
          return li;
        })
      );
      const when = [date.value, time && `о ${time}`].filter(Boolean).join(" ") || "час узгодимо телефоном";
      dialog.querySelector("[data-booking-meta]").textContent =
        `Разом ${el.total.textContent} · ${el.duration.textContent} · ${when}` +
        (gift ? ` · сертифікат${recipient.value ? ` на ім'я ${recipient.value}` : ""}` : "");
      dialog.querySelector('[data-booking-step="form"]').classList.remove("hidden");
      dialog.querySelector('[data-booking-step="done"]').classList.add("hidden");
      [nameField, phoneField].forEach((f) => showFieldError(f, ""));
      document.documentElement.classList.add("overflow-hidden");
      dialog.showModal();
      nameField.input.focus();
    }

    function resetCalculator() {
      selected.splice(0);
      if (el.gift) el.gift.checked = false;
      if (el.recipient) el.recipient.value = "";
      if (el.date) el.date.value = "";
      if (el.time) el.time.value = "";
      syncFields();
      bookingForm.reset();
      render();
    }

    if (dialog && bookingForm) {
      bookingForm.addEventListener("submit", (event) => {
        event.preventDefault();
        const ok = [checkName(), checkPhone()];
        if (ok.includes(false)) {
          (ok[0] ? phoneField : nameField).input.focus();
          return;
        }
        const button = bookingForm.querySelector('[type="submit"]');
        button.disabled = true;
        button.textContent = "Перевіряємо…";
        setTimeout(() => {
          button.disabled = false;
          button.textContent = "Підтвердити запис";
          const name = clean(nameField.input.value);
          const title = dialog.querySelector("[data-booking-done-title]");
          title.textContent = `Дякуємо, ${name}!`;
          dialog.querySelector("[data-booking-done-text]").textContent =
            "Це демонстрація для навчального проєкту: дані нікуди не надсилаються. Щоб записатися насправді, зателефонуйте в салон.";
          dialog.querySelector('[data-booking-step="form"]').classList.add("hidden");
          dialog.querySelector('[data-booking-step="done"]').classList.remove("hidden");
          title.focus();
          resetCalculator();
        }, 600);
      });
      nameField.input.addEventListener("blur", () => nameField.input.value && checkName());
      phoneField.input.addEventListener("blur", () => phoneField.input.value && checkPhone());
      [nameField, phoneField].forEach((f) =>
        f.input.addEventListener("input", () => f.input.getAttribute("aria-invalid") === "true" && showFieldError(f, ""))
      );
      dialog.querySelectorAll("[data-booking-close]").forEach((b) => b.addEventListener("click", closeBooking));
      dialog.addEventListener("cancel", (event) => {
        event.preventDefault();
        closeBooking();
      });
      dialog.addEventListener("click", (event) => {
        if (event.target === dialog) closeBooking();
      });
      dialog.addEventListener("close", () => {
        document.documentElement.classList.remove("overflow-hidden");
        (el.send.disabled ? el.open : el.send).focus();
      });
    }

    el.form.addEventListener("submit", (event) => event.preventDefault());
    if (el.gift) el.gift.addEventListener("change", render);
    if (el.recipient) el.recipient.addEventListener("input", render);
    // Телефон: системний список часу (на Android — темний на весь екран) замінено кнопками.
    // Значення зберігається в тому самому <select>, тому решта логіки не змінюється.
    const timeGrid = document.querySelector('[data-calc="time-grid"]');
    if (timeGrid && el.time) {
      [...el.time.options].forEach((option) => {
        const label = document.createElement("label");
        const input = Object.assign(document.createElement("input"), { type: "radio", name: "time-choice", value: option.value, checked: option.selected });
        input.addEventListener("change", () => { el.time.value = input.value; });
        const text = document.createElement("span");
        text.textContent = option.textContent;
        label.append(input, text);
        timeGrid.append(label);
      });
    }
    function syncFields() {
      if (el.date) el.date.classList.toggle("is-empty", !el.date.value);
      if (timeGrid && el.time) timeGrid.querySelectorAll("input").forEach((i) => { i.checked = i.value === el.time.value; });
    }
    syncFields();
    if (el.time) el.time.addEventListener("change", syncFields);
    if (el.date) {
      el.date.addEventListener("input", syncFields);
      el.date.addEventListener("change", syncFields);
      el.date.min = todayISO();
      el.date.addEventListener("input", render);
      el.date.addEventListener("change", render);
    }
    el.send.addEventListener("click", openBooking);

    render();
  }

  // Запуск відкладено: калькулятор внизу сторінки й не має гальмувати перший екран.
  let started = false;
  const run = () => {
    if (started) return;
    started = true;
    document.querySelectorAll("[data-visit-calculator]").forEach(initCalculator);
  };
  const start = () => {
    const root = document.querySelector("[data-visit-calculator]");
    if (!root || !("IntersectionObserver" in window)) return run();
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      observer.disconnect();
      run();
    }, { rootMargin: "800px 0px" });
    observer.observe(root);
    ["pointerdown", "keydown"].forEach((type) => window.addEventListener(type, run, { once: true, capture: true }));
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
