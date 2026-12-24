/* ============================================================
   MottoTools Phase 1 ゲームシステム基盤 静的検証スクリプト
   - game-common.js の存在・構文
   - MottoGame 公開API の整合性
   - ストレージキーの既存キーとの分離
   - ポイント・インベントリ・実績・ミッションのロジック
   - データ破損耐性
   ============================================================ */
const fs = require("fs");
const path = require("path");

const root = "C:\\Users\\user\\OneDrive\\ドキュメント\\デフォルトプロジェクト\\MottoTools";

let pass = 0;
let fail = 0;
const failures = [];

function assert(condition, name, detail) {
  if (condition) {
    pass++;
    console.log("  [PASS] " + name);
  } else {
    fail++;
    failures.push(name + (detail ? " :: " + detail : ""));
    console.log("  [FAIL] " + name + (detail ? " :: " + detail : ""));
  }
}

// ---- localStorage モック（Node.js 環境での動作検証用）----
const mockStorage = new Map();
global.localStorage = {
  getItem: (k) => (mockStorage.has(k) ? mockStorage.get(k) : null),
  setItem: (k, v) => mockStorage.set(k, String(v)),
  removeItem: (k) => mockStorage.delete(k),
  clear: () => mockStorage.clear(),
};

const gameJs = fs.readFileSync(path.join(root, "assets/js/game-common.js"), "utf8");

// 構文チェック
try {
  new Function(gameJs);
  assert(true, "game-common.js の構文が有効");
} catch (e) {
  assert(false, "game-common.js の構文が有効", e.message);
}

// game-common.js を評価して MottoGame を取得
let MottoGame;
try {
  const moduleExports = {};
  const wrapper = new Function("module", "exports", "require", gameJs + "\nreturn MottoGame;");
  MottoGame = wrapper(moduleExports, moduleExports, require);
  assert(!!MottoGame, "MottoGame オブジェクトが公開される");
} catch (e) {
  assert(false, "MottoGame オブジェクトが公開される", e.message);
  process.exit(fail === 0 ? 0 : 1);
}

// ---- 公開API の存在確認 ----
const expectedMethods = [
  "initialize", "getPoints", "addPoints", "spendPoints", "getPointHistory",
  "getInventory", "hasInventoryItem", "addInventoryItem", "removeInventoryItem",
  "getPurchases", "recordPurchase",
  "getAchievements", "isAchievementUnlocked", "unlockAchievement",
  "getMissions", "getMissionProgress", "updateMissionProgress", "completeMission",
  "getGameProgress", "updateGameProgress", "incrementGamePlays", "incrementGameClears",
  "backup", "restore", "reset",
];
for (const m of expectedMethods) {
  assert(typeof MottoGame[m] === "function", `MottoGame.${m} が関数として存在`);
}

// ---- ストレージキーの分離確認 ----
// プレフィックスは motto_game_（既存の motto_tools_* と完全に分離）
// キーは "motto_game_" + 項目名 で動的構築（実行時に motto_game_points 等として使用）
assert(gameJs.includes("motto_game_"), "ストレージキーのプレフィックスは motto_game_");
assert(!gameJs.includes("motto_tools_points"), "ストレージキーに motto_tools_points を使用しない");
assert(!gameJs.includes("motto_tools_favorites"), "ストレージキーに motto_tools_favorites を使用しない");
assert(!gameJs.includes("motto_tools_recent"), "ストレージキーに motto_tools_recent を使用しない");
assert(!gameJs.includes("motto_tools_theme"), "ストレージキーに motto_tools_theme を使用しない");

// ---- 動作検証（モック localStorage 上）----
mockStorage.clear();

// 1. 初期化
MottoGame.initialize();
const initPoints = MottoGame.getPoints();
assert(initPoints.total === 0, "初期化: ポイント総計は 0");
assert(Array.isArray(initPoints.history) && initPoints.history.length === 0, "初期化: 履歴は空");

// 2. ポイント加算
const r1 = MottoGame.addPoints(100, "ステージクリア");
assert(r1.success === true, "ポイント加算: 成功");
assert(r1.total === 100, "ポイント加算: 総計 100");
assert(typeof r1.txId === "string" && r1.txId.startsWith("tx_"), "ポイント加算: txId 生成");

const r2 = MottoGame.addPoints(50, "ミッション達成", r1.txId); // 同じ txId → 重複エラー
assert(r2.success === false, "ポイント加算: 同じ txId で重複エラー");
assert(r2.error === "duplicate_transaction", "ポイント加算: エラー種別は duplicate_transaction");

const r3 = MottoGame.addPoints(50, "ミッション達成");
assert(r3.success === true, "ポイント加算: 異なる txId なら成功");
assert(r3.total === 150, "ポイント加算: 総計 150");

// 3. ポイント消費
const r4 = MottoGame.spendPoints(30, "アイテム購入");
assert(r4.success === true, "ポイント消費: 成功");
assert(r4.total === 120, "ポイント消費: 総計 120");

// 4. ポイント不足
const r5 = MottoGame.spendPoints(9999, "高額アイテム");
assert(r5.success === false, "ポイント消費: 不足時に失敗");
assert(r5.error === "insufficient_points", "ポイント消費: エラー種別は insufficient_points");

// 5. マイナス防止（消費後も総計がマイナスにならない）
const after = MottoGame.getPoints();
assert(after.total >= 0, "ポイント総計: マイナスにならない");

// 6. 履歴取得
const history = MottoGame.getPointHistory();
assert(Array.isArray(history), "履歴: 配形を返す");
assert(history.length >= 3, "履歴: 3件以上記録されている");

// 7. インベントリ
assert(MottoGame.addInventoryItem("skin_01") === true, "インベントリ: アイテム追加成功");
assert(MottoGame.addInventoryItem("skin_01") === false, "インベントリ: 重複追加は失敗");
assert(MottoGame.hasInventoryItem("skin_01") === true, "インベントリ: 保有判定 true");
assert(MottoGame.hasInventoryItem("nonexistent") === false, "インベントリ: 未保有判定 false");
assert(MottoGame.removeInventoryItem("skin_01") === true, "インベントリ: 削除成功");
assert(MottoGame.hasInventoryItem("skin_01") === false, "インベントリ: 削除後は未保有");

// 8. 購入履歴
assert(MottoGame.recordPurchase("bg_01") === true, "購入履歴: 記録成功");
assert(MottoGame.recordPurchase("bg_01") === false, "購入履歴: 重複記録は失敗");

// 9. 実績
assert(MottoGame.unlockAchievement("first_clear") === true, "実績: 解除成功");
assert(MottoGame.isAchievementUnlocked("first_clear") === true, "実績: 解除判定 true");
assert(MottoGame.unlockAchievement("first_clear") === false, "実績: 二重解除は失敗");
assert(MottoGame.isAchievementUnlocked("nonexistent") === false, "実績: 未存在判定 false");

// 10. ミッション
assert(MottoGame.updateMissionProgress("play_5_times", 1) === true, "ミッション: 進捗更新成功");
assert(MottoGame.getMissionProgress("play_5_times").progress === 1, "ミッション: 進捗値 1");
assert(MottoGame.completeMission("play_5_times") === true, "ミッション: 完了成功");
assert(MottoGame.completeMission("play_5_times") === false, "ミッション: 二重完了は失敗");

// 11. ゲーム進行
const gp1 = MottoGame.incrementGamePlays("snake-game");
assert(gp1.plays === 1, "ゲーム進行: プレイ回数 1");
const gp2 = MottoGame.incrementGameClears("snake-game");
assert(gp2.clears === 1, "ゲーム進行: クリア回数 1");
const gp3 = MottoGame.updateGameProgress("snake-game", { bestScore: 500 });
assert(gp3.bestScore === 500, "ゲーム進行: ベストスコア 500");

// 12. バックアップ・復元
const backup = MottoGame.backup();
assert(backup.version === "1.0.0", "バックアップ: バージョン含む");
assert(backup.data.points.total === 120, "バックアップ: ポイント含む");

MottoGame.reset();
const afterReset = MottoGame.getPoints();
assert(afterReset.total === 0, "リセット: ポイント 0 に戻る");

const restored = MottoGame.restore(backup);
assert(restored === true, "復元: 成功");
const afterRestore = MottoGame.getPoints();
assert(afterRestore.total === 120, "復元: ポイント 120 に戻る");

// 13. データ破損耐性
mockStorage.set("motto_game_points", "{broken json");
mockStorage.set("motto_game_inventory", "not an array");
mockStorage.set("motto_game_achievements", "{invalid");
mockStorage.set("motto_game_missions", "{invalid");
mockStorage.set("motto_game_progress", "{invalid");

MottoGame.initialize();
const corruptPoints = MottoGame.getPoints();
assert(corruptPoints.total === 0, "破損耐性: ポイントはデフォルトに戻る");
const corruptInv = MottoGame.getInventory();
assert(Array.isArray(corruptInv) && corruptInv.length === 0, "破損耐性: インベントリは空配列に戻る");

// ---- 結果 ----
console.log("\n========================================");
console.log("結果: PASS=" + pass + " / FAIL=" + fail);
if (failures.length) {
  console.log("失敗項目:");
  failures.forEach((f) => console.log("  - " + f));
}
console.log("========================================");

process.exit(fail === 0 ? 0 : 1);
