(function () {
  "use strict";

  const VERSION = "20260826t19";
  const KG_PER_JIN = 0.5;
  const STORAGE_KEY = "night-weight-planner.v1";
  const FOOD_TYPES = {
    solid: { label: "固体", factor: 1 },
    liquid: { label: "液体", factor: 0.1 },
    soft: { label: "酸奶/粥", factor: 0.3 },
    produce: { label: "蔬果", factor: 0.7 }
  };
  const SOFT_KEYWORDS = ["酸奶", "酸乳", "粥", "稀饭", "米糊", "芝麻糊", "藕粉"];
  const LIQUID_KEYWORDS = ["牛奶", "豆浆", "果汁", "咖啡", "奶茶", "饮料", "可乐", "气泡水", "矿泉水", "水", "汤", "茶", "酒", "汁"];
  const PRODUCE_KEYWORDS = [
    "蔬菜", "水果", "苹果", "香蕉", "橙", "橘", "梨", "桃", "葡萄", "西瓜", "哈密瓜", "草莓", "蓝莓",
    "樱桃", "猕猴桃", "火龙果", "芒果", "菠萝", "柚子", "柠檬", "荔枝", "龙眼", "山竹", "榴莲",
    "青菜", "白菜", "生菜", "菠菜", "油麦菜", "芹菜", "黄瓜", "冬瓜", "南瓜", "苦瓜", "茄子",
    "番茄", "西红柿", "土豆", "洋葱", "胡萝卜", "萝卜", "山药", "玉米", "蘑菇", "香菇", "木耳"
  ];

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
    dinnerBeforeMode: "clothed",
    dinnerAfter: "",
    targetReduction: "",
    lossBeforeSleep: "",
    sleepLoss: ""
  });

  const state = loadState();
  const els = {};
  let selectedFoodType = "solid";
  let userPickedHistoricalDate = false;

  document.addEventListener("DOMContentLoaded", init);

  function init() {
    [
      "entryDate",
      "nextMorning",
      "predictionDelta",
      "dinnerLimit",
      "dinnerStatus",
      "plannedDinner",
      "plannedDinnerStatus",
      "mealPlanCard",
      "clothingWeight",
      "breakfastNet",
      "dinnerBeforeNet",
      "dinnerAfterNet",
      "totalLoss",
      "targetMorning",
      "dinnerLimitResult",
      "dinnerActual",
      "plannedDinnerResult",
      "planNextMorning",
      "planOverJinResult",
      "dinnerRemainingResult",
      "actualOverResult",
      "nextMorningResult",
      "savedClothing",
      "warningText",
      "historyList",
      "trendChart",
      "saveDefaults",
      "resetDay",
      "exportData",
      "predictionCard",
      "dinnerLimitCard",
      "mealBudget",
      "mealRemainingCard",
      "mealRemaining",
      "mealRemainingStatus",
      "mealOverJin",
      "mealOverEstimate",
      "mealProgress",
      "mealProgressText",
      "mealBarFill",
      "mealFoodName",
      "mealFoodGrams",
      "mealPreviewLabel",
      "mealPreviewWeight",
      "mealMessage",
      "clearMealDraft",
      "addMealItem",
      "mealList",
      "mealItemCount",
      "dinnerWeightDate",
      "dinnerWeightHero",
      "dinnerWeightNet",
      "dinnerWeightCompare",
      "previousDinnerWeight",
      "dinnerWeightDelta",
      "dinnerLogList",
      "dinnerLogCount"
    ].forEach((id) => {
      els[id] = document.getElementById(id);
    });
    fieldIds.forEach((id) => {
      els[id] = document.getElementById(id);
    });

    state.currentDate = todayKey();
    ensureDay(state.currentDate);
    hydrateInputs();
    bindEvents();
    recalc();
    registerServiceWorker();
  }

  function bindEvents() {
    els.entryDate.addEventListener("input", handleEntryDateChange);
    els.entryDate.addEventListener("change", handleEntryDateChange);

    function handleEntryDateChange() {
      const nextDate = els.entryDate.value || todayKey();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(nextDate)) return;
      if (nextDate === state.currentDate) return;
      persistVisibleDay(state.currentDate);
      state.currentDate = nextDate;
      userPickedHistoricalDate = nextDate !== todayKey();
      ensureDay(state.currentDate);
      hydrateInputs();
      recalc();
    }

    fieldIds.forEach((id) => {
      els[id].addEventListener("input", () => {
        persistVisibleDay();
        recalc();
      });
    });

    document.querySelectorAll("[data-unit]").forEach((button) => {
      button.addEventListener("click", () => switchUnit(button.dataset.unit));
    });

    document.querySelectorAll("[data-dinner-before-mode]").forEach((button) => {
      button.addEventListener("click", () => switchDinnerBeforeMode(button.dataset.dinnerBeforeMode));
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
      day.mealItems = [];
      applyDefaultsToVisibleInputs(day.inputs);
      clearMealDraft();
      hydrateInputs();
      saveState();
      recalc();
    });

    els.exportData.addEventListener("click", exportData);

    document.querySelectorAll("[data-food-type]").forEach((button) => {
      button.addEventListener("click", () => selectFoodType(button.dataset.foodType));
    });
    els.mealFoodName.addEventListener("input", () => {
      const inferred = inferFoodType(els.mealFoodName.value);
      if (els.mealFoodName.value.trim()) selectFoodType(inferred);
      updateMealPreview();
    });
    els.mealFoodGrams.addEventListener("input", updateMealPreview);
    els.clearMealDraft.addEventListener("click", clearMealDraft);
    els.addMealItem.addEventListener("click", addMealItem);
    els.mealList.addEventListener("click", (event) => {
      const button = event.target.closest("[data-meal-action]");
      if (!button) return;
      deleteMealItem(button.dataset.id);
    });

    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) syncDateToToday();
    });
    window.addEventListener("focus", syncDateToToday);
    window.setInterval(syncDateToToday, 60000);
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
      state.days[dateKey] = { date: dateKey, inputs: emptyInputs(), mealItems: [], createdAt: new Date().toISOString() };
      applyDefaultsToVisibleInputs(state.days[dateKey].inputs);
    }
    if (!Array.isArray(state.days[dateKey].mealItems)) state.days[dateKey].mealItems = [];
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
    updateDinnerBeforeModeButtons(normalizeDinnerBeforeMode(day.inputs.dinnerBeforeMode));
    updateUnitButtons();
  }

  function syncDateToToday() {
    const today = todayKey();
    if (state.currentDate === today) {
      userPickedHistoricalDate = false;
      return;
    }
    if (userPickedHistoricalDate) return;
    persistVisibleDay(state.currentDate);
    state.currentDate = today;
    ensureDay(state.currentDate);
    hydrateInputs();
    recalc();
  }

  function persistVisibleDay(dateOverride) {
    const date = dateOverride || els.entryDate.value || state.currentDate || todayKey();
    const day = ensureDay(date);
    day.updatedAt = new Date().toISOString();
    fieldIds.forEach((id) => {
      day.inputs[id] = els[id].value;
    });
    day.inputs.dinnerBeforeMode = normalizeDinnerBeforeMode(day.inputs.dinnerBeforeMode);
    saveState();
  }

  function switchDinnerBeforeMode(mode) {
    const day = ensureDay(state.currentDate);
    day.inputs.dinnerBeforeMode = normalizeDinnerBeforeMode(mode);
    updateDinnerBeforeModeButtons(day.inputs.dinnerBeforeMode);
    persistVisibleDay();
    recalc();
  }

  function updateDinnerBeforeModeButtons(mode) {
    document.querySelectorAll("[data-dinner-before-mode]").forEach((button) => {
      button.classList.toggle("is-active", button.dataset.dinnerBeforeMode === mode);
    });
  }

  function normalizeDinnerBeforeMode(mode) {
    return mode === "net" ? "net" : "clothed";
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
    const dinnerBeforeScaleJin = toJin(readNumber("dinnerBefore"));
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
    const dinnerBeforeMode = normalizeDinnerBeforeMode(ensureDay(state.currentDate).inputs.dinnerBeforeMode);
    const dinnerBeforeNetJin = dinnerBeforeMode === "clothed" && allNumbers(dinnerBeforeScaleJin, clothingJin)
      ? dinnerBeforeScaleJin - clothingJin
      : dinnerBeforeScaleJin;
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
    const dinnerLimitRawJin = allNumbers(targetMorningJin, dinnerBeforeNetJin, totalLossJin)
      ? targetMorningJin - dinnerBeforeNetJin + totalLossJin
      : null;
    const dinnerLimitJin = isFiniteNumber(dinnerLimitRawJin) ? Math.max(0, dinnerLimitRawJin) : null;
    const dinnerActualJin = allNumbers(dinnerAfterNetJin, dinnerBeforeNetJin)
      ? dinnerAfterNetJin - dinnerBeforeNetJin
      : null;
    const predictionDeltaJin = allNumbers(nextMorningJin, targetMorningJin)
      ? nextMorningJin - targetMorningJin
      : null;

    return {
      morningJin,
      breakfastAfterJin,
      dinnerBeforeScaleJin,
      dinnerBeforeNetJin,
      dinnerBeforeMode,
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
    const mealPlan = getMealPlanMetrics(calc);
    const hasActualPrediction = isFiniteNumber(calc.nextMorningJin);
    const primaryNextMorningJin = hasActualPrediction
      ? calc.nextMorningJin
      : mealPlan.plannedNextMorningJin;
    const primaryDeltaJin = allNumbers(primaryNextMorningJin, calc.targetMorningJin)
      ? primaryNextMorningJin - calc.targetMorningJin
      : null;

    if (isFiniteNumber(calc.clothingFromToday) && calc.clothingFromToday >= 0) {
      state.defaults.clothingJin = round(calc.clothingFromToday, 2);
      saveState();
    }

    setValue("clothingWeight", calc.clothingJin);
    setValue("breakfastNet", calc.morningJin);
    setValue("dinnerBeforeNet", calc.dinnerBeforeNetJin);
    setValue("dinnerAfterNet", calc.dinnerAfterNetJin);
    setValue("totalLoss", calc.totalLossJin);
    setValue("targetMorning", calc.targetMorningJin);
    setValue("nextMorning", primaryNextMorningJin);
    setValue("nextMorningResult", calc.nextMorningJin);
    els.dinnerLimit.textContent = displayFood(calc.dinnerLimitJin);
    els.dinnerLimitResult.textContent = displayFood(calc.dinnerLimitJin);
    els.dinnerActual.textContent = displayFood(calc.dinnerActualJin);
    renderMealPlan(calc, mealPlan);

    els.savedClothing.textContent = `衣物默认 ${display(calc.clothingJin)}`;
    els.predictionDelta.textContent = predictionStatusText(primaryDeltaJin, hasActualPrediction, primaryNextMorningJin);

    const overLimit = allNumbers(calc.dinnerActualJin, calc.dinnerLimitJin) &&
      calc.dinnerActualJin > calc.dinnerLimitJin;
    els.warningText.hidden = !overLimit;
    els.dinnerLimitCard.classList.toggle("alert", isFiniteNumber(calc.dinnerLimitRawJin) && calc.dinnerLimitRawJin < 0);
    if (overLimit) {
      const excess = calc.dinnerActualJin - calc.dinnerLimitJin;
      els.warningText.textContent = `按晚秤实际反推，晚餐后比目标额度超出 ${displayFood(excess)}，折合约 ${display(excess)}，明早约 ${display(calc.nextMorningJin)}。`;
    }
    renderActualOverage(calc);
    if (isFiniteNumber(calc.dinnerLimitRawJin) && calc.dinnerLimitRawJin < 0) {
      els.dinnerStatus.textContent = "晚餐前已无余量";
    } else if (isFiniteNumber(calc.dinnerLimitJin)) {
      els.dinnerStatus.textContent = "目标总额度";
    } else {
      els.dinnerStatus.textContent = "先录入晚餐前体重";
    }

    renderHistory(calc);
    renderDinnerWeight(calc);
  }

  function getMealPlanMetrics(calc) {
    const day = ensureDay(state.currentDate);
    const mealItems = normalizeMealItems(day.mealItems);
    day.mealItems = mealItems;
    const plannedGrams = mealItemsTotal(mealItems);
    const limitGrams = isFiniteNumber(calc.dinnerLimitJin) ? round(calc.dinnerLimitJin * 500, 1) : null;
    const remaining = isFiniteNumber(limitGrams) ? round(limitGrams - plannedGrams, 1) : null;
    const percent = isFiniteNumber(limitGrams) && limitGrams > 0 ? Math.min(100, Math.round((plannedGrams / limitGrams) * 100)) : 0;
    const isOver = isFiniteNumber(remaining) && remaining < 0;
    const plannedNextMorningJin = plannedPredictionFromItems(calc, mealItems);
    const plannedDeltaJin = allNumbers(plannedNextMorningJin, calc.targetMorningJin)
      ? plannedNextMorningJin - calc.targetMorningJin
      : null;

    return {
      mealItems,
      plannedGrams,
      limitGrams,
      remaining,
      percent,
      isOver,
      plannedNextMorningJin,
      plannedDeltaJin
    };
  }

  function renderMealPlan(calc, mealPlan) {
    const {
      mealItems,
      plannedGrams,
      limitGrams,
      remaining,
      percent,
      isOver,
      plannedNextMorningJin,
      plannedDeltaJin
    } = mealPlan;

    els.plannedDinner.textContent = isFiniteNumber(remaining)
      ? mealRemainingText(remaining)
      : "--";
    els.plannedDinnerResult.textContent = `${formatPlain(plannedGrams)} 克`;
    els.planNextMorning.textContent = display(plannedNextMorningJin);
    els.dinnerRemainingResult.textContent = isFiniteNumber(remaining) ? mealRemainingText(remaining) : "--";
    els.planOverJinResult.textContent = isOver ? `${formatPlain(Math.abs(remaining) / 500)} 斤` : planOverageText(remaining);
    els.mealBudget.textContent = `上限 ${isFiniteNumber(limitGrams) ? `${formatPlain(limitGrams)} 克` : "--"}`;
    els.mealRemaining.textContent = isFiniteNumber(remaining)
      ? mealRemainingText(remaining)
      : "--";
    els.mealProgressText.textContent = `${formatPlain(plannedGrams)} / ${isFiniteNumber(limitGrams) ? formatPlain(limitGrams) : "--"} 克`;
    els.mealBarFill.style.width = `${percent}%`;
    els.mealPlanCard.classList.toggle("alert", isOver);
    els.mealRemainingCard.classList.toggle("alert", isOver);
    els.mealProgress.classList.toggle("alert", isOver);
    els.dinnerRemainingResult.classList.toggle("increase", isOver);
    els.planOverJinResult.classList.toggle("increase", isOver);
    els.mealOverJin.hidden = !isOver;
    els.mealOverEstimate.hidden = !isOver || !isFiniteNumber(plannedNextMorningJin);
    if (isOver) {
      const overText = `计划已超 ${formatPlain(Math.abs(remaining))} 克`;
      els.mealOverJin.textContent = `折合约 ${formatPlain(Math.abs(remaining) / 500)} 斤`;
      els.plannedDinnerStatus.textContent = overText;
      els.mealRemainingStatus.textContent = overText;
      els.mealOverEstimate.textContent = planEstimateText(plannedNextMorningJin, plannedDeltaJin);
    } else if (isFiniteNumber(remaining)) {
      const statusText = `总额度 ${formatPlain(limitGrams)} 克 · 已计划 ${formatPlain(plannedGrams)} 克`;
      els.plannedDinnerStatus.textContent = statusText;
      els.mealRemainingStatus.textContent = statusText;
      els.mealOverJin.textContent = "";
      els.mealOverEstimate.textContent = "";
    } else {
      els.plannedDinnerStatus.textContent = "先录入晚餐前体重";
      els.mealRemainingStatus.textContent = "先录入晚餐前体重";
      els.mealOverJin.textContent = "";
      els.mealOverEstimate.textContent = "";
    }
    els.mealItemCount.textContent = `${mealItems.length} 项`;
    renderMealList(mealItems);
    updateMealPreview();
  }

  function renderActualOverage(calc) {
    const actualOverJin = allNumbers(calc.dinnerActualJin, calc.dinnerLimitJin)
      ? calc.dinnerActualJin - calc.dinnerLimitJin
      : null;
    const isActualOver = isFiniteNumber(actualOverJin) && actualOverJin > 0;
    els.actualOverResult.textContent = isFiniteNumber(actualOverJin)
      ? actualOverageText(actualOverJin)
      : "--";
    els.actualOverResult.classList.toggle("increase", isActualOver);
  }

  function normalizeMealItems(items) {
    return (Array.isArray(items) ? items : [])
      .filter((item) => item && Number(item.grams) > 0 && FOOD_TYPES[item.type])
      .map((item) => ({
        id: String(item.id || `${Date.now()}-${Math.random()}`),
        name: String(item.name || FOOD_TYPES[item.type].label).trim().slice(0, 30),
        grams: round(Number(item.grams), 1),
        type: item.type,
        createdAt: Number(item.createdAt) || Date.now()
      }));
  }

  function mealItemsTotal(items) {
    return round(items.reduce((sum, item) => sum + effectiveMealGrams(item), 0), 1);
  }

  function effectiveMealGrams(item) {
    return round(item.grams * FOOD_TYPES[item.type].factor, 1);
  }

  function renderMealList(items) {
    els.mealList.replaceChildren();
    if (!items.length) {
      const empty = document.createElement("p");
      empty.className = "empty";
      empty.textContent = "还没有晚餐计划";
      els.mealList.appendChild(empty);
      return;
    }
    items
      .slice()
      .sort((a, b) => a.createdAt - b.createdAt)
      .forEach((item) => {
        const type = FOOD_TYPES[item.type];
        const row = document.createElement("article");
        row.className = "meal-item";
        row.innerHTML = `
          <div>
            <strong>${escapeHTML(item.name)}</strong>
            <span>${type.label} · 实际 ${formatPlain(item.grams)} 克 · 计入 ${formatPlain(effectiveMealGrams(item))} 克</span>
          </div>
          <button class="icon-button small" type="button" data-meal-action="delete" data-id="${escapeHTML(item.id)}" aria-label="删除 ${escapeHTML(item.name)}">
            <span aria-hidden="true">X</span>
          </button>`;
        els.mealList.appendChild(row);
      });
  }

  function selectFoodType(type) {
    if (!FOOD_TYPES[type]) return;
    selectedFoodType = type;
    document.querySelectorAll("[data-food-type]").forEach((button) => {
      button.classList.toggle("is-active", button.dataset.foodType === type);
    });
    updateMealPreview();
  }

  function inferFoodType(food) {
    const normalized = String(food || "").replace(/\s+/g, "");
    if (SOFT_KEYWORDS.some((keyword) => normalized.includes(keyword))) return "soft";
    if (LIQUID_KEYWORDS.some((keyword) => normalized.includes(keyword))) return "liquid";
    if (PRODUCE_KEYWORDS.some((keyword) => normalized.includes(keyword))) return "produce";
    return "solid";
  }

  function updateMealPreview() {
    if (!els.mealFoodGrams) return;
    const grams = parseLooseNumber(els.mealFoodGrams.value);
    const type = FOOD_TYPES[selectedFoodType];
    const effective = isFiniteNumber(grams) && grams > 0 ? grams * type.factor : 0;
    els.mealPreviewLabel.textContent = `${type.label}按 ${formatPlain(type.factor * 100)}% 计入`;
    els.mealPreviewWeight.textContent = `${formatPlain(effective)} 克`;
  }

  function addMealItem() {
    const name = els.mealFoodName.value.trim();
    const grams = parseLooseNumber(els.mealFoodGrams.value);
    if (!name) {
      els.mealMessage.textContent = "请输入食物名称。";
      els.mealFoodName.focus();
      return;
    }
    if (!isFiniteNumber(grams) || grams <= 0 || grams > 9999) {
      els.mealMessage.textContent = "请输入 0.1 到 9999 克之间的食物重量。";
      els.mealFoodGrams.focus();
      return;
    }
    const day = ensureDay(state.currentDate);
    day.mealItems.push({
      id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
      name: name.slice(0, 30),
      grams: round(grams, 1),
      type: selectedFoodType,
      createdAt: Date.now()
    });
    day.updatedAt = new Date().toISOString();
    saveState();
    clearMealDraft();
    recalc();
  }

  function clearMealDraft() {
    els.mealFoodName.value = "";
    els.mealFoodGrams.value = "";
    els.mealMessage.textContent = "";
    selectFoodType("solid");
    updateMealPreview();
  }

  function deleteMealItem(id) {
    const day = ensureDay(state.currentDate);
    day.mealItems = day.mealItems.filter((item) => item.id !== id);
    day.updatedAt = new Date().toISOString();
    saveState();
    recalc();
  }

  function renderDinnerWeight(calc) {
    const previousDate = addDaysKey(state.currentDate, -1);
    const previousDay = state.days[previousDate];
    const previousCalc = previousDay ? calculateFromInputs(previousDay.inputs) : null;
    const previousNet = previousCalc ? previousCalc.dinnerAfterNetJin : null;
    const delta = allNumbers(calc.dinnerAfterNetJin, previousNet)
      ? calc.dinnerAfterNetJin - previousNet
      : null;

    els.dinnerWeightDate.textContent = state.currentDate;
    els.dinnerWeightNet.textContent = display(calc.dinnerAfterNetJin);
    els.previousDinnerWeight.textContent = display(previousNet);
    els.dinnerWeightDelta.textContent = dinnerDeltaText(delta);
    els.dinnerWeightHero.classList.toggle("alert", isFiniteNumber(delta) && delta > 0);
    els.dinnerWeightHero.classList.toggle("success", isFiniteNumber(delta) && delta < 0);
    els.dinnerWeightDelta.classList.toggle("increase", isFiniteNumber(delta) && delta > 0);
    els.dinnerWeightDelta.classList.toggle("decrease", isFiniteNumber(delta) && delta < 0);

    if (!isFiniteNumber(calc.dinnerAfterNetJin)) {
      els.dinnerWeightCompare.textContent = isFiniteNumber(calc.clothingJin)
        ? "先录入晚餐后称重"
        : "先录入晨起和早餐前穿衣称重";
    } else if (isFiniteNumber(delta)) {
      els.dinnerWeightCompare.textContent = delta === 0
        ? "和前一天持平"
        : `比前一天${delta > 0 ? "增加" : "减少"} ${display(Math.abs(delta))}`;
    } else {
      els.dinnerWeightCompare.textContent = "前一天未记录晚餐后体重";
    }

    renderDinnerLog();
  }

  function renderDinnerLog() {
    const template = document.getElementById("dinnerLogItemTemplate");
    els.dinnerLogList.replaceChildren();
    const rows = Object.entries(state.days)
      .map(([date, day]) => ({ date, calc: calculateFromInputs(day.inputs) }))
      .filter((row) => isFiniteNumber(row.calc.dinnerAfterNetJin))
      .sort((a, b) => b.date.localeCompare(a.date));

    rows.forEach((row) => {
      const node = template.content.firstElementChild.cloneNode(true);
      const previous = state.days[addDaysKey(row.date, -1)];
      const previousCalc = previous ? calculateFromInputs(previous.inputs) : null;
      const delta = previousCalc && isFiniteNumber(previousCalc.dinnerAfterNetJin)
        ? row.calc.dinnerAfterNetJin - previousCalc.dinnerAfterNetJin
        : null;
      node.querySelector(".dinner-log-date").textContent = row.date;
      node.querySelector(".dinner-log-line").textContent =
        `称重 ${display(row.calc.dinnerAfterJin)} · 净重 ${display(row.calc.dinnerAfterNetJin)}`;
      const deltaNode = node.querySelector(".dinner-log-delta");
      deltaNode.textContent = dinnerDeltaText(delta);
      deltaNode.classList.toggle("increase", isFiniteNumber(delta) && delta > 0);
      deltaNode.classList.toggle("decrease", isFiniteNumber(delta) && delta < 0);
      els.dinnerLogList.appendChild(node);
    });

    els.dinnerLogCount.textContent = `${rows.length} 天`;
    if (!rows.length) {
      const empty = document.createElement("p");
      empty.className = "empty";
      empty.textContent = "暂无晚秤记录";
      els.dinnerLogList.appendChild(empty);
    }
  }

  function renderHistory(currentCalc) {
    const template = document.getElementById("historyItemTemplate");
    els.historyList.replaceChildren();
    const rows = Object.entries(state.days)
      .map(([date, day]) => ({ date, day, calc: calculateFromInputs(day.inputs) }))
      .filter((row) => hasAnyInput(row.day))
      .sort((a, b) => b.date.localeCompare(a.date));

    rows.forEach((row) => {
      const node = template.content.firstElementChild.cloneNode(true);
      node.querySelector(".item-date").textContent = row.date;
      node.querySelector(".item-line").textContent = historyLine(row.calc, row.day);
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
    const currentDay = ensureDay(state.currentDate);
    const oldDinnerBeforeMode = currentDay.inputs.dinnerBeforeMode;
    fieldIds.forEach((id) => {
      oldValues[id] = els[id] ? els[id].value : "";
      if (els[id]) els[id].value = inputs[id] || "";
    });
    currentDay.inputs.dinnerBeforeMode = normalizeDinnerBeforeMode(inputs.dinnerBeforeMode);
    const calc = getCalculations();
    fieldIds.forEach((id) => {
      if (els[id]) els[id].value = oldValues[id];
    });
    currentDay.inputs.dinnerBeforeMode = oldDinnerBeforeMode;
    return calc;
  }

  function historyLine(calc, day) {
    const morning = display(calc.morningJin);
    const target = display(calc.targetMorningJin);
    const predictedJin = predictionForDay(calc, day);
    const predicted = display(predictedJin);
    const dinner = displayFood(calc.dinnerActualJin);
    const planned = `${formatPlain(mealItemsTotal(normalizeMealItems(day.mealItems)))} 克`;
    return `晨起 ${morning} · 目标 ${target} · 计划 ${planned} · 晚餐 ${dinner} · 预测 ${predicted}`;
  }

  function renderChart(rows) {
    const svg = els.trendChart;
    svg.replaceChildren();
    const points = rows
      .map((row) => {
        const predicted = predictionForDay(row.calc, row.day);
        return {
          date: row.date,
          value: isFiniteNumber(predicted) ? predicted : row.calc.morningJin
        };
      })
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

  function plannedPredictionFromItems(calc, items) {
    const plannedJin = mealItemsTotal(normalizeMealItems(items)) / 500;
    return allNumbers(calc.dinnerBeforeNetJin, calc.totalLossJin)
      ? calc.dinnerBeforeNetJin + plannedJin - calc.totalLossJin
      : null;
  }

  function predictionForDay(calc, day) {
    if (isFiniteNumber(calc.nextMorningJin)) return calc.nextMorningJin;
    return plannedPredictionFromItems(calc, day.mealItems);
  }

  function mealRemainingText(grams) {
    if (!isFiniteNumber(grams)) return "--";
    return grams < 0 ? `已超 ${formatPlain(Math.abs(grams))} 克` : `${formatPlain(grams)} 克`;
  }

  function planOverageText(remainingGrams) {
    if (!isFiniteNumber(remainingGrams)) return "--";
    return remainingGrams < 0 ? `${formatPlain(Math.abs(remainingGrams) / 500)} 斤` : "未超额";
  }

  function actualOverageText(actualOverJin) {
    if (!isFiniteNumber(actualOverJin)) return "--";
    return actualOverJin > 0
      ? `${displayFood(actualOverJin)} / ${display(actualOverJin)}`
      : "未超额";
  }

  function planEstimateText(nextMorningJin, deltaJin) {
    if (!isFiniteNumber(nextMorningJin)) return "";
    if (!isFiniteNumber(deltaJin)) return `按当前计划，明早约 ${display(nextMorningJin)}`;
    if (Math.abs(deltaJin) < 0.005) return `按当前计划，明早约 ${display(nextMorningJin)} · 刚好达标`;
    const deltaText = deltaJin > 0
      ? `高于目标 ${display(Math.abs(deltaJin))}`
      : `低于目标 ${display(Math.abs(deltaJin))}`;
    return `按当前计划，明早约 ${display(nextMorningJin)} · ${deltaText}`;
  }

  function predictionStatusText(deltaJin, isActual, nextMorningJin) {
    if (!isFiniteNumber(nextMorningJin)) return "等待晚餐前体重和食物克数";
    const source = isActual ? "按晚秤实际" : "按晚餐计划";
    if (!isFiniteNumber(deltaJin)) return source;
    if (Math.abs(deltaJin) < 0.005) return `${source} · 刚好达标`;
    return `${source} · 比目标${deltaJin > 0 ? "高" : "低"} ${display(Math.abs(deltaJin))}`;
  }

  function dinnerDeltaText(deltaJin) {
    if (!isFiniteNumber(deltaJin)) return "--";
    if (Math.abs(deltaJin) < 0.005) return "持平";
    return `${deltaJin > 0 ? "+" : "-"}${display(Math.abs(deltaJin))}`;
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

  function hasAnyInput(day) {
    return ["morning", "breakfastAfter", "dinnerBefore", "dinnerAfter"].some((id) => day.inputs[id] !== "") ||
      normalizeMealItems(day.mealItems).length > 0;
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
