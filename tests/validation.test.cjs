// Тести регулярних виразів форми зворотного зв'язку: беремо їх прямо з assets/js/validation.js,
// щоб тест перевіряв саме той код, що працює на сайті.
const fs = require("fs");
const path = require("path");
const assert = require("assert/strict");

const source = fs.readFileSync(path.join(__dirname, "../assets/js/validation.js"), "utf8");
const regex = (name) => {
  const m = source.match(new RegExp(`const ${name} = (\\/.+\\/[a-z]*);`));
  assert.ok(m, `не знайдено ${name}`);
  return eval(m[1]); // літерал регулярного виразу з нашого ж файлу
};
const EMAIL = regex("REGEX_EMAIL");
const PHONE = regex("REGEX_PHONE");
const NAME = regex("REGEX_NAME");

const cases = [
  [EMAIL, ["user@gmail.com", "iryna.k+salon@ukr.net", "a_b@lpnu.edu.ua"], ["user@", "@gmail.com", "user gmail.com", "user@mail", "юля@пошта.укр"]],
  [PHONE, ["+380671234567", "+380501112233"], ["0671234567", "+38067123456", "+3806712345678", "+380 67 123 45 67", "+380abcdefghi"]],
  // довжину імені (2–50 символів) перевіряє окрема умова LIMITS, тому тут лише допустимі символи
  [NAME, ["Ірина", "Анна-Марія", "Олег Петренко", "Ольга’s", "John"], ["", "Ірина1", "Ann--a", " Ірина", "<script>"]],
];
let count = 0;
for (const [re, good, bad] of cases) {
  for (const value of good) { assert.ok(re.test(value), `${re} має приймати «${value}»`); count++; }
  for (const value of bad) { assert.ok(!re.test(value), `${re} має відхиляти «${value}»`); count++; }
}
console.log(`validation regex: ${count} перевірок пройдено`);
