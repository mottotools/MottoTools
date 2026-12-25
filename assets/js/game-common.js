/* ============================================================
   MottoTools - 共通ゲームシステム基盤（Phase 1）
   ポイント / インベントリ / 購入履歴 / 実績 / ミッション / ゲーム進行
   データはすべて LocalStorage に保存。
   既存の motto_tools_* キーとは完全に分離し、
   ゲームデータの破損が既存ツールに影響しない設計。
   ============================================================ */

const MottoGame = (() => {
  // ---- ストレージキー（既存の motto_tools_* と完全に分離）----
  const PREFIX = "motto_game_";
  const KEYS = {
    POINTS: PREFIX + "points",
    INVENTORY: PREFIX + "inventory",
    PURCHASES: PREFIX + "purchases",
    ACHIEVEMENTS: PREFIX + "achievements",
    MISSIONS: PREFIX + "missions",
    PROGRESS: PREFIX + "progress",
  };

  // ---- デフォルトデータ ----
  const DEFAULTS = {
    points: { total: 0, history: [] },
    inventory: [],
    purchases: [],
    achievements: {},
    missions: {},
    progress: {},
  };

  // ---- LocalStorage ヘルパー（破損耐性）----
  const storageGet = (key, fallback) => {
    try {
      const raw = localStorage.getItem(key);
      return raw === null ? fallback : JSON.parse(raw);
    } catch (e) {
      console.warn(`[MottoGame] storageGet failed for ${key}`, e);
      return fallback;
    }
  };

  const storageSet = (key, value) => {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (e) {
      console.warn(`[MottoGame] storageSet failed for ${key}`, e);
    }
  };

  // ---- ゲームデータ全体の読み書き ----
  const loadAll = () => {
    return {
      points: storageGet(KEYS.POINTS, DEFAULTS.points),
      inventory: storageGet(KEYS.INVENTORY, DEFAULTS.inventory),
      purchases: storageGet(KEYS.PURCHASES, DEFAULTS.purchases),
      achievements: storageGet(KEYS.ACHIEVEMENTS, DEFAULTS.achievements),
      missions: storageGet(KEYS.MISSIONS, DEFAULTS.missions),
      progress: storageGet(KEYS.PROGRESS, DEFAULTS.progress),
    };
  };

  const saveAll = (data) => {
    storageSet(KEYS.POINTS, data.points);
    storageSet(KEYS.INVENTORY, data.inventory);
    storageSet(KEYS.PURCHASES, data.purchases);
    storageSet(KEYS.ACHIEVEMENTS, data.achievements);
    storageSet(KEYS.MISSIONS, data.missions);
    storageSet(KEYS.PROGRESS, data.progress);
  };

  // ---- データの検証・正規化 ----
  const isValidPoints = (v) => {
    return (
      v &&
      typeof v.total === "number" &&
      Array.isArray(v.history)
    );
  };

  const isValidStringArray = (v) => Array.isArray(v) && v.every((i) => typeof i === "string");

  const isValidObjectMap = (v) => v && typeof v === "object" && !Array.isArray(v);

  const normalizePoints = (v) => {
    if (!isValidPoints(v)) return { ...DEFAULTS.points };
    const total = Math.max(0, Math.floor(v.total));
    const history = Array.isArray(v.history) ? v.history.filter((h) => h && typeof h.amount === "number") : [];
    return { total, history };
  };

  const normalizeInventory = (v) => (isValidStringArray(v) ? v : [...DEFAULTS.inventory]);
  const normalizePurchases = (v) => (isValidStringArray(v) ? v : [...DEFAULTS.purchases]);
  const normalizeAchievements = (v) => (isValidObjectMap(v) ? v : { ...DEFAULTS.achievements });
  const normalizeMissions = (v) => (isValidObjectMap(v) ? v : { ...DEFAULTS.missions });
  const normalizeProgress = (v) => (isValidObjectMap(v) ? v : { ...DEFAULTS.progress });

  const normalizeAll = (data) => ({
    points: normalizePoints(data.points),
    inventory: normalizeInventory(data.inventory),
    purchases: normalizePurchases(data.purchases),
    achievements: normalizeAchievements(data.achievements),
    missions: normalizeMissions(data.missions),
    progress: normalizeProgress(data.progress),
  });

  // ---- トランザクションID生成（重複報酬防止用）----
  const generateTxId = () => {
    const buf = new Uint32Array(2);
    try {
      if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
        crypto.getRandomValues(buf);
      } else {
        buf[0] = Date.now();
        buf[1] = Math.floor(Math.random() * 0xffffffff);
      }
    } catch (e) {
      buf[0] = Date.now();
      buf[1] = Math.floor(Math.random() * 0xffffffff);
    }
    return "tx_" + Array.from(buf, (b) => b.toString(16).padStart(8, "0")).join("");
  };

  // ---- 公開API ----
  const api = {};

  // ゲームデータの初期化（未保存の場合のみデフォルトを書き込む）
  api.initialize = () => {
    const existing = loadAll();
    let changed = false;
    if (!isValidPoints(existing.points)) {
      existing.points = { ...DEFAULTS.points };
      changed = true;
    }
    if (!isValidStringArray(existing.inventory)) {
      existing.inventory = [...DEFAULTS.inventory];
      changed = true;
    }
    if (!isValidStringArray(existing.purchases)) {
      existing.purchases = [...DEFAULTS.purchases];
      changed = true;
    }
    if (!isValidObjectMap(existing.achievements)) {
      existing.achievements = { ...DEFAULTS.achievements };
      changed = true;
    }
    if (!isValidObjectMap(existing.missions)) {
      existing.missions = { ...DEFAULTS.missions };
      changed = true;
    }
    if (!isValidObjectMap(existing.progress)) {
      existing.progress = { ...DEFAULTS.progress };
      changed = true;
    }
    if (changed) saveAll(existing);
    return existing;
  };

  // ---- ポイント ----
  api.getPoints = () => {
    const data = normalizeAll(loadAll());
    return { ...data.points };
  };

  api.addPoints = (amount, reason, txId) => {
    if (!Number.isFinite(amount) || amount <= 0) return { success: false, error: "invalid_amount" };
    if (!reason || typeof reason !== "string") return { success: false, error: "invalid_reason" };

    const data = normalizeAll(loadAll());
    const id = txId || generateTxId();

    // 重複トランザクション防止
    if (data.points.history.some((h) => h.txId === id)) {
      return { success: false, error: "duplicate_transaction", txId: id };
    }

    data.points.total += amount;
    data.points.history.push({
      type: "earn",
      amount,
      reason,
      txId: id,
      timestamp: Date.now(),
    });
    saveAll(data);
    return { success: true, total: data.points.total, txId: id };
  };

  api.spendPoints = (amount, reason, txId) => {
    if (!Number.isFinite(amount) || amount <= 0) return { success: false, error: "invalid_amount" };
    if (!reason || typeof reason !== "string") return { success: false, error: "invalid_reason" };

    const data = normalizeAll(loadAll());
    const id = txId || generateTxId();

    // 重複トランザクション防止
    if (data.points.history.some((h) => h.txId === id)) {
      return { success: false, error: "duplicate_transaction", txId: id };
    }

    // ポイント不足チェック（マイナスにならない）
    if (data.points.total < amount) {
      return { success: false, error: "insufficient_points", current: data.points.total, required: amount };
    }

    data.points.total -= amount;
    data.points.history.push({
      type: "spend",
      amount,
      reason,
      txId: id,
      timestamp: Date.now(),
    });
    saveAll(data);
    return { success: true, total: data.points.total, txId: id };
  };

  api.getPointHistory = () => {
    const data = normalizeAll(loadAll());
    return [...data.points.history].reverse(); // 新しい順
  };

  // ---- インベントリ ----
  api.getInventory = () => {
    const data = normalizeAll(loadAll());
    return [...data.inventory];
  };

  api.hasInventoryItem = (itemId) => {
    if (!itemId || typeof itemId !== "string") return false;
    const data = normalizeAll(loadAll());
    return data.inventory.includes(itemId);
  };

  api.addInventoryItem = (itemId) => {
    if (!itemId || typeof itemId !== "string") return false;
    const data = normalizeAll(loadAll());
    if (data.inventory.includes(itemId)) return false;
    data.inventory.push(itemId);
    saveAll(data);
    return true;
  };

  api.removeInventoryItem = (itemId) => {
    if (!itemId || typeof itemId !== "string") return false;
    const data = normalizeAll(loadAll());
    const idx = data.inventory.indexOf(itemId);
    if (idx < 0) return false;
    data.inventory.splice(idx, 1);
    saveAll(data);
    return true;
  };

  // ---- 購入履歴 ----
  api.getPurchases = () => {
    const data = normalizeAll(loadAll());
    return [...data.purchases];
  };

  api.recordPurchase = (itemId) => {
    if (!itemId || typeof itemId !== "string") return false;
    const data = normalizeAll(loadAll());
    if (data.purchases.includes(itemId)) return false;
    data.purchases.push(itemId);
    saveAll(data);
    return true;
  };

  // ---- 実績 ----
  api.getAchievements = () => {
    const data = normalizeAll(loadAll());
    return { ...data.achievements };
  };

  api.isAchievementUnlocked = (id) => {
    if (!id || typeof id !== "string") return false;
    const data = normalizeAll(loadAll());
    return !!data.achievements[id] && data.achievements[id].unlocked === true;
  };

  api.unlockAchievement = (id) => {
    if (!id || typeof id !== "string") return false;
    const data = normalizeAll(loadAll());
    if (data.achievements[id] && data.achievements[id].unlocked) return false;
    data.achievements[id] = { unlocked: true, unlockedAt: Date.now() };
    saveAll(data);
    return true;
  };

  // ---- ミッション ----
  api.getMissions = () => {
    const data = normalizeAll(loadAll());
    return { ...data.missions };
  };

  api.getMissionProgress = (id) => {
    if (!id || typeof id !== "string") return null;
    const data = normalizeAll(loadAll());
    return data.missions[id] || null;
  };

  api.updateMissionProgress = (id, increment) => {
    if (!id || typeof id !== "string") return false;
    if (!Number.isFinite(increment) || increment < 0) return false;

    const data = normalizeAll(loadAll());
    const mission = data.missions[id] || { progress: 0, completed: false };
    if (mission.completed) return false;

    mission.progress = Math.floor(mission.progress + increment);
    data.missions[id] = mission;
    saveAll(data);
    return true;
  };

  api.completeMission = (id) => {
    if (!id || typeof id !== "string") return false;
    const data = normalizeAll(loadAll());
    const mission = data.missions[id];
    if (!mission || mission.completed) return false;
    mission.completed = true;
    mission.completedAt = Date.now();
    data.missions[id] = mission;
    saveAll(data);
    return true;
  };

  // ---- ゲーム進行 ----
  api.getGameProgress = (gameId) => {
    if (!gameId || typeof gameId !== "string") return null;
    const data = normalizeAll(loadAll());
    return data.progress[gameId] || null;
  };

  api.updateGameProgress = (gameId, updateData) => {
    if (!gameId || typeof gameId !== "string") return false;
    if (!updateData || typeof updateData !== "object") return false;

    const data = normalizeAll(loadAll());
    const current = data.progress[gameId] || { plays: 0, clears: 0, bestScore: 0, lastPlayed: 0 };

    const next = { ...current };
    if (typeof updateData.plays === "number") next.plays = Math.max(0, Math.floor(next.plays + updateData.plays));
    if (typeof updateData.clears === "number") next.clears = Math.max(0, Math.floor(next.clears + updateData.clears));
    if (typeof updateData.bestScore === "number") next.bestScore = Math.max(0, Math.floor(next.bestScore + updateData.bestScore));
    if (updateData.lastPlayed !== undefined) next.lastPlayed = updateData.lastPlayed;
    else next.lastPlayed = Date.now();

    data.progress[gameId] = next;
    saveAll(data);
    return next;
  };

  api.incrementGamePlays = (gameId) => {
    return api.updateGameProgress(gameId, { plays: 1 });
  };

  api.incrementGameClears = (gameId) => {
    return api.updateGameProgress(gameId, { clears: 1 });
  };

  // ---- バックアップ・復元・リセット ----
  api.backup = () => {
    const data = normalizeAll(loadAll());
    return {
      version: "1.0.0",
      exportedAt: Date.now(),
      data,
    };
  };

  api.restore = (backupData) => {
    if (!backupData || typeof backupData !== "object") return false;
    if (!backupData.data || typeof backupData.data !== "object") return false;

    const normalized = normalizeAll(backupData.data);
    saveAll(normalized);
    return true;
  };

  api.reset = () => {
    saveAll({
      points: { ...DEFAULTS.points },
      inventory: [...DEFAULTS.inventory],
      purchases: [...DEFAULTS.purchases],
      achievements: { ...DEFAULTS.achievements },
      missions: { ...DEFAULTS.missions },
      progress: { ...DEFAULTS.progress },
    });
    return true;
  };

  // エクスポート用エイリアス（互換性のため）
  api.getAllData = loadAll;
  api.saveAllData = saveAll;

  return api;
})();
