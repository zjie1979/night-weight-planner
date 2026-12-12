(function () {
  "use strict";

  const VERSION = "20261212b";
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
    "goalWeight",
    "lossBeforeSleep",
    "sleepLoss"
  ];

  const emptyInputs = () => ({
    morning: "",
    breakfastAfter: "",
    dinnerBefore: "",
    dinnerBeforeMode: "clothed",
    goalWeight: "",
    lossBeforeSleep: "",
    sleepLoss: ""
  });

  let loadFailed = false;
  let range = 7;
  let editing = null;
  let timer;
  const state = loadState();
  const byId = id => document.getElementById(id);
  function toast(message) {
    const element = byId("toast");
    clearTimeout(timer);
    element.textContent = message;
    element.hidden = false;
    timer = setTimeout(() => element.hidden = true, 1800);
  }
  function changeDate(next) {
    if (!next || next === state.currentDate) return;
    state.currentDate = next;
    userPickedHistoricalDate = next !== todayKey();
    clearMealDraft();
    hydrateInputs();
    recalc();
  }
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
      "totalLoss",
      "targetMorning",
      "dinnerLimitResult",
      "plannedDinnerResult",
      "planNextMorning",
      "planOverJinResult",
      "dinnerRemainingResult",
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
      "mealItemCount"
    ].forEach((id) => {
      els[id] = document.getElementById(id);
    });
    fieldIds.forEach((id) => {
      els[id] = document.getElementById(id);
    });

    if (loadFailed) {
      byId("saveError").hidden = false;
      byId("saveError").textContent = "无法读取本机数据。为保护原记录，暂不覆盖保存，请检查浏览器存储。";
    }
    state.currentDate = todayKey();
    ensureDay(state.currentDate);
    hydrateInputs();
    bindEvents();
    recalc();
    switchTab("today");
    registerServiceWorker();
  }

  function bindEvents() {
    els.entryDate.addEventListener("change", () => changeDate(els.entryDate.value || todayKey()));
    byId("prevDate").onclick = () => changeDate(addDaysKey(state.currentDate,-1));
    byId("nextDate").onclick = () => changeDate(addDaysKey(state.currentDate,1));
    byId("goToday").onclick = () => changeDate(todayKey());
    document.querySelectorAll("[data-range]").forEach(button => {
      button.onclick = () => { range = Number(button.dataset.range); renderHistory(); };
    });
    const sequence = ["goalWeight","morning","breakfastAfter","dinnerBefore"];
    sequence.forEach((id,i) => {
      els[id].onkeydown = event => {
        if (event.key !== "Enter") return;
        event.preventDefault();
        if (sequence[i+1]) els[sequence[i+1]].focus(); else els[id].blur();
      };
    });
    document.addEventListener("gesturestart", event => event.preventDefault(), {passive:false});
    fieldIds.forEach((id) => {
      els[id].addEventListener("input", () => {
        persistVisibleDay();
        recalc();
      });
      els[id].addEventListener("change", () => {
        if (["morning","breakfastAfter"].includes(id) && state.currentDate === todayKey()) {
          const weight = getCalculations().clothingFromToday;
          if (isFiniteNumber(weight) && weight >= 0) {
            state.defaults.clothingJin = round(weight, 3);
            ensureDay(state.currentDate).savedClothingJin = state.defaults.clothingJin;
            els.savedClothing.textContent = "默认衣重 " + display(state.defaults.clothingJin);
            saveState();
          }
        }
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
      if (isFiniteNumber(calc.clothingJin) && calc.clothingJin >= 0) {
        state.defaults.clothingJin = round(calc.clothingJin, 2);
      }
      state.defaults.goalWeightJin = calc.targetMorningJin;
      const lossBeforeSleep = toJin(readNumber("lossBeforeSleep"));
      const sleepLoss = toJin(readNumber("sleepLoss"));
      if (isFiniteNumber(lossBeforeSleep)) {
        state.defaults.lossBeforeSleepJin = round(lossBeforeSleep, 2);
      }
      if (isFiniteNumber(sleepLoss)) {
        state.defaults.sleepLossJin = round(sleepLoss, 2);
      }
      if (saveState()) toast("已保存为新日期的默认值");
      recalc();
    });

    els.resetDay.addEventListener("click", () => {
      if (!confirm("重置 " + state.currentDate + " 的称重和晚餐记录？")) return;
      const day = ensureDay(state.currentDate);
      day.inputs = emptyInputs();
      day.mealItems = [];
      delete day.savedClothingJin;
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
      if (button.dataset.mealAction === "edit") {
        fillMeal(ensureDay(state.currentDate).mealItems.find(item => item.id === button.dataset.id), true);
      } else if (confirm("从当天晚餐中删除这项食物？")) deleteMealItem(button.dataset.id);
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
    if (nextTab === "history") renderHistory();
    if (nextTab === "meal") renderRecent();
    window.scrollTo(0, 0);
  }

  function loadState() {
    const fallback = {
      version: VERSION,
      unit: "jin",
      currentDate: todayKey(),
      defaults: {
        clothingJin: null,
        goalWeightJin: null,
        lossBeforeSleepJin: 0.4,
        sleepLossJin: 0.8
      },
      days: {}
    };
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      if (!parsed?.days || typeof parsed.days !== "object" || Array.isArray(parsed.days) ||
          Object.values(parsed.days).some(day => !day?.inputs || typeof day.inputs !== "object")) throw Error("invalid data");
      // Earlier versions kept a daily reduction in the same unit as the morning reading.
      for (const { inputs } of Object.values(parsed.days)) {
        if ("goalWeight" in inputs) continue;
        const morning = parseLooseNumber(inputs.morning);
        const reduction = parseLooseNumber(inputs.targetReduction) ?? 0;
        inputs.goalWeight = morning > reduction ? String(round(morning - reduction, 5)) : "";
        if (inputs.goalWeight) delete inputs.targetReduction;
      }
      if (parsed.defaults) delete parsed.defaults.targetReductionJin;
      return {
        ...fallback,
        ...parsed,
        defaults: { ...fallback.defaults, ...(parsed.defaults || {}) },
        days: parsed.days || {}
      };
    } catch (error) {
      loadFailed = true;
      return fallback;
    }
  }

  function saveState() {
    state.version = VERSION;
    if (loadFailed) return false;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      byId("saveError").hidden = true;
      return true;
    } catch {
      byId("saveError").hidden = false;
      byId("saveError").textContent = "保存失败，请先从历史页导出备份，再检查设备空间。";
      return false;
    }
  }

  function ensureDay(dateKey) {
    if (!state.days[dateKey]) {
      state.days[dateKey] = { date: dateKey, inputs: emptyInputs(), mealItems: [], createdAt: new Date().toISOString() };
      applyDefaultsToVisibleInputs(state.days[dateKey].inputs);
    }
    const day = state.days[dateKey];
    if (!Array.isArray(day.mealItems)) day.mealItems = [];
    if (day.mealItems.some(item => !item?.id)) day.mealItems = normalizeMealItems(day.mealItems);
    return state.days[dateKey];
  }

  function applyDefaultsToVisibleInputs(inputs, includeGoal = true) {
    if (includeGoal && inputs.goalWeight === "" && state.defaults.goalWeightJin > 0) {
      inputs.goalWeight = String(round(fromJin(state.defaults.goalWeightJin), 5));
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
    const d = new Date(state.currentDate + "T12:00:00");
    byId("dateLabel").textContent = (d.getFullYear() === new Date().getFullYear() ? "" : d.getFullYear()+"/") +
      (d.getMonth()+1)+"月"+d.getDate()+"日  周"+"日一二三四五六"[d.getDay()];
    byId("goToday").hidden = state.currentDate === todayKey();
    renderRecent();
    byId("entryTitle").textContent = byId("goToday").hidden ? "今日称重" : "称重记录";
    document.querySelectorAll(".unit").forEach(el => el.textContent = state.unit === "jin" ? "斤" : "公斤");
    applyDefaultsToVisibleInputs(day.inputs, false);
    fieldIds.forEach((id) => {
      els[id].value = day.inputs[id] ?? "";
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
    changeDate(today);
  }

  function persistVisibleDay(dateOverride) {
    const date = dateOverride || els.entryDate.value || state.currentDate || todayKey();
    const day = ensureDay(date);
    day.updatedAt = new Date().toISOString();
    fieldIds.forEach((id) => {
      day.inputs[id] = els[id].value;
    });
    day.inputs.dinnerBeforeMode = normalizeDinnerBeforeMode(day.inputs.dinnerBeforeMode);
    if (!day.inputs.breakfastAfter && isFiniteNumber(state.defaults.clothingJin) && !isFiniteNumber(day.savedClothingJin)) {
      day.savedClothingJin = state.defaults.clothingJin;
    }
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
        day.inputs[id] = String(round(converted, 5));
      });
    });

    saveState();
    hydrateInputs();
    recalc();
  }

  function getCalculations(day = ensureDay(state.currentDate)) {
    const inputs = day.inputs;
    const read = id => toJin(parseLooseNumber(inputs[id]));
    const weight = id => read(id) > 0 ? read(id) : null;
    const morningJin = weight("morning");
    const breakfastAfterJin = weight("breakfastAfter");
    const dinnerBeforeScaleJin = weight("dinnerBefore");
    const targetMorningJin = weight("goalWeight");
    const lossBeforeSleepJin = read("lossBeforeSleep");
    const sleepLossJin = read("sleepLoss");
    const clothingFromToday = allNumbers(morningJin, breakfastAfterJin)
      ? round(breakfastAfterJin - morningJin, 5) : null;
    const clothingJin = clothingFromToday ?? day.savedClothingJin ?? state.defaults.clothingJin;
    const dinnerBeforeMode = normalizeDinnerBeforeMode(inputs.dinnerBeforeMode);
    const dinnerBeforeNetJin = dinnerBeforeMode === "net" ? dinnerBeforeScaleJin
      : allNumbers(dinnerBeforeScaleJin, clothingJin) && clothingJin >= 0 && dinnerBeforeScaleJin > clothingJin
      ? dinnerBeforeScaleJin - clothingJin : null;
    const totalLossJin = sumKnown(lossBeforeSleepJin, sleepLossJin);
    const dinnerLimitRawJin = allNumbers(targetMorningJin, dinnerBeforeNetJin, totalLossJin)
      ? targetMorningJin - dinnerBeforeNetJin + totalLossJin
      : null;
    const dinnerLimitJin = isFiniteNumber(dinnerLimitRawJin) ? Math.max(0, dinnerLimitRawJin) : null;

    return {
      morningJin,
      breakfastAfterJin,
      dinnerBeforeScaleJin,
      dinnerBeforeNetJin,
      dinnerBeforeMode,
      lossBeforeSleepJin,
      sleepLossJin,
      clothingFromToday,
      clothingJin,
      totalLossJin,
      targetMorningJin,
      dinnerLimitRawJin,
      dinnerLimitJin
    };
  }

  function recalc() {
    const calc = getCalculations();
    const mealPlan = getMealPlanMetrics(calc);
    const primaryNextMorningJin = mealPlan.plannedNextMorningJin;
    const primaryDeltaJin = allNumbers(primaryNextMorningJin, calc.targetMorningJin)
      ? primaryNextMorningJin - calc.targetMorningJin
      : null;

    const clothed = calc.dinnerBeforeMode === "clothed";
    const missing = clothed && !isFiniteNumber(calc.clothingJin);
    const invalid = calc.clothingFromToday < 0;
    byId("clothesInfo").textContent = !clothed ? "直接使用净重" : invalid ? "请核对衣重" :
      missing ? "等待衣物重量" : (calc.clothingFromToday === null ? "默认扣除 " : "衣重 ") + display(calc.clothingJin);
    byId("inputHint").textContent = invalid ? "穿衣重低于晨起净重，请核对两次读数。" :
      missing && calc.dinnerBeforeScaleJin ? "请补录晨起和穿衣重量，或切换为净体重。" : "";
    const prev = state.days[addDaysKey(state.currentDate,-1)];
    const then = prev && getCalculations(prev).morningJin;
    byId("entryProgress").textContent = allNumbers(then,calc.morningJin) ?
      "较昨日 " + signed(calc.morningJin-then) : (calc.morningJin ? "晨重已记" : "自动保存");
    byId("dinnerShortcut").textContent = mealPlan.mealItems.length ?
      mealPlan.mealItems.length + " 项 · 折算 " + formatPlain(mealPlan.plannedGrams) + " 克  ›" : "添加食物  ›";
    setValue("clothingWeight", calc.clothingJin);
    setValue("breakfastNet", calc.morningJin);
    setValue("dinnerBeforeNet", calc.dinnerBeforeNetJin);
    setValue("totalLoss", calc.totalLossJin);
    setValue("targetMorning", calc.targetMorningJin);
    setValue("nextMorning", primaryNextMorningJin);
    els.dinnerLimit.textContent = displayFood(calc.dinnerLimitJin);
    els.dinnerLimitResult.textContent = displayFood(calc.dinnerLimitJin);
    renderMealPlan(calc, mealPlan);

    els.savedClothing.textContent = `默认衣重 ${display(state.defaults.clothingJin)}`;
    els.predictionDelta.textContent = predictionStatusText(primaryDeltaJin, primaryNextMorningJin);
    if (primaryNextMorningJin !== null && !mealPlan.mealItems.length) {
      els.predictionDelta.textContent = "暂未计入晚餐 · 添加食物后更新";
    }

    els.warningText.hidden = !mealPlan.isOver;
    els.dinnerLimitCard.classList.toggle("alert", isFiniteNumber(calc.dinnerLimitRawJin) && calc.dinnerLimitRawJin < 0);
    if (mealPlan.isOver) {
      const excessGrams = Math.abs(mealPlan.remaining);
      els.warningText.textContent = `晚餐计划已超过目标额度 ${formatPlain(excessGrams)} 克，折合约 ${formatPlain(excessGrams / 500)} 斤，明早约 ${display(primaryNextMorningJin)}。`;
    }
    if (isFiniteNumber(calc.dinnerLimitRawJin) && calc.dinnerLimitRawJin < 0) {
      els.dinnerStatus.textContent = "请正常用餐";
    } else if (isFiniteNumber(calc.dinnerLimitJin)) {
      els.dinnerStatus.textContent = "按个人参数折算";
    } else {
      els.dinnerStatus.textContent = "待录入晚餐前体重";
    }

    if (!calc.dinnerBeforeNetJin || !calc.targetMorningJin || calc.totalLossJin === null) {
      const hint = !calc.targetMorningJin ? "请填写明早目标" : !calc.dinnerBeforeScaleJin ? "待录入晚餐前体重" :
        !calc.dinnerBeforeNetJin ? "请核对衣重" : "请补全参数";
      if (primaryNextMorningJin === null) {
        els.predictionDelta.textContent = calc.dinnerBeforeScaleJin && !calc.dinnerBeforeNetJin ?
          "请核对衣重或切换为净体重" : calc.totalLossJin === null ? "请补全夜间参数" : "录入晚餐前体重后估算";
      }
      els.dinnerStatus.textContent = hint;
      els.mealRemainingStatus.textContent = hint;
      els.plannedDinnerStatus.textContent = "点此记录晚餐";
    }
    if (!document.querySelector('[data-tab="history"]').hidden) renderHistory();
  }

  function getMealPlanMetrics(calc) {
    const day = ensureDay(state.currentDate);
    const mealItems = normalizeMealItems(day.mealItems);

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
    els.mealBudget.textContent = `参考 ${isFiniteNumber(limitGrams) ? `${formatPlain(limitGrams)} 克` : "--"}`;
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
      const statusText = `已折算 ${formatPlain(plannedGrams)} 克`;
      els.plannedDinnerStatus.textContent = statusText;
      els.mealRemainingStatus.textContent = statusText;
      els.mealOverJin.textContent = "";
      els.mealOverEstimate.textContent = "";
    } else {
      els.plannedDinnerStatus.textContent = "待录入晚餐前体重";
      els.mealRemainingStatus.textContent = "待录入晚餐前体重";
      els.mealOverJin.textContent = "";
      els.mealOverEstimate.textContent = "";
    }
    els.mealItemCount.textContent = `${mealItems.length} 项`;
    renderMealList(mealItems);
    updateMealPreview();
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
          <button class="edit-item" data-meal-action="edit" data-id="${escapeHTML(item.id)}">修改</button>
          <button class="icon-button small" type="button" data-meal-action="delete" data-id="${escapeHTML(item.id)}" aria-label="删除 ${escapeHTML(item.name)}">
            <span aria-hidden="true">×</span>
          </button>`;
        els.mealList.appendChild(row);
      });
  }

  function fillMeal(item, edit) {
    if (!item) return;
    editing = edit ? item.id : null;
    els.mealFoodName.value = item.name;
    els.mealFoodGrams.value = item.grams;
    els.mealMessage.textContent = "";
    selectFoodType(item.type);
    els.addMealItem.textContent = edit ? "保存修改" : "加入晚餐";
    els.clearMealDraft.textContent = edit ? "取消" : "清空";
    els.mealFoodGrams.focus();
    els.mealFoodGrams.select();
  }

  function renderRecent() {
    const box = byId("recentMeals");
    box.replaceChildren();
    const seen = new Set();
    for (const date of Object.keys(state.days).sort().reverse()) {
      if (date > state.currentDate) continue;
      for (const item of normalizeMealItems(state.days[date].mealItems).reverse()) {
        if (seen.has(item.name)) continue;
        seen.add(item.name);
        const b = document.createElement("button");
        b.textContent = item.name + " " + item.grams + "g";
        b.onclick = () => fillMeal(item,false);
        box.append(b);
        if (seen.size === 6) return;
      }
    }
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
    if (/水饺|水煮蛋|茶叶蛋|汤圆|水煮鱼|水煮肉/.test(normalized)) return "solid";
    if (/水果|西瓜|水蜜桃/.test(normalized) && !/汁|茶|饮/.test(normalized)) return "produce";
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
    if (!isFiniteNumber(grams) || grams < 0.1 || grams > 9999) {
      els.mealMessage.textContent = "请输入 0.1 到 9999 克之间的食物重量。";
      els.mealFoodGrams.focus();
      return;
    }
    const day = ensureDay(state.currentDate);
    const old = editing && day.mealItems.find(item => item.id === editing);
    const fields = { name: name.slice(0, 30), grams: round(grams,1), type: selectedFoodType };
    if (old) Object.assign(old,fields);
    else day.mealItems.push({
      ...fields,
      id: Date.now() + "-" + Math.random().toString(16).slice(2),
      createdAt: Date.now()
    });
    day.updatedAt = new Date().toISOString();
    saveState();
    clearMealDraft();
    renderRecent();
    recalc();
  }

  function clearMealDraft() {
    editing = null;
    els.addMealItem.textContent = "加入晚餐";
    els.clearMealDraft.textContent = "清空";
    els.mealFoodName.value = "";
    els.mealFoodGrams.value = "";
    els.mealMessage.textContent = "";
    selectFoodType("solid");
    updateMealPreview();
  }

  function deleteMealItem(id) {
    const day = ensureDay(state.currentDate);
    day.mealItems = day.mealItems.filter((item) => item.id !== id);
    if (editing === id) clearMealDraft();
    renderRecent();
    day.updatedAt = new Date().toISOString();
    saveState();
    recalc();
  }

  function signed(value) {
    return (value > 0.00001 ? "+" : "") + display(value);
  }

  function renderHistory() {
    const template = byId("historyItemTemplate");
    const end = todayKey(), start = range ? addDaysKey(end,1-range) : "";
    const rows = Object.entries(state.days)
      .filter(([date,day]) => date >= start && (!range || date <= end) && hasAnyInput(day))
      .sort(([a],[b]) => a.localeCompare(b))
      .map(([date,day]) => ({date,day,calc:getCalculations(day)}));
    document.querySelectorAll("[data-range]").forEach(b => b.setAttribute("aria-pressed",String(+b.dataset.range === range)));
    const points = rows.filter(r => isFiniteNumber(r.calc.morningJin));
    const n = points.length;
    byId("mean").textContent = n ? display(points.reduce((a,r) => a+r.calc.morningJin,0)/n) : "—";
    byId("change").textContent = n >= 2 ? signed(points[n-1].calc.morningJin-points[0].calc.morningJin) : "—";
    byId("recordCount").textContent = n + " 天";
    renderChart(points,start,end);
    els.historyList.replaceChildren();
    for (const {date,day,calc} of rows.reverse()) {
      const node = template.content.firstElementChild.cloneNode(true);
      node.querySelector(".item-date").textContent = date + "　晨重 " + display(calc.morningJin);
      const predicted = predictionForDay(calc,day);
      const following = state.days[addDaysKey(date,1)];
      const actual = following && getCalculations(following).morningJin;
      const details = ["晚餐折算 " + formatPlain(mealItemsTotal(normalizeMealItems(day.mealItems))) + " 克",
        "目标 "+display(calc.targetMorningJin),"次晨估算 "+display(predicted)];
      if (allNumbers(predicted,actual)) details.push("实测 "+display(actual),"差值 "+signed(actual-predicted));
      node.querySelector(".item-line").textContent = details.join(" · ");
      node.querySelector(".open-record").onclick = () => { changeDate(date); switchTab("today"); };
      node.querySelector(".delete-history").onclick = () => {
        if (!confirm("删除 "+date+" 的称重和晚餐记录？")) return;
        delete state.days[date];
        if (date === state.currentDate) { clearMealDraft(); hydrateInputs(); }
        saveState();
        recalc();
      };
      els.historyList.append(node);
    }
    if (!rows.length) els.historyList.innerHTML = '<p class="empty">这段时间暂无记录</p>';
  }

  function renderChart(points,start,end) {
    const svg = els.trendChart;
    svg.replaceChildren();
    function draw(tag,attrs,label) {
      const el = document.createElementNS("http://www.w3.org/2000/svg",tag);
      for (const [k,v] of Object.entries(attrs)) el.setAttribute(k,v);
      if (label !== undefined) el.textContent = label;
      svg.append(el);
      return el;
    }
    const text = (x,y,label,anchor="middle") => draw("text",{x,y,"text-anchor":anchor,fill:"#536b68","font-size":10.5},label);
    if (!points.length) { text(160,63,"录入晨起净重后，这里会显示实测趋势"); return; }
    const lo = start || points[0].date, hi = start ? end : points[points.length-1].date;
    const timespan = Date.parse(hi)-Date.parse(lo);
    const values = points.map(r=>r.calc.morningJin);
    const low = Math.min(...values), high = Math.max(...values);
    const step = Math.max(0.2,(high-low)/2), mid = (high+low)/2;
    for (let i=-1;i<=1;i++) {
      const y=53-36*i;
      draw("line",{x1:51,y1:y,x2:300,y2:y,stroke:"#dce9e4","stroke-dasharray":"3 3"});
      text(45,y+3,formatPlain(fromJin(mid+step*i)),"end");
    }
    const coords = points.map(({date,calc})=>({
      x:timespan ? 51+249*(Date.parse(date)-Date.parse(lo))/timespan : 175,
      y:53-36*(calc.morningJin-mid)/step
    }));
    draw("polyline",{points:coords.map(c=>c.x+","+c.y).join(" "),stroke:"#117868",fill:"none","stroke-width":2.5,"stroke-linejoin":"round"});
    coords.forEach(({x,y},i)=> {
      const dot = draw("circle",{cx:x,cy:y,r:points.length>40?1.6:3.8,fill:"#12735f",stroke:"#fff","stroke-width":1});
      const hint = document.createElementNS(svg.namespaceURI,"title");
      hint.textContent = points[i].date+" "+display(values[i]);
      dot.append(hint);
    });
    const stamp = d=>d.slice(5).replace("-","/");
    if (timespan) { text(51,111,stamp(lo)); text(300,111,stamp(hi)); }
    else text(175,111,stamp(lo));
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
    if (!/^([0-9]+([.][0-9]*)?|[.][0-9]+)$/.test(normalized)) return null;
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
    return plannedPredictionFromItems(calc, day.mealItems);
  }

  function mealRemainingText(grams) {
    if (!isFiniteNumber(grams)) return "--";
    return grams < 0 ? `超出 ${formatPlain(Math.abs(grams))} 克` : `余 ${formatPlain(grams)} 克`;
  }

  function planOverageText(remainingGrams) {
    if (!isFiniteNumber(remainingGrams)) return "--";
    return remainingGrams < 0 ? `${formatPlain(Math.abs(remainingGrams) / 500)} 斤` : "未超额";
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

  function predictionStatusText(deltaJin, nextMorningJin) {
    if (!isFiniteNumber(nextMorningJin)) return "录入晚餐前体重后估算";
    const source = "按晚餐计划";
    if (!isFiniteNumber(deltaJin)) return source;
    if (Math.abs(deltaJin) < 0.005) return `${source} · 刚好达标`;
    return `${source} · 比目标${deltaJin > 0 ? "高" : "低"} ${display(Math.abs(deltaJin))}`;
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
    return ["morning", "breakfastAfter", "dinnerBefore"].some((id) => day.inputs[id] !== "") ||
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
