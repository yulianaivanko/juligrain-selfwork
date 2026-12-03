// Автотести сайту JuliGrain без залежностей: node tests/site.test.cjs
// Запускаються в GitHub Actions перед деплоєм; будь-яка помилка зупиняє реліз.
const fs = require("fs");
const path = require("path");
const assert = require("assert/strict");

const ROOT = path.resolve(__dirname, "..");
const read = (file) => fs.readFileSync(path.join(ROOT, file), "utf8");
const PAGES = ["index.html", "services.html", "booking.html", "about.html", "contacts.html", "privacy.html", "404.html"];
let passed = 0;
const failures = [];
function test(name, fn) {
  try {
    fn();
    passed++;
    console.log("  ✓", name);
  } catch (error) {
    failures.push(name);
    console.error("  ✗", name, "\n    ", error.message);
  }
}

console.log("data.json");
const data = JSON.parse(read("data.json"));
test("є послуги, відгуки та FAQ", () => {
  assert.ok(data.services.length >= 6);
  assert.ok(data.reviews.length >= 3);
  assert.ok(data.faq.length >= 3);
});
test("кожна позиція прайсу має назву й додатну ціну", () => {
  for (const s of data.services)
    for (const g of s.groups)
      for (const item of g.items) {
        assert.ok(item.name.trim(), `порожня назва в ${s.id}`);
        assert.ok(Number.isInteger(item.price) && item.price > 0, `ціна ${item.name}`);
        assert.ok(item.minutes === null || (Number.isInteger(item.minutes) && item.minutes > 0), `тривалість ${item.name}`);
      }
});
test("прайс: 178 позицій, у групі немає повторів, відомі одруки виправлено", () => {
  let total = 0;
  for (const s of data.services)
    for (const g of s.groups) {
      total += g.items.length;
      const keys = g.items.map((i) => `${i.name}|${i.price}|${i.minutes}`);
      assert.equal(new Set(keys).size, keys.length, `повтор у «${g.name}»`);
      for (const i of g.items) assert.doesNotMatch(i.name, /відроссло|нгітів|довжжина|PRX -T33|Rame Rame/, i.name);
    }
  assert.equal(total, 178);
});
test("категорії послуг збігаються з кнопками фільтра", () => {
  const filters = [...read("services.html").matchAll(/data-filter="(\w+)"/g)].map((m) => m[1]).filter((f) => f !== "all");
  for (const s of data.services) assert.ok(filters.includes(s.category), `немає фільтра для ${s.category}`);
});
test("зображення послуг існують у трьох розмірах", () => {
  for (const s of data.services)
    for (const suffix of ["", "-680w", "-480w"]) assert.ok(fs.existsSync(path.join(ROOT, `${s.image}${suffix}.webp`)), `${s.image}${suffix}.webp`);
});
test("рейтинги відгуків у межах 1–5", () => {
  for (const r of data.reviews) assert.ok(r.rating >= 1 && r.rating <= 5 && r.text && r.name);
});

for (const page of PAGES) {
  console.log(page);
  const html = read(page);
  test("lang, title, description, viewport", () => {
    assert.match(html, /<html lang="uk"/);
    assert.match(html, /<title>[^<]{10,70}<\/title>/);
    assert.match(html, /<meta name="description" content="[^"]{50,170}"/);
    assert.match(html, /<meta name="viewport"/);
  });
  test("рівно один h1", () => assert.equal((html.match(/<h1\b/g) || []).length, 1));
  test("унікальні id", () => {
    const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
    const dup = ids.filter((id, i) => ids.indexOf(id) !== i);
    assert.deepEqual(dup, []);
  });
  test("Open Graph і Twitter Card", () => {
    for (const tag of ["og:title", "og:description", "og:image", "og:url", "og:type", "og:locale", "og:image:alt"])
      assert.match(html, new RegExp(`property="${tag}"`), tag);
    assert.match(html, /name="twitter:card" content="summary_large_image"/);
    assert.match(html, /<link rel="canonical" href="https:\/\//);
  });
  test("перемикач теми й ранній скрипт теми", () => {
    assert.match(html, /data-theme-toggle/);
    assert.match(html, /localStorage\.getItem\("juligrain-theme"\)/);
    assert.match(html, /dark:/);
  });
  test("усі зображення мають alt", () => {
    const noAlt = [...html.matchAll(/<img\b[^>]*>/g)].filter((m) => !/\balt="/.test(m[0]));
    assert.equal(noAlt.length, 0);
  });
  test("локальні посилання та ресурси існують", () => {
    const refs = [...html.matchAll(/\b(?:href|src)="([^"#?]+)(?:[?#][^"]*)?"/g)].map((m) => m[1])
      .filter((u) => !/^(https?:|tel:|mailto:|data:)/.test(u));
    for (const ref of refs) assert.ok(fs.existsSync(path.join(ROOT, ref.replace(/^\//, ""))), `не знайдено ${ref}`);
  });
  test("зовнішні посилання з target=_blank мають rel=noopener", () => {
    const bad = [...html.matchAll(/<a\b[^>]*target="_blank"[^>]*>/g)].filter((m) => !/rel="[^"]*noopener/.test(m[0]));
    assert.equal(bad.length, 0);
  });
}

console.log("безпека");
test("у клієнтському коді немає токенів і ключів", () => {
  const files = ["js/app.js", "js/data.js", "js/widget.js", "assets/js/validation.js", "assets/js/plugins.js", ...PAGES];
  for (const f of files) assert.doesNotMatch(read(f), /(api[_-]?key|secret|token)\s*[:=]\s*["'][A-Za-z0-9_\-]{16,}/i, f);
});

console.log(`\n${passed} пройдено, ${failures.length} з помилками`);
if (failures.length) process.exit(1);
