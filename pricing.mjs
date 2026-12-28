/**
 * Расчёт натяжного потолка.
 * Чистый ES-модуль без зависимостей: используется и в браузере, и в тестах.
 *
 * Цены учебные. Все суммы — в рублях.
 */

/** Цены по умолчанию (₽). */
export const DEFAULT_PRICES = Object.freeze({
  /** Фактура полотна, ₽ за м² (монтаж включён). */
  textures: Object.freeze({
    matte: 800,
    satin: 950,
    gloss: 1100,
  }),
  /** Точечный светильник, ₽ за шт. */
  light: 500,
  /** Подсветка по периметру, ₽ за пог. м. */
  led: 750,
});

/** Названия фактур для интерфейса и сметы. */
export const TEXTURE_LABELS = Object.freeze({
  matte: "Матовая",
  satin: "Сатиновая",
  gloss: "Глянцевая",
});

/** Начальный пример. */
export const DEFAULT_STATE = Object.freeze({
  width: 4,
  length: 3,
  texture: "matte",
  lights: 4,
  led: false,
});

/**
 * Разбирает число из строки или числа.
 * Поддерживает запятую как десятичный разделитель и пробелы в разрядах ("1 200,5").
 * Возвращает NaN для пустых, нечисловых и неоднозначных значений.
 *
 * @param {string|number} input
 * @returns {number} конечное число или NaN
 */
export function parseNumber(input) {
  if (typeof input === "number") {
    return Number.isFinite(input) ? input : NaN;
  }
  if (typeof input !== "string") return NaN;

  let text = input.trim();
  if (!text) return NaN;

  // Пробелы (обычные, неразрывные, узкие) внутри числа — разделители разрядов.
  text = text.replace(/[\s\u00a0\u202f]+/g, "");
  // Запятая — десятичный разделитель; несколько разделителей — ошибка.
  if ((text.match(/[.,]/g) || []).length > 1) return NaN;
  text = text.replace(",", ".");

  if (!/^[+-]?(\d+(\.\d*)?|\.\d+)$/.test(text)) return NaN;

  const value = Number(text);
  return Number.isFinite(value) ? value : NaN;
}

/**
 * Проверяет и нормализует цену. Цена должна быть конечным неотрицательным числом.
 * Невалидное значение заменяется на значение по умолчанию.
 *
 * @param {string|number} input
 * @param {number} fallback
 * @returns {number}
 */
export function parsePrice(input, fallback) {
  const value = parseNumber(input);
  return Number.isFinite(value) && value >= 0 ? value : fallback;
}

/**
 * Собирает полный прайс: фактуры + светильник + подсветка.
 * Принимает частичные переопределения (например, из полей формы).
 *
 * @param {object} [overrides]
 * @returns {{textures: {matte: number, satin: number, gloss: number}, light: number, led: number}}
 */
export function buildPrices(overrides = {}) {
  const textures = overrides.textures || {};
  return {
    textures: {
      matte: parsePrice(textures.matte, DEFAULT_PRICES.textures.matte),
      satin: parsePrice(textures.satin, DEFAULT_PRICES.textures.satin),
      gloss: parsePrice(textures.gloss, DEFAULT_PRICES.textures.gloss),
    },
    light: parsePrice(overrides.light, DEFAULT_PRICES.light),
    led: parsePrice(overrides.led, DEFAULT_PRICES.led),
  };
}

/**
 * Причина, по которой нельзя построить смету.
 *
 * @typedef {"width"|"length"|"texture"|"lights"} InvalidField
 */

/**
 * Проверяет входные данные. Возвращает объект с ошибками по полям.
 * Смета строится только если ошибок нет.
 *
 * @param {object} input
 * @returns {{ok: true, width: number, length: number, texture: string, lights: number, led: boolean} | {ok: false, errors: InvalidField[]}}
 */
export function validateInput(input = {}) {
  const errors = [];

  const width = parseNumber(input.width);
  const length = parseNumber(input.length);
  const lights = parseNumber(input.lights);
  const texture = input.texture;
  const led = Boolean(input.led);

  if (!Number.isFinite(width) || width <= 0) errors.push("width");
  if (!Number.isFinite(length) || length <= 0) errors.push("length");
  if (typeof texture !== "string" || !Object.hasOwn(DEFAULT_PRICES.textures, texture)) {
    errors.push("texture");
  }
  if (!Number.isInteger(lights) || lights < 0) errors.push("lights");

  if (errors.length) return { ok: false, errors };
  return { ok: true, width, length, texture, lights, led };
}

/**
 * Основной расчёт.
 *
 * Площадь = ширина × длина.
 * Периметр = 2 × (ширина + длина).
 * Полотно = площадь × цена фактуры (монтаж включён).
 * Светильники = количество × цена.
 * Подсветка = периметр × цена (если включена).
 *
 * @param {object} input — width, length (число или строка с запятой), texture, lights, led
 * @param {object} [priceOverrides] — частичные переопределения цен
 * @returns {{
 *   ok: true,
 *   width: number, length: number, texture: string, textureLabel: string,
 *   lights: number, led: boolean,
 *   area: number, perimeter: number,
 *   prices: {fabric: number, light: number, led: number},
 *   items: Array<{key: string, title: string, detail: string, quantity: string, unitPrice: number, total: number}>,
 *   total: number
 * } | {ok: false, errors: InvalidField[]}}
 */
export function calculateCeiling(input, priceOverrides) {
  const checked = validateInput(input);
  if (!checked.ok) return checked;

  const prices = buildPrices(priceOverrides);
  const { width, length, texture, lights, led } = checked;
  const textureLabel = TEXTURE_LABELS[texture];
  const fabricPrice = prices.textures[texture];

  const area = round2(width * length);
  const perimeter = round2(2 * (width + length));

  const fabricTotal = area * fabricPrice;
  const lightsTotal = lights * prices.light;
  const ledTotal = led ? perimeter * prices.led : 0;

  const items = [
    {
      key: "fabric",
      title: `Полотно «${textureLabel.toLowerCase()}» с монтажом`,
      detail: `${formatQuantity(area)} м² × ${fabricPrice} ₽`,
      quantity: `${formatQuantity(area)} м²`,
      unitPrice: fabricPrice,
      total: round2(fabricTotal),
    },
    {
      key: "lights",
      title: "Точечные светильники",
      detail: `${lights} шт. × ${prices.light} ₽`,
      quantity: `${lights} шт.`,
      unitPrice: prices.light,
      total: round2(lightsTotal),
    },
    {
      key: "led",
      title: "Подсветка по периметру",
      detail: led ? `${formatQuantity(perimeter)} пог. м × ${prices.led} ₽` : "не выбрана",
      quantity: led ? `${formatQuantity(perimeter)} пог. м` : "—",
      unitPrice: prices.led,
      total: round2(ledTotal),
    },
  ];

  return {
    ok: true,
    width,
    length,
    texture,
    textureLabel,
    lights,
    led,
    area,
    perimeter,
    prices: { fabric: fabricPrice, light: prices.light, led: prices.led },
    items,
    total: round2(fabricTotal + lightsTotal + ledTotal),
  };
}

/** Округление до копеек (2 знака) для денег и до сотых для метрики. */
export function round2(value) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * Форматирует сумму в рублях: пробелы между разрядами, копейки — только если есть.
 * 11600 → "11 600 ₽"
 * 11600.5 → "11 600,50 ₽"
 *
 * @param {number} value
 * @returns {string}
 */
export function formatRub(value) {
  if (!Number.isFinite(value)) return "—";
  const rounded = round2(value);
  const hasCents = Math.abs(rounded - Math.round(rounded)) > 1e-9;
  const fixed = rounded.toFixed(hasCents ? 2 : 0);
  const negative = fixed.startsWith("-");
  const [intPart, fracPart] = (negative ? fixed.slice(1) : fixed).split(".");
  const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  const body = fracPart ? `${grouped},${fracPart}` : grouped;
  return `${negative ? "−" : ""}${body} ₽`;
}

/**
 * Форматирует размер в метрах с запятой: 4 → "4 м", 4.5 → "4,5 м".
 *
 * @param {number} value
 * @returns {string}
 */
export function formatMeters(value) {
  return `${formatQuantity(value)} м`;
}

/**
 * Число без лишних нулей, с запятой: 12 → "12", 12.5 → "12,5".
 *
 * @param {number} value
 * @returns {string}
 */
export function formatQuantity(value) {
  if (!Number.isFinite(value)) return "—";
  const rounded = round2(value);
  return String(rounded).replace(".", ",");
}

/**
 * Форматирует цену для поля ввода (без валюты): 800 → "800", 800.5 → "800,5".
 *
 * @param {number} value
 * @returns {string}
 */
export function formatPriceInput(value) {
  return formatQuantity(value);
}

/**
 * Человекочитаемое сообщение об ошибке для поля.
 *
 * @param {InvalidField} field
 * @returns {string}
 */
export function errorMessage(field) {
  switch (field) {
    case "width":
      return "Ширина должна быть больше нуля";
    case "length":
      return "Длина должна быть больше нуля";
    case "texture":
      return "Выберите фактуру полотна";
    case "lights":
      return "Количество светильников — целое неотрицательное число";
    default:
      return "Проверьте значение";
  }
}
