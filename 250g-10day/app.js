(function () {
  "use strict";

  const VERSION = "20260904t1";
  const STORAGE_KEY = "dinner-250-ten-day.v1";
  const fields = ["planDate", "startWeight", "dinnerGrams", "lossBeforeSleep", "sleepLoss"];
  const els = {};
  const state = loadState();

  document.addEventListener("DOMContentLoaded", init);

  function init() {
    [
      ...fields,
      "tenDayWeight",
      "tenDayStatus",
      "dailyDelta",
      "dailyStatus",
      "foodBadge",
      "foodJin",
      "totalLoss",
      "warningText",
      "savePlan",
      "resetToday",
      "projectionBadge",
      "projectionList",
      "trendChart",
      "historyList",
      "clearHistory"
    ].forEach((id) => {
      els[id] = document.getElementById(id);
    });

    hydrateInputs();
    bindEvents();
    recalc();
    registerServiceWorker();
  }

  function bindEvents() {
    fields.forEach((id) => {
      els[id].addEventListener("input", () => {
        persistDraft();
        recalc();
      });
      els[id].addEventListener("change", () => {
        persistDraft();
        recalc();
      });
    });

    document.querySelectorAll("[data-tab-target]").forEach((button) => {
      button.addEventListener("click", () => switchTab(button.dataset.tabTarget));
    });

    els.savePlan.addEventListener("click", savePlan);
    els.resetToday.addEventListener("click", () => {
      state.draft = defaultDraft();
      hydrateInputs();
      saveState();
      recalc();
    });
    els.clearHistory.addEventListener("click", () => {
      state.history = [];
      saveState();
      renderHistory();
    });
  }

  function loadState() {
    const fallback = {
      version: VERSION,
      draft: defaultDraft(),
      history: []
    };
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      return {
        ...fallback,
        ...parsed,
        draft: { ...fallback.draft, ...(parsed.draft || {}) },
        history: Array.isArray(parsed.history) ? parsed.history : []
      };
    } catch (error) {
      return fallback;
    }
  }

  function saveState() {
    state.version = VERSION;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  function defaultDraft() {
    return {
      planDate: todayKey(),
      startWeight: "",
      dinnerGrams: "250",
      lossBeforeSleep: "0.4",
      sleepLoss: "0.8"
    };
  }

  function hydrateInputs() {
    if (!state.draft.planDate) state.draft.planDate = todayKey();
    fields.forEach((id) => {
      els[id].value = state.draft[id] || "";
    });
  }

  function persistDraft() {
    fields.forEach((id) => {
      state.draft[id] = els[id].value;
    });
    saveState();
  }

  function getCalc() {
    const startWeight = parseLooseNumber(els.startWeight.value);
    const dinnerGrams = parseLooseNumber(els.dinnerGrams.value);
    const lossBeforeSleep = parseLooseNumber(els.lossBeforeSleep.value);
    const sleepLoss = parseLooseNumber(els.sleepLoss.value);
    const foodJin = isFiniteNumber(dinnerGrams) ? dinnerGrams / 500 : null;
    const totalLoss = allNumbers(lossBeforeSleep, sleepLoss) ? lossBeforeSleep + sleepLoss : null;
    const dailyChange = allNumbers(foodJin, totalLoss) ? foodJin - totalLoss : null;
    const tenDayWeight = allNumbers(startWeight, dailyChange) ? startWeight + dailyChange * 10 : null;
    const projection = [];

    if (allNumbers(startWeight, dailyChange)) {
      for (let day = 1; day <= 10; day += 1) {
        projection.push({
          day,
          date: addDaysKey(els.planDate.value || todayKey(), day),
          weight: round(startWeight + dailyChange * day, 2),
          change: round(dailyChange * day, 2)
        });
      }
    }

    return {
      startWeight,
      dinnerGrams,
      foodJin,
      lossBeforeSleep,
      sleepLoss,
      totalLoss,
      dailyChange,
      tenDayWeight,
      projection
    };
  }

  function recalc() {
    const calc = getCalc();
    els.foodBadge.textContent = isFiniteNumber(calc.dinnerGrams) ? `${formatPlain(calc.dinnerGrams)} 克` : "--";
    els.foodJin.textContent = isFiniteNumber(calc.foodJin) ? `${formatPlain(calc.foodJin)} 斤` : "--";
    els.totalLoss.textContent = displayJin(calc.totalLoss);
    els.dailyDelta.textContent = displaySignedJin(calc.dailyChange);
    els.tenDayWeight.textContent = displayJin(calc.tenDayWeight);
    els.projectionBadge.textContent = isFiniteNumber(calc.tenDayWeight)
      ? `10天 ${displaySignedJin(calc.dailyChange * 10)}`
      : "--";

    if (!isFiniteNumber(calc.startWeight)) {
      els.tenDayStatus.textContent = "先输入今天晨起体重";
      els.dailyStatus.textContent = "默认晚餐 250 克";
    } else if (!isFiniteNumber(calc.dailyChange)) {
      els.tenDayStatus.textContent = "先补齐晚餐和代谢";
      els.dailyStatus.textContent = "等待计算";
    } else if (calc.dailyChange < 0) {
      els.tenDayStatus.textContent = `预计10天共减少 ${displayJin(Math.abs(calc.dailyChange * 10))}`;
      els.dailyStatus.textContent = "晚餐小于夜间代谢";
    } else if (Math.abs(calc.dailyChange) < 0.005) {
      els.tenDayStatus.textContent = "按当前参数预计持平";
      els.dailyStatus.textContent = "晚餐与代谢刚好抵消";
    } else {
      els.tenDayStatus.textContent = `预计10天共增加 ${displayJin(calc.dailyChange * 10)}`;
      els.dailyStatus.textContent = "晚餐大于夜间代谢";
    }

    const shouldWarn = isFiniteNumber(calc.dailyChange) && calc.dailyChange >= 0;
    els.warningText.hidden = !shouldWarn;
    if (shouldWarn) {
      els.warningText.textContent = "按当前参数，未来10天不会下降。要下降，需要减少晚餐克数或调高实际代谢值。";
    }

    renderProjection(calc);
    renderHistory();
  }

  function renderProjection(calc) {
    els.projectionList.replaceChildren();
    renderChart(calc);

    if (!calc.projection.length) {
      const empty = document.createElement("p");
      empty.className = "empty";
      empty.textContent = "输入今天晨起体重后显示10天预测";
      els.projectionList.appendChild(empty);
      return;
    }

    calc.projection.forEach((row) => {
      const item = document.createElement("article");
      item.className = "projection-item";
      item.innerHTML = `
        <div>
          <strong>第 ${row.day} 天</strong>
          <span>${escapeHTML(row.date)}</span>
        </div>
        <div>
          <b>${displayJin(row.weight)}</b>
          <small>${displaySignedJin(row.change)}</small>
        </div>`;
      els.projectionList.appendChild(item);
    });
  }

  function renderChart(calc) {
    const svg = els.trendChart;
    svg.replaceChildren();
    const make = (name, attrs) => {
      const el = document.createElementNS("http://www.w3.org/2000/svg", name);
      Object.entries(attrs).forEach(([key, value]) => el.setAttribute(key, value));
      return el;
    };

    svg.appendChild(make("rect", { x: 0, y: 0, width: 320, height: 150, fill: "#fbfcfa" }));
    [38, 75, 112].forEach((y) => {
      svg.appendChild(make("line", { x1: 18, y1: y, x2: 302, y2: y, stroke: "#dbe5e0", "stroke-width": 1 }));
    });

    if (!calc.projection.length) {
      const text = make("text", { x: 160, y: 80, "text-anchor": "middle", fill: "#64726c", "font-size": 12 });
      text.textContent = "等待体重";
      svg.appendChild(text);
      return;
    }

    const points = [{ day: 0, weight: calc.startWeight }, ...calc.projection];
    const values = points.map((point) => point.weight);
    const min = Math.min(...values);
    const max = Math.max(...values);
    const spread = Math.max(0.8, max - min);
    const coords = points.map((point, index) => ({
      x: 22 + (index * 276) / 10,
      y: 120 - ((point.weight - min) / spread) * 92
    }));
    const line = coords.map((point, index) => `${index === 0 ? "M" : "L"}${point.x.toFixed(1)},${point.y.toFixed(1)}`).join(" ");

    svg.appendChild(make("path", { d: line, fill: "none", stroke: "#0f6b5d", "stroke-width": 3, "stroke-linecap": "round" }));
    coords.forEach((point, index) => {
      svg.appendChild(make("circle", {
        cx: point.x,
        cy: point.y,
        r: index === 10 ? 5 : 3.5,
        fill: index === 10 ? "#f3c443" : "#ffffff",
        stroke: "#0f6b5d",
        "stroke-width": 2
      }));
    });
  }

  function savePlan() {
    persistDraft();
    const calc = getCalc();
    if (!isFiniteNumber(calc.startWeight)) {
      els.warningText.hidden = false;
      els.warningText.textContent = "先输入今天晨起空腹裸重，再保存。";
      return;
    }
    const entry = {
      id: `${Date.now()}`,
      savedAt: new Date().toISOString(),
      date: els.planDate.value || todayKey(),
      startWeight: round(calc.startWeight, 2),
      dinnerGrams: isFiniteNumber(calc.dinnerGrams) ? round(calc.dinnerGrams, 1) : null,
      totalLoss: isFiniteNumber(calc.totalLoss) ? round(calc.totalLoss, 2) : null,
      dailyChange: isFiniteNumber(calc.dailyChange) ? round(calc.dailyChange, 2) : null,
      tenDayWeight: isFiniteNumber(calc.tenDayWeight) ? round(calc.tenDayWeight, 2) : null
    };
    state.history = [entry, ...state.history.filter((row) => row.date !== entry.date)].slice(0, 30);
    saveState();
    renderHistory();
  }

  function renderHistory() {
    els.historyList.replaceChildren();
    if (!state.history.length) {
      const empty = document.createElement("p");
      empty.className = "empty";
      empty.textContent = "还没有保存记录";
      els.historyList.appendChild(empty);
      return;
    }

    state.history.forEach((row) => {
      const item = document.createElement("article");
      item.className = "history-item";
      item.innerHTML = `
        <div>
          <strong>${escapeHTML(row.date)}</strong>
          <span>起始 ${displayJin(row.startWeight)} · 晚餐 ${formatPlain(row.dinnerGrams)} 克 · 10天后 ${displayJin(row.tenDayWeight)}</span>
        </div>
        <button class="icon-button" type="button" data-delete-id="${escapeHTML(row.id)}" aria-label="删除 ${escapeHTML(row.date)}">X</button>`;
      item.querySelector("[data-delete-id]").addEventListener("click", () => {
        state.history = state.history.filter((entry) => entry.id !== row.id);
        saveState();
        renderHistory();
      });
      els.historyList.appendChild(item);
    });
  }

  function switchTab(nextTab) {
    document.querySelectorAll("[data-tab]").forEach((page) => {
      const active = page.dataset.tab === nextTab;
      page.hidden = !active;
      page.classList.toggle("is-active", active);
    });
    document.querySelectorAll("[data-tab-target]").forEach((button) => {
      button.classList.toggle("is-active", button.dataset.tabTarget === nextTab);
    });
    window.scrollTo(0, 0);
  }

  function parseLooseNumber(value) {
    if (value === null || value === undefined || value === "") return null;
    const numeric = Number(String(value).trim().replace(/[，．。]/g, ".").replace(",", "."));
    return Number.isFinite(numeric) ? numeric : null;
  }

  function displayJin(value) {
    return isFiniteNumber(value) ? `${formatPlain(value)} 斤` : "--";
  }

  function displaySignedJin(value) {
    if (!isFiniteNumber(value)) return "--";
    if (Math.abs(value) < 0.005) return "持平";
    return `${value > 0 ? "+" : "-"}${formatPlain(Math.abs(value))} 斤`;
  }

  function formatPlain(value) {
    if (!isFiniteNumber(value)) return "";
    return String(round(value, 2)).replace(/\.0$/, "");
  }

  function round(value, digits) {
    const factor = 10 ** digits;
    return Math.round((value + Number.EPSILON) * factor) / factor;
  }

  function allNumbers(...values) {
    return values.every(isFiniteNumber);
  }

  function isFiniteNumber(value) {
    return typeof value === "number" && Number.isFinite(value);
  }

  function todayKey() {
    const now = new Date();
    const offset = now.getTimezoneOffset() * 60000;
    return new Date(now.getTime() - offset).toISOString().slice(0, 10);
  }

  function addDaysKey(dateKey, days) {
    const date = new Date(`${dateKey}T00:00:00`);
    if (Number.isNaN(date.getTime())) return "";
    date.setDate(date.getDate() + days);
    const offset = date.getTimezoneOffset() * 60000;
    return new Date(date.getTime() - offset).toISOString().slice(0, 10);
  }

  function escapeHTML(value) {
    return String(value).replace(/[&<>'"]/g, (character) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      "'": "&#039;",
      "\"": "&quot;"
    })[character]);
  }

  function registerServiceWorker() {
    if (!("serviceWorker" in navigator)) return;
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./sw.js").catch(() => {});
    });
  }
})();
