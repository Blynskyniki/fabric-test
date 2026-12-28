import { describe, it } from "node:test";
import assert from "node:assert/strict";

import {
  calculateCeiling,
  parseNumber,
  parsePrice,
  buildPrices,
  validateInput,
  formatRub,
  formatMeters,
  formatQuantity,
  DEFAULT_PRICES,
  DEFAULT_STATE,
} from "./pricing.mjs";

describe("parseNumber", () => {
  it("разбирает целые и дробные числа с точкой и запятой", () => {
    assert.equal(parseNumber("4"), 4);
    assert.equal(parseNumber("4,5"), 4.5);
    assert.equal(parseNumber("4.5"), 4.5);
    assert.equal(parseNumber(" 3,25 "), 3.25);
    assert.equal(parseNumber(6), 6);
  });

  it("поддерживает пробелы между разрядами", () => {
    assert.equal(parseNumber("1 200,5"), 1200.5);
    assert.equal(parseNumber("1\u00a0000"), 1000);
  });

  it("возвращает NaN для пустых и некорректных значений", () => {
    assert.ok(Number.isNaN(parseNumber("")));
    assert.ok(Number.isNaN(parseNumber("   ")));
    assert.ok(Number.isNaN(parseNumber("abc")));
    assert.ok(Number.isNaN(parseNumber("4,5,1")));
    assert.ok(Number.isNaN(parseNumber("1.2.3")));
    assert.ok(Number.isNaN(parseNumber("4 м")));
    assert.ok(Number.isNaN(parseNumber(null)));
    assert.ok(Number.isNaN(parseNumber(Infinity)));
  });
});

describe("parsePrice и buildPrices", () => {
  it("возвращает цену по умолчанию при некорректном вводе", () => {
    assert.equal(parsePrice("", 800), 800);
    assert.equal(parsePrice("-5", 800), 800);
    assert.equal(parsePrice("abc", 800), 800);
    assert.equal(parsePrice("950", 800), 950);
    assert.equal(parsePrice(0, 800), 0);
  });

  it("собирает прайс с переопределениями", () => {
    const prices = buildPrices({ textures: { matte: "1000" }, light: "600", led: "800" });
    assert.deepEqual(prices, {
      textures: { matte: 1000, satin: 950, gloss: 1100 },
      light: 600,
      led: 800,
    });
  });
});

describe("calculateCeiling — критерии приёмки", () => {
  it("4 × 3 м, матовая, 4 светильника, без подсветки → 12 м², 14 м, 11 600 ₽", () => {
    const res = calculateCeiling({
      width: 4,
      length: 3,
      texture: "matte",
      lights: 4,
      led: false,
    });
    assert.equal(res.ok, true);
    assert.equal(res.area, 12);
    assert.equal(res.perimeter, 14);
    assert.equal(res.total, 11600);
  });

  it("5 × 3 м, матовая, 4 светильника → 14 000 ₽", () => {
    const res = calculateCeiling({
      width: 5,
      length: 3,
      texture: "matte",
      lights: 4,
      led: false,
    });
    assert.equal(res.ok, true);
    assert.equal(res.total, 14000);
  });

  it("4 × 3 м с подсветкой по периметру → 22 100 ₽", () => {
    const res = calculateCeiling({
      width: 4,
      length: 3,
      texture: "matte",
      lights: 4,
      led: true,
    });
    assert.equal(res.ok, true);
    assert.equal(res.area, 12);
    assert.equal(res.perimeter, 14);
    assert.equal(res.total, 22100);
  });

  it("поддерживает запятую в размерах: 4,5 × 3,2 м", () => {
    const res = calculateCeiling({
      width: "4,5",
      length: "3,2",
      texture: "matte",
      lights: 4,
      led: false,
    });
    assert.equal(res.ok, true);
    assert.equal(res.area, 14.4);
    assert.equal(res.perimeter, 15.4);
    // 14.4 × 800 = 11520 + 2000
    assert.equal(res.total, 13520);
  });

  it("сатиновая и глянцевая фактуры считаются по своим ценам", () => {
    const satin = calculateCeiling({ width: 4, length: 3, texture: "satin", lights: 0, led: false });
    assert.equal(satin.total, 11400);
    const gloss = calculateCeiling({ width: 4, length: 3, texture: "gloss", lights: 0, led: false });
    assert.equal(gloss.total, 13200);
  });

  it("использует цены из переопределений", () => {
    const res = calculateCeiling(
      { width: 4, length: 3, texture: "matte", lights: 4, led: true },
      { textures: { matte: 1000 }, light: 700, led: 500 },
    );
    assert.equal(res.ok, true);
    // 12×1000 + 4×700 + 14×500 = 12000 + 2800 + 7000
    assert.equal(res.total, 21800);
  });

  it("игнорирует невалидные цены, откатываясь к значениям по умолчанию", () => {
    const res = calculateCeiling(
      { width: 4, length: 3, texture: "matte", lights: 4, led: false },
      { textures: { matte: "" }, light: "-10", led: "abc" },
    );
    assert.equal(res.ok, true);
    assert.equal(res.total, 11600);
  });
});

describe("calculateCeiling — валидация", () => {
  const expectInvalid = (input, field) => {
    const res = calculateCeiling(input);
    assert.equal(res.ok, false, `ожидался отказ для ${JSON.stringify(input)}`);
    assert.ok(res.errors.includes(field), `ожидалась ошибка ${field}, получено ${res.errors}`);
  };

  it("не выдаёт смету при пустых размерах", () => {
    expectInvalid({ width: "", length: 3, texture: "matte", lights: 4, led: false }, "width");
    expectInvalid({ width: 4, length: "  ", texture: "matte", lights: 4, led: false }, "length");
    expectInvalid({ width: "", length: "", texture: "matte", lights: 4, led: false }, "width");
  });

  it("не выдаёт смету при нулевых и отрицательных размерах", () => {
    expectInvalid({ width: 0, length: 3, texture: "matte", lights: 4, led: false }, "width");
    expectInvalid({ width: 4, length: -2, texture: "matte", lights: 4, led: false }, "length");
    expectInvalid({ width: "-4,5", length: 3, texture: "matte", lights: 4, led: false }, "width");
  });

  it("не выдаёт смету при дробном количестве светильников", () => {
    expectInvalid({ width: 4, length: 3, texture: "matte", lights: 2.5, led: false }, "lights");
    expectInvalid({ width: 4, length: 3, texture: "matte", lights: "4,5", led: false }, "lights");
  });

  it("не выдаёт смету при отрицательном количестве светильников и неверной фактуре", () => {
    expectInvalid({ width: 4, length: 3, texture: "matte", lights: -1, led: false }, "lights");
    expectInvalid({ width: 4, length: 3, texture: "bubble", lights: 4, led: false }, "texture");
  });

  it("допускает ноль светильников", () => {
    const res = calculateCeiling({ width: 4, length: 3, texture: "matte", lights: 0, led: false });
    assert.equal(res.ok, true);
    assert.equal(res.total, 9600);
  });

  it("validateInput и calculateCeiling согласованы", () => {
    assert.deepEqual(validateInput({ width: 4, length: 3, texture: "matte", lights: 4 }), {
      ok: true,
      width: 4,
      length: 3,
      texture: "matte",
      lights: 4,
      led: false,
    });
  });
});

describe("форматирование", () => {
  it("formatRub: пробелы между разрядами и знак рубля", () => {
    assert.equal(formatRub(11600), "11 600 ₽");
    assert.equal(formatRub(800), "800 ₽");
    assert.equal(formatRub(1234567), "1 234 567 ₽");
    assert.equal(formatRub(11600.5), "11 600,50 ₽");
    assert.equal(formatRub(0), "0 ₽");
  });

  it("formatMeters и formatQuantity: запятая как разделитель", () => {
    assert.equal(formatMeters(4), "4 м");
    assert.equal(formatMeters(4.5), "4,5 м");
    assert.equal(formatQuantity(12.25), "12,25");
  });
});

describe("начальное состояние по умолчанию", () => {
  it("4 × 3 м, матовая, 4 светильника, без подсветки → 11 600 ₽", () => {
    const res = calculateCeiling(DEFAULT_STATE);
    assert.equal(res.ok, true);
    assert.equal(res.area, 12);
    assert.equal(res.perimeter, 14);
    assert.equal(res.total, 11600);
    assert.equal(DEFAULT_PRICES.textures.matte, 800);
  });
});
