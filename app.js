(function () {
  "use strict";

  const VERSION = "20260826t5";
  const KG_PER_JIN = 0.5;
  const STORAGE_KEY = "night-weight-planner.v1";

  const fieldIds = [
    "morning",
    "breakfastAfter",
    "dinnerBefore",
    "dinnerAfter",
    "targetReduction",
    "lossBeforeSleep",
    "sleepLoss"
  ];

  const emptyInputs = () => ({
    morning: "",
    breakfastAfter: "",
    dinnerBefore: "",
    dinnerAfter: "",
    targetReduction: "",
    lossBeforeSleep: "",
    sleepLoss: ""
  });

  const state = loadState();
  const els = {};

  document.addEventListener("DOMContentLoaded", init);

  function init() {
    [
      "entryDate",
      "nextMorning",
      "predictionDelta",
      "dinnerLimit",
      "dinnerStatus",
      "clothingWeight",
      "breakfastNet",
      "dinnerAfterNet",
      "totalLoss",
      "targetMorning",
      "dinnerActual",
      "savedClothing",
      "warningText",
      "historyList",
      "trendChart",
      "saveDefaults",
      "resetDay",
      "exportData",
      "predictionCard",
      "dinnerLimitCard"
    ].forEach((id) => {
      els[id] = document.getElementById(id);
    });
    fieldIds.forEach((id) => {
      els[id] = document.getElementById(id);
    });

    if (!state.currentDate) state.currentDate = todayKey();
    ensureDay(state.currentDate);
    hydrateInputs();
    bindEvents();
    recalc();
    registerServiceWorker();
  }

  function bindEvents() {
    els.entryDate.addEventListener("change", () => {
      persistVisibleDay();
      state.currentDate = els.entryDate.value || todayKey();
      ensureDay(state.currentDate);
      hydrateInputs();
      recalc();
    });

    fieldIds.forEach((id) => {
      els[id].addEventListener("input", () => {
        persistVisibleDay();
        recalc();
      });
    });

    document.querySelectorAll("[data-unit]").forEach((button) => {
      button.addEventListener("click", () => switchUnit(button.dataset.unit));
    });

    document.querySelectorAll("[data-tab-target]").forEach((button) => {
      button.addEventListener("click", () => switchTab(button.dataset.tabTarget));
    });

    els.saveDefaults.addEventListener("click", () => {
      const calc = getCalculations();
      if (isFiniteNumber(calc.clothingJin)) {
        state.defaults.clothingJin = round(calc.clothingJin, 2);
      }
      const targetReduction = toJin(readNumber("targetReduction"));
      const lossBeforeSleep = toJin(readNumber("lossBeforeSleep"));
      const sleepLoss = toJin(readNumber("sleepLoss"));
      if (isFiniteNumber(targetReduction)) {
        state.defaults.targetReductionJin = round(Math.max(0, targetReduction), 2);
      }
      if (isFiniteNumber(lossBeforeSleep)) {
        state.defaults.lossBeforeSleepJin = round(lossBeforeSleep, 2);
      }
      if (isFiniteNumber(sleepLoss)) {
        state.defaults.sleepLossJin = round(sleepLoss, 2);
      }
      saveState();
      recalc();
    });

    els.resetDay.addEventListener("click", () => {
      const day = ensureDay(state.currentDate);
      day.inputs = emptyInputs();
      applyDefaultsToVisibleInputs(day.inputs);
      hydrateInputs();
      saveState();
      recalc();
    });

    els.exportData.addEventListener("click", exportData);
  }

  function switchTab(nextTab) {
    const pages = document.querySelectorAll("[data-tab]");
    const pageExists = Array.from(pages).some((page) => page.dataset.tab === nextTab);
    if (!pageExists) return;

    pages.forEach((page) => {
      const active = page.dataset.tab === nextTab;
      page.hidden = !active;
      page.classList.toggle("is-active", active);
    });
    document.querySelectorAll("[data-tab-target]").forEach((button) => {
      button.classList.toggle("is-active", button.dataset.tabTarget === nextTab);
    });
    window.scrollTo(0, 0);
  }

  function loadState() {
    const fallback = {
      version: VERSION,
      unit: "jin",
      currentDate: todayKey(),
      defaults: {
        clothingJin: null,
        targetReductionJin: 0,
        lossBeforeSleepJin: 0.4,
        sleepLossJin: 0.8
      },
      days: {}
    };
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      return {
        ...fallback,
        ...parsed,
        defaults: { ...fallback.defaults, ...(parsed.defaults || {}) },
        days: parsed.days || {}
      };
    } catch (error) {
      return fallback;
    }
  }

  function saveState() {
    state.version = VERSION;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  function ensureDay(dateKey) {
    if (!state.days[dateKey]) {
      state.days[dateKey] = { date: dateKey, inputs: emptyInputs(), createdAt: new Date().toISOString() };
      applyDefaultsToVisibleInputs(state.days[dateKey].inputs);
    }
    return state.days[dateKey];
  }

  function applyDefaultsToVisibleInputs(inputs) {
    if (inputs.targetReduction === "" && isFiniteNumber(state.defaults.targetReductionJin)) {
      inputs.targetReduction = fromJin(state.defaults.targetReductionJin).toString();
    }
    if (inputs.lossBeforeSleep === "" && isFiniteNumber(state.defaults.lossBeforeSleepJin)) {
      inputs.lossBeforeSleep = fromJin(state.defaults.lossBeforeSleepJin).toString();
    }
    if (inputs.sleepLoss === "" && isFiniteNumber(state.defaults.sleepLossJin)) {
      inputs.sleepLoss = fromJin(state.defaults.sleepLossJin).toString();
    }
  }

  function hydrateInputs() {
    const day = ensureDay(state.currentDate);
    els.entryDate.value = state.currentDate;
    applyDefaultsToVisibleInputs(day.inputs);
    fieldIds.forEach((id) => {
      els[id].value = day.inputs[id] || "";
    });
    updateUnitButtons();
  }

  function persistVisibleDay() {
    const date = els.entryDate.value || state.currentDate || todayKey();
    const day = ensureDay(date);
    day.updatedAt = new Date().toISOString();
    fieldIds.forEach((id) => {
      day.inputs[id] = els[id].value;
    });
    saveState();
  }

  function switchUnit(nextUnit) {
    if (!["jin", "kg"].includes(nextUnit) || nextUnit === state.unit) return;
    persistVisibleDay();
    const oldUnit = state.unit;
    state.unit = nextUnit;

    Object.values(state.days).forEach((day) => {
      fieldIds.forEach((id) => {
        const numeric = parseLooseNumber(day.inputs[id]);
        if (!isFiniteNumber(numeric)) return;
        const jin = oldUnit === "kg" ? numeric / KG_PER_JIN : numeric;
        const converted = nextUnit === "kg" ? jin * KG_PER_JIN : jin;
        day.inputs[id] = formatPlain(converted);
      });
    });

    saveState();
    hydrateInputs();
    recalc();
  }

  function getCalculations() {
    const morningJin = toJin(readNumber("morning"));
    const breakfastAfterJin = toJin(readNumber("breakfastAfter"));
    const dinnerBeforeJin = toJin(readNumber("dinnerBefore"));
    const dinnerAfterJin = toJin(readNumber("dinnerAfter"));
    const rawTargetReductionJin = toJin(readNumber("targetReduction"));
    const targetReductionJin = isFiniteNumber(rawTargetReductionJin)
      ? Math.max(0, rawTargetReductionJin)
      : 0;
    const lossBeforeSleepJin = toJin(readNumber("lossBeforeSleep"));
    const sleepLossJin = toJin(readNumber("sleepLoss"));

    const clothingFromToday = allNumbers(morningJin, breakfastAfterJin)
      ? breakfastAfterJin - morningJin
      : null;
    const clothingJin = isFiniteNumber(clothingFromToday)
      ? clothingFromToday
      : state.defaults.clothingJin;
    const totalLossJin = sumKnown(lossBeforeSleepJin, sleepLossJin);
    const dinnerAfterNetJin = allNumbers(dinnerAfterJin, clothingJin)
      ? dinnerAfterJin - clothingJin
      : null;
    const nextMorningJin = allNumbers(dinnerAfterNetJin, totalLossJin)
      ? dinnerAfterNetJin - totalLossJin
      : null;
    const targetMorningJin = isFiniteNumber(morningJin)
      ? morningJin - targetReductionJin
      : null;
    const dinnerLimitRawJin = allNumbers(targetMorningJin, dinnerBeforeJin, totalLossJin)
      ? targetMorningJin - dinnerBeforeJin + totalLossJin
      : null;
    const dinnerLimitJin = isFiniteNumber(dinnerLimitRawJin) ? Math.max(0, dinnerLimitRawJin) : null;
    const dinnerActualJin = allNumbers(dinnerAfterNetJin, dinnerBeforeJin)
      ? dinnerAfterNetJin - dinnerBeforeJin
      : null;
    const predictionDeltaJin = allNumbers(nextMorningJin, targetMorningJin)
      ? nextMorningJin - targetMorningJin
      : null;

    return {
      morningJin,
      breakfastAfterJin,
      dinnerBeforeJin,
      dinnerAfterJin,
      targetReductionJin,
      lossBeforeSleepJin,
      sleepLossJin,
      clothingFromToday,
      clothingJin,
      totalLossJin,
      dinnerAfterNetJin,
      nextMorningJin,
      targetMorningJin,
      dinnerLimitRawJin,
      dinnerLimitJin,
      dinnerActualJin,
      predictionDeltaJin
    };
  }

  function recalc() {
    persistVisibleDay();
    const calc = getCalculations();

    if (isFiniteNumber(calc.clothingFromToday) && calc.clothingFromToday >= 0) {
      state.defaults.clothingJin = round(calc.clothingFromToday, 2);
      saveState();
    }

    setValue("clothingWeight", calc.clothingJin);
    setValue("breakfastNet", calc.morningJin);
    setValue("dinnerAfterNet", calc.dinnerAfterNetJin);
    setValue("totalLoss", calc.totalLossJin);
    setValue("targetMorning", calc.targetMorningJin);
    setValue("nextMorning", calc.nextMorningJin);
    els.dinnerLimit.textContent = displayFood(calc.dinnerLimitJin);
    els.dinnerActual.textContent = displayFood(calc.dinnerActualJin);

    els.savedClothing.textContent = `衣物默认 ${display(calc.clothingJin)}`;
    els.predictionDelta.textContent = isFiniteNumber(calc.predictionDeltaJin)
      ? `距明日目标${calc.predictionDeltaJin > 0 ? "高" : "低"} ${display(Math.abs(calc.predictionDeltaJin))}`
      : "等待完整输入";

    const overLimit = allNumbers(calc.dinnerActualJin, calc.dinnerLimitJin) &&
      calc.dinnerActualJin > calc.dinnerLimitJin;
    els.dinnerLimitCard.classList.toggle("alert", overLimit);
    els.warningText.hidden = !overLimit;
    if (overLimit) {
      const excess = calc.dinnerActualJin - calc.dinnerLimitJin;
      els.dinnerStatus.textContent = `已超 ${displayFood(excess)}`;
      els.warningText.textContent = `晚餐摄入食物重量已超过目标上限 ${displayFood(excess)}，按当前代谢值推算，明早可能高于明日目标体重。`;
    } else if (isFiniteNumber(calc.dinnerLimitRawJin) && calc.dinnerLimitRawJin < 0) {
      els.dinnerStatus.textContent = "晚餐前已无余量";
    } else if (isFiniteNumber(calc.dinnerActualJin) && isFiniteNumber(calc.dinnerLimitJin)) {
      const remain = calc.dinnerLimitJin - calc.dinnerActualJin;
      els.dinnerStatus.textContent = `仍有余量 ${displayFood(remain)}`;
    } else {
      els.dinnerStatus.textContent = "按目标守住上限";
    }

    renderHistory(calc);
  }

  function renderHistory(currentCalc) {
    const template = document.getElementById("historyItemTemplate");
    els.historyList.replaceChildren();
    const rows = Object.entries(state.days)
      .map(([date, day]) => ({ date, day, calc: calculateFromInputs(day.inputs) }))
      .filter((row) => hasAnyInput(row.day.inputs))
      .sort((a, b) => b.date.localeCompare(a.date));

    rows.forEach((row) => {
      const node = template.content.firstElementChild.cloneNode(true);
      node.querySelector(".item-date").textContent = row.date;
      node.querySelector(".item-line").textContent = historyLine(row.calc);
      const button = node.querySelector(".delete-history");
      button.addEventListener("click", () => {
        delete state.days[row.date];
        if (row.date === state.currentDate) {
          ensureDay(state.currentDate);
          hydrateInputs();
        }
        saveState();
        recalc();
      });
      els.historyList.appendChild(node);
    });

    if (!rows.length) {
      const empty = document.createElement("p");
      empty.className = "empty";
      empty.textContent = "暂无记录";
      els.historyList.appendChild(empty);
    }

    renderChart(rows.slice().reverse(), currentCalc);
  }

  function calculateFromInputs(inputs) {
    const oldValues = {};
    fieldIds.forEach((id) => {
      oldValues[id] = els[id] ? els[id].value : "";
      if (els[id]) els[id].value = inputs[id] || "";
    });
    const calc = getCalculations();
    fieldIds.forEach((id) => {
      if (els[id]) els[id].value = oldValues[id];
    });
    return calc;
  }

  function historyLine(calc) {
    const morning = display(calc.morningJin);
    const target = display(calc.targetMorningJin);
    const predicted = display(calc.nextMorningJin);
    const dinner = displayFood(calc.dinnerActualJin);
    return `晨起 ${morning} · 目标 ${target} · 晚餐 ${dinner} · 预测 ${predicted}`;
  }

  function renderChart(rows) {
    const svg = els.trendChart;
    svg.replaceChildren();
    const points = rows
      .map((row) => ({
        date: row.date,
        value: isFiniteNumber(row.calc.nextMorningJin) ? row.calc.nextMorningJin : row.calc.morningJin
      }))
      .filter((point) => isFiniteNumber(point.value));

    const make = (name, attrs) => {
      const el = document.createElementNS("http://www.w3.org/2000/svg", name);
      Object.entries(attrs).forEach(([key, value]) => el.setAttribute(key, value));
      return el;
    };

    svg.appendChild(make("rect", { x: 0, y: 0, width: 320, height: 120, fill: "#fbfcfa" }));
    [32, 60, 88].forEach((y) => {
      svg.appendChild(make("line", { x1: 16, y1: y, x2: 304, y2: y, stroke: "#dce4df", "stroke-width": 1 }));
    });

    if (points.length < 2) {
      const text = make("text", { x: 160, y: 64, "text-anchor": "middle", fill: "#617069", "font-size": 12 });
      text.textContent = "记录 2 天后显示趋势";
      svg.appendChild(text);
      return;
    }

    const values = points.map((point) => point.value);
    const min = Math.min(...values);
    const max = Math.max(...values);
    const spread = Math.max(0.6, max - min);
    const coords = points.map((point, index) => {
      const x = 20 + (index * 280) / Math.max(1, points.length - 1);
      const y = 96 - ((point.value - min) / spread) * 72;
      return { ...point, x, y };
    });

    const line = coords.map((point, index) => `${index === 0 ? "M" : "L"}${point.x.toFixed(1)},${point.y.toFixed(1)}`).join(" ");
    svg.appendChild(make("path", { d: line, fill: "none", stroke: "#12735f", "stroke-width": 3, "stroke-linecap": "round" }));
    coords.forEach((point) => {
      svg.appendChild(make("circle", { cx: point.x, cy: point.y, r: 4, fill: "#f4c542", stroke: "#12735f", "stroke-width": 2 }));
    });
  }

  function exportData() {
    const data = JSON.stringify(state, null, 2);
    const blob = new Blob([data], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `night-weight-planner-${todayKey()}.json`;
    link.click();
    URL.revokeObjectURL(url);
  }

  function readNumber(id) {
    return parseLooseNumber(els[id].value);
  }

  function parseLooseNumber(value) {
    if (value === null || value === undefined || value === "") return null;
    const normalized = String(value).trim().replace(/[，．。]/g, ".").replace(",", ".");
    if (!normalized) return null;
    const numeric = Number(normalized);
    return Number.isFinite(numeric) ? numeric : null;
  }

  function toJin(value) {
    if (!isFiniteNumber(value)) return null;
    return state.unit === "kg" ? value / KG_PER_JIN : value;
  }

  function fromJin(value) {
    if (!isFiniteNumber(value)) return null;
    return state.unit === "kg" ? value * KG_PER_JIN : value;
  }

  function display(value) {
    if (!isFiniteNumber(value)) return "--";
    const unit = state.unit === "kg" ? "公斤" : "斤";
    return `${formatPlain(fromJin(value))} ${unit}`;
  }

  function displayFood(valueJin) {
    if (!isFiniteNumber(valueJin)) return "--";
    return `${formatPlain(valueJin * 500)} 克`;
  }

  function setValue(id, value) {
    els[id].textContent = display(value);
  }

  function formatPlain(value) {
    if (!isFiniteNumber(value)) return "";
    return String(round(value, 2)).replace(/\.0$/, "");
  }

  function round(value, digits) {
    const factor = 10 ** digits;
    return Math.round((value + Number.EPSILON) * factor) / factor;
  }

  function sumKnown(...values) {
    const valid = values.filter(isFiniteNumber);
    return valid.length === values.length ? valid.reduce((sum, value) => sum + value, 0) : null;
  }

  function allNumbers(...values) {
    return values.every(isFiniteNumber);
  }

  function isFiniteNumber(value) {
    return typeof value === "number" && Number.isFinite(value);
  }

  function hasAnyInput(inputs) {
    return ["morning", "breakfastAfter", "dinnerBefore", "dinnerAfter"].some((id) => inputs[id] !== "");
  }

  function todayKey() {
    const now = new Date();
    const offset = now.getTimezoneOffset() * 60000;
    return new Date(now.getTime() - offset).toISOString().slice(0, 10);
  }

  function updateUnitButtons() {
    document.querySelectorAll("[data-unit]").forEach((button) => {
      button.classList.toggle("is-active", button.dataset.unit === state.unit);
    });
  }

  function registerServiceWorker() {
    if (!("serviceWorker" in navigator)) return;
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./sw.js").catch(() => {});
    });
  }
})();
