import {
  DEFAULT_PRICES,
  DEFAULT_STATE,
  TEXTURE_LABELS,
  buildPrices,
  calculateCeiling,
  errorMessage,
  formatMeters,
  formatPriceInput,
  formatQuantity,
  formatRub,
} from "./pricing.mjs";

const SVG_NS = "http://www.w3.org/2000/svg";

const els = {
  form: document.getElementById("calcForm"),
  width: document.getElementById("width"),
  length: document.getElementById("length"),
  lights: document.getElementById("lights"),
  led: document.getElementById("led"),
  widthError: document.getElementById("widthError"),
  lengthError: document.getElementById("lengthError"),
  lightsError: document.getElementById("lightsError"),
  resultError: document.getElementById("resultError"),
  resultErrorText: document.getElementById("resultErrorText"),
  estimate: document.getElementById("estimate"),
  planSvg: document.getElementById("planSvg"),
  areaValue: document.getElementById("areaValue"),
  perimeterValue: document.getElementById("perimeterValue"),
  textureValue: document.getElementById("textureValue"),
  estimateRows: document.getElementById("estimateRows"),
  totalValue: document.getElementById("totalValue"),
  resetBtn: document.getElementById("resetBtn"),
  printBtn: document.getElementById("printBtn"),
};

const textureInputs = Array.from(document.querySelectorAll('input[name="texture"]'));
const priceInputs = new Map(
  Array.from(document.querySelectorAll("[data-price-input]")).map((input) => [
    input.dataset.priceInput,
    input,
  ]),
);
const priceLabels = Array.from(document.querySelectorAll("[data-price-texture]"));
const ledPriceLabel = document.querySelector('[data-price="led"]');

/** Читает текущие цены из полей редактора. */
function readPriceOverrides() {
  const textures = {};
  for (const key of Object.keys(DEFAULT_PRICES.textures)) {
    textures[key] = priceInputs.get(key)?.value ?? DEFAULT_PRICES.textures[key];
  }
  return {
    textures,
    light: priceInputs.get("light")?.value ?? DEFAULT_PRICES.light,
    led: priceInputs.get("led")?.value ?? DEFAULT_PRICES.led,
  };
}

/** Синхронизирует подписи цен в интерфейсе с действующим прайсом. */
function syncPriceLabels(prices) {
  for (const label of priceLabels) {
    const key = label.dataset.priceTexture;
    label.textContent = formatQuantity(prices.textures[key]);
  }
  if (ledPriceLabel) ledPriceLabel.textContent = formatQuantity(prices.led);
}

/** Читает параметры формы. */
function readFormState() {
  const texture = textureInputs.find((input) => input.checked)?.value ?? "";
  return {
    width: els.width.value,
    length: els.length.value,
    texture,
    lights: els.lights.value,
    led: els.led.checked,
  };
}

/** Показывает ошибку у поля или очищает её. */
function setFieldError(input, errorEl, message) {
  if (message) {
    input.setAttribute("aria-invalid", "true");
    errorEl.textContent = message;
  } else {
    input.removeAttribute("aria-invalid");
    errorEl.textContent = "";
  }
}

/** Отрисовывает схему помещения в SVG. */
function renderPlan({ width, length, lights, led, area }) {
  const svg = els.planSvg;
  while (svg.firstChild) svg.removeChild(svg.firstChild);

  const W = 420;
  const H = 320;
  const marginX = 62;
  const marginTop = 44;
  const marginBottom = 64;
  const availW = W - marginX * 2;
  const availH = H - marginTop - marginBottom;

  // Масштаб сохраняет пропорции комнаты и вписывает её в доступную область.
  const scale = Math.min(availW / width, availH / length);
  const roomW = width * scale;
  const roomH = length * scale;
  const x = (W - roomW) / 2;
  const y = marginTop + (availH - roomH) / 2;

  const add = (tag, attrs = {}, text = null) => {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
    if (text !== null) node.textContent = text;
    svg.appendChild(node);
    return node;
  };

  // Пятно потолка с тонкой сеткой для наглядности.
  add("rect", {
    x,
    y,
    width: roomW,
    height: roomH,
    class: "plan__floor",
    rx: 2,
  });

  // Подсветка по периметру: смещённый внутрь пунктирный контур.
  if (led) {
    const inset = Math.min(10, roomW / 8, roomH / 8);
    add("rect", {
      x: x + inset,
      y: y + inset,
      width: Math.max(0, roomW - inset * 2),
      height: Math.max(0, roomH - inset * 2),
      class: "plan__led",
      rx: 2,
    });
  }

  // Стены комнаты.
  add("rect", {
    x,
    y,
    width: roomW,
    height: roomH,
    class: "plan__wall",
    rx: 2,
  });

  // Площадь в центре (под светильниками не прячем — выводим мелко у нижнего края).
  add(
    "text",
    { x: x + roomW / 2, y: y + roomH - 12, class: "plan__area" },
    `${formatQuantity(area)} м²`,
  );

  // Светильники: сетка на потолке. Слишком большое количество на схеме
  // ограничиваем, чтобы она оставалась читаемой (точная цифра есть в смете).
  const shownLights = Math.min(lights, 60);
  const cols = Math.max(1, Math.round(Math.sqrt(shownLights * (roomW / Math.max(roomH, 1)))));
  const rows = Math.max(1, Math.ceil(shownLights / cols));
  const padX = Math.min(roomW * 0.22, 60);
  const padY = Math.min(roomH * 0.22, 60);
  const innerX0 = x + padX;
  const innerX1 = x + roomW - padX;
  const innerY0 = y + padY;
  const innerY1 = y + roomH - padY;
  const stepX = cols > 1 ? (innerX1 - innerX0) / (cols - 1) : 0;
  const stepY = rows > 1 ? (innerY1 - innerY0) / (rows - 1) : 0;
  const radius = Math.max(3.5, Math.min(7, Math.min(roomW, roomH) / 22));

  for (let i = 0; i < shownLights; i += 1) {
    const row = Math.floor(i / cols);
    const col = i % cols;
    const cx = cols > 1 ? innerX0 + col * stepX : (x + roomW / 2);
    const cy = rows > 1 ? innerY0 + row * stepY : (y + roomH / 2);
    add("circle", { cx, cy, r: radius * 2.2, class: "plan__lamp-glow" });
    add("circle", { cx, cy, r: radius, class: "plan__lamp" });
  }

  // Горизонтальный размер (ширина) под комнатой.
  const dimY = y + roomH + 24;
  add("line", { x1: x, y1: dimY, x2: x + roomW, y2: dimY, class: "plan__dim" });
  add("line", { x1: x, y1: dimY - 5, x2: x, y2: dimY + 5, class: "plan__tick" });
  add("line", {
    x1: x + roomW,
    y1: dimY - 5,
    x2: x + roomW,
    y2: dimY + 5,
    class: "plan__tick",
  });
  add(
    "text",
    { x: x + roomW / 2, y: dimY + 20, class: "plan__label" },
    formatMeters(width),
  );

  // Вертикальный размер (длина) слева от комнаты.
  const dimX = x - 24;
  add("line", { x1: dimX, y1: y, x2: dimX, y2: y + roomH, class: "plan__dim" });
  add("line", { x1: dimX - 5, y1: y, x2: dimX + 5, y2: y, class: "plan__tick" });
  add("line", {
    x1: dimX - 5,
    y1: y + roomH,
    x2: dimX + 5,
    y2: y + roomH,
    class: "plan__tick",
  });
  const lengthLabel = add(
    "text",
    {
      x: dimX - 10,
      y: y + roomH / 2,
      class: "plan__label",
      transform: `rotate(-90 ${dimX - 10} ${y + roomH / 2})`,
    },
    formatMeters(length),
  );
  lengthLabel.setAttribute("dominant-baseline", "middle");

  // Подпись фактуры не нужна на схеме — она есть в метриках.
}

/** Отрисовывает строки таблицы сметы. */
function renderRows(items) {
  els.estimateRows.replaceChildren();
  for (const item of items) {
    const tr = document.createElement("tr");

    const titleCell = document.createElement("td");
    const title = document.createElement("span");
    title.className = "item-title";
    title.textContent = item.title;
    const detail = document.createElement("span");
    detail.className = "item-detail";
    detail.textContent = item.detail;
    titleCell.append(title, detail);

    const qty = document.createElement("td");
    qty.className = "num";
    qty.textContent = item.quantity;

    const price = document.createElement("td");
    price.className = "num";
    price.textContent = formatRub(item.unitPrice);

    const total = document.createElement("td");
    total.className = "num";
    total.textContent = formatRub(item.total);

    tr.append(titleCell, qty, price, total);
    els.estimateRows.appendChild(tr);
  }
}

/** Полный пересчёт и обновление интерфейса. */
function recalculate() {
  const state = readFormState();
  const overrides = readPriceOverrides();
  const result = calculateCeiling(state, overrides);

  if (!result.ok) {
    setFieldError(els.width, els.widthError, result.errors.includes("width") ? errorMessage("width") : "");
    setFieldError(els.length, els.lengthError, result.errors.includes("length") ? errorMessage("length") : "");
    setFieldError(els.lights, els.lightsError, result.errors.includes("lights") ? errorMessage("lights") : "");

    els.estimate.hidden = true;
    els.resultError.hidden = false;
    els.resultErrorText.textContent =
      result.errors.map(errorMessage).join(". ") + ".";
    return;
  }

  setFieldError(els.width, els.widthError, "");
  setFieldError(els.length, els.lengthError, "");
  setFieldError(els.lights, els.lightsError, "");

  // Подписи цен показываем с учётом отката к значениям по умолчанию.
  syncPriceLabels(buildPrices(overrides));

  els.resultError.hidden = true;
  els.estimate.hidden = false;

  els.areaValue.textContent = `${formatQuantity(result.area)} м²`;
  els.perimeterValue.textContent = formatMeters(result.perimeter);
  els.textureValue.textContent = result.textureLabel;
  els.totalValue.textContent = formatRub(result.total);

  renderRows(result.items);
  renderPlan({
    width: result.width,
    length: result.length,
    lights: result.lights,
    led: result.led,
    area: result.area,
  });
}

/** Сбрасывает форму к начальному примеру и ценам по умолчанию. */
function resetForm() {
  els.width.value = formatQuantity(DEFAULT_STATE.width);
  els.length.value = formatQuantity(DEFAULT_STATE.length);
  els.lights.value = String(DEFAULT_STATE.lights);
  els.led.checked = DEFAULT_STATE.led;

  for (const input of textureInputs) {
    input.checked = input.value === DEFAULT_STATE.texture;
  }

  for (const key of Object.keys(DEFAULT_PRICES.textures)) {
    if (priceInputs.has(key)) {
      priceInputs.get(key).value = formatPriceInput(DEFAULT_PRICES.textures[key]);
    }
  }
  if (priceInputs.has("light")) {
    priceInputs.get("light").value = formatPriceInput(DEFAULT_PRICES.light);
  }
  if (priceInputs.has("led")) {
    priceInputs.get("led").value = formatPriceInput(DEFAULT_PRICES.led);
  }

  syncPriceLabels(DEFAULT_PRICES);
  recalculate();
}

// Мгновенный пересчёт на любые изменения формы и цен.
els.form.addEventListener("input", recalculate);
els.form.addEventListener("change", recalculate);
els.resetBtn.addEventListener("click", resetForm);

els.printBtn.addEventListener("click", () => {
  if (typeof window.print === "function") window.print();
});

// Начальный расчёт по значениям из разметки.
recalculate();

export { TEXTURE_LABELS };
