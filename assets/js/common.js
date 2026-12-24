/* ============================================================
   MottoTools - 共通スクリプト
   テーマ / お気に入り / 履歴 / 検索 / トースト / ツールデータ
   ============================================================ */

const MottoTools = (() => {
  // ---- 定数 ----
  const STORAGE_KEY_THEME = "motto_tools_theme";
  const STORAGE_KEY_FAVORITES = "motto_tools_favorites";
  const STORAGE_KEY_RECENT = "motto_tools_recent";
  const RECENT_MAX = 50;

  let toolsData = null;
  let currentTheme = "light";

  // ---- SVGアイコン ----
  const ICONS = {
    home: '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path><polyline points="9 22 9 12 15 12 15 22"></polyline></svg>',
    list: '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="8" y1="6" x2="21" y2="6"></line><line x1="8" y1="12" x2="21" y2="12"></line><line x1="8" y1="18" x2="21" y2="18"></line><line x1="3" y1="6" x2="3.01" y2="6"></line><line x1="3" y1="12" x2="3.01" y2="12"></line><line x1="3" y1="18" x2="3.01" y2="18"></line></svg>',
    category: '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path></svg>',
    heart: '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path></svg>',
    clock: '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>',
    info: '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="16" x2="12" y2="12"></line><line x1="12" y1="8" x2="12.01" y2="8"></line></svg>',
    shield: '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path></svg>',
    search: '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>',
    copy: '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>',
    check: '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>',
    reset: '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 4v16a3 3 0 0 0 3 3h16"></path><polyline points="4 22 4 12 14 12"></polyline></svg>',
    download: '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>',
    trash: '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>',
    moon: '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path></svg>',
    sun: '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="5"></circle><line x1="12" y1="1" x2="12" y2="3"></line><line x1="12" y1="21" x2="12" y2="23"></line><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"></line><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"></line><line x1="1" y1="12" x2="3" y2="12"></line><line x1="21" y1="12" x2="23" y2="12"></line><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"></line><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"></line></svg>',
    chevronRight: '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"></polyline></svg>',
    close: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>',
    plus: '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>',
    minus: '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="5" y1="12" x2="19" y2="12"></line></svg>',
  };

  // ---- エスケープ（XSS対策）----
  const escapeHtml = (unsafe) => {
    if (unsafe == null) return "";
    return String(unsafe)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  };

  // ---- LocalStorage ヘルパー ----
  const storageGet = (key, fallback) => {
    try {
      const raw = localStorage.getItem(key);
      return raw === null ? fallback : JSON.parse(raw);
    } catch (e) {
      console.warn(`[MottoTools] storageGet failed for ${key}`, e);
      return fallback;
    }
  };

  const storageSet = (key, value) => {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (e) {
      console.warn(`[MottoTools] storageSet failed for ${key}`, e);
    }
  };

  // ---- テーマ管理（ライトモード標準・保存値がある場合のみダーク）----
  const initTheme = () => {
    const saved = storageGet(STORAGE_KEY_THEME, null);
    currentTheme = saved === "dark" ? "dark" : "light";
    document.documentElement.setAttribute("data-theme", currentTheme);
    updateThemeToggleUI();
  };

  const toggleTheme = () => {
    currentTheme = currentTheme === "light" ? "dark" : "light";
    document.documentElement.setAttribute("data-theme", currentTheme);
    storageSet(STORAGE_KEY_THEME, currentTheme);
    updateThemeToggleUI();
    showToast("テーマを「" + (currentTheme === "dark" ? "ダーク" : "ライト") + "モード」に切り替えました", "info");
  };

  const updateThemeToggleUI = () => {
    const isDark = currentTheme === "dark";
    const label = isDark ? "ライトモードに切り替え" : "ダークモードに切り替え";
    document.querySelectorAll('[data-action="toggle-theme"]').forEach((btn) => {
      btn.textContent = isDark ? "☀️" : "🌙";
      btn.setAttribute("aria-label", label);
      btn.setAttribute("title", label);
    });
  };

  // ---- ツールデータ ----
  // ルートページ（assets/js/common.js）と tools/ 配下（../assets/js/common.js）の
  // どちらからでも data/tools.json を読み込めるよう、script src からベースパスを求める。
  const getBasePath = () => {
    try {
      const scripts = document.querySelectorAll("script[src]");
      for (const script of scripts) {
        const src = script.getAttribute("src") || "";
        const idx = src.indexOf("assets/js/common.js");
        if (idx >= 0) return src.slice(0, idx);
      }
    } catch (e) {
      // 取得できない環境ではルートとして扱う
    }
    return "";
  };

  const loadTools = async () => {
    if (toolsData) return toolsData;
    try {
      const res = await fetch(getBasePath() + "data/tools.json", { cache: "no-cache" });
      if (!res.ok) throw new Error("ツールデータの読み込みに失敗しました");
      toolsData = await res.json();
      return toolsData;
    } catch (err) {
      console.error("[MottoTools] loadTools error:", err);
      throw err;
    }
  };

  const getTools = () => (toolsData && Array.isArray(toolsData.tools) ? toolsData.tools : []);
  const getCategories = () => (toolsData && Array.isArray(toolsData.categories) ? toolsData.categories : []);
  const findToolById = (id) => getTools().find((t) => t.id === id);
  const findCategoryById = (id) => getCategories().find((c) => c.id === id);

  // ---- お気に入り管理 ----
  // LocalStorage の値が破損していても文字列IDの配列として安全に扱う
  const sanitizeIdList = (value, limit = 0) => {
    if (!Array.isArray(value)) return [];
    const result = [];
    for (const item of value) {
      if (typeof item !== "string" || item === "" || result.includes(item)) continue;
      result.push(item);
      if (limit > 0 && result.length >= limit) break;
    }
    return result;
  };

  const getFavorites = () => sanitizeIdList(storageGet(STORAGE_KEY_FAVORITES, []));
  const isFavorite = (toolId) => getFavorites().includes(toolId);
  const toggleFavorite = (toolId) => {
    const favs = getFavorites();
    const idx = favs.indexOf(toolId);
    if (idx >= 0) {
      favs.splice(idx, 1);
      storageSet(STORAGE_KEY_FAVORITES, favs);
      return false;
    } else {
      favs.push(toolId);
      storageSet(STORAGE_KEY_FAVORITES, favs);
      return true;
    }
  };
  const getFavoriteTools = () => {
    const ids = getFavorites();
    const tools = getTools();
    return tools.filter((t) => ids.includes(t.id));
  };

  // ---- 最近使用履歴 ----
  const getRecent = () => sanitizeIdList(storageGet(STORAGE_KEY_RECENT, []), RECENT_MAX);
  const addRecent = (toolId) => {
    const recents = getRecent();
    const filtered = recents.filter((id) => id !== toolId);
    filtered.unshift(toolId);
    if (filtered.length > RECENT_MAX) filtered.length = RECENT_MAX;
    storageSet(STORAGE_KEY_RECENT, filtered);
  };
  const removeRecent = (toolId) => {
    storageSet(STORAGE_KEY_RECENT, getRecent().filter((id) => id !== toolId));
  };
  const clearRecent = () => {
    storageSet(STORAGE_KEY_RECENT, []);
  };
  const getRecentTools = () => {
    const ids = getRecent();
    const tools = getTools();
    return ids.map((id) => tools.find((t) => t.id === id)).filter(Boolean);
  };

  // ---- 人気・新着ツール ----
  const getPopularTools = () => getTools().filter((t) => t.popular);
  const getNewTools = (limit = 6) =>
    [...getTools()]
      .sort((a, b) => String(b.addedAt || "").localeCompare(String(a.addedAt || "")))
      .slice(0, limit);

  // ---- 検索・フィルタ ----
  const filterTools = (tools, { query, categoryId }) => {
    const q = (query || "").toLowerCase().trim();
    return tools.filter((tool) => {
      const category = findCategoryById(tool.category);
      const matchQuery =
        !q ||
        tool.name.toLowerCase().includes(q) ||
        tool.description.toLowerCase().includes(q) ||
        (tool.tags || []).some((tag) => String(tag).toLowerCase().includes(q)) ||
        (category && (
          category.name.toLowerCase().includes(q) ||
          (category.description || "").toLowerCase().includes(q)
        ));
      const matchCategory = !categoryId || tool.category === categoryId;
      return matchQuery && matchCategory;
    });
  };

  // ---- ツールカードHTML生成 ----
  const renderToolCard = (tool, options = {}) => {
    const { showFavorite = false } = options;
    const isFav = isFavorite(tool.id);
    const heartClass = ["btn--favorite", isFav ? "btn--favorite--active" : ""].join(" ");
    const heartTitle = isFav ? "お気に入りから解除" : "お気に入りに追加";
    const heartHtml = showFavorite
      ? `<button type="button" class="${heartClass}" data-action="toggle-favorite" data-tool-id="${escapeHtml(tool.id)}" title="${escapeHtml(heartTitle)}" aria-label="${escapeHtml(heartTitle)}">${ICONS.heart}</button>`
      : "";
    const popularBadge = tool.popular
      ? `<span class="badge badge--popular" title="人気のツール">🔥 人気</span>`
      : "";

    // 個別ページが未作成（available: false）のツールへのリンクは表示しない
    const footerHtml = tool.available
      ? `<a href="${escapeHtml(tool.file)}" class="btn btn--sm btn--primary" data-action="open-tool" data-tool-id="${escapeHtml(tool.id)}">開く</a>`
      : `<span class="badge badge--soon" title="このツールは現在準備中です">準備中</span>`;

    return `
      <article class="card tool-card${tool.available ? "" : " tool-card--soon"}" data-tool-id="${escapeHtml(tool.id)}">
        <div class="tool-card__header">
          <div class="tool-card__info">
            <span class="tool-card__icon" aria-hidden="true">${escapeHtml(tool.icon)}</span>
            <h3 class="tool-card__title">${escapeHtml(tool.name)}</h3>
          </div>
          <div class="tool-card__header-actions">
            ${popularBadge}
            ${heartHtml}
          </div>
        </div>
        <div class="tool-card__body">
          <p class="tool-card__description">${escapeHtml(tool.description)}</p>
          <div class="tool-card__tags">
            ${(tool.tags || []).map((tag) => `<span class="tool-card__tag">${escapeHtml(tag)}</span>`).join("")}
          </div>
        </div>
        <div class="tool-card__footer">
          ${footerHtml}
        </div>
      </article>
    `;
  };

  // ---- ツール一覧コンテナへレンダリング ----
  const renderToolsGrid = (containerId, tools, options = {}) => {
    const container = document.getElementById(containerId);
    if (!container) return;
    if (!tools || tools.length === 0) {
      const {
        emptyIcon = "🔍",
        emptyTitle = "ツールが見つかりませんでした",
        emptyDescription = "別のキーワードやカテゴリーをお試しください。",
      } = options;
      container.innerHTML = `
        <div class="empty-state">
          <span class="empty-state__icon" aria-hidden="true">${escapeHtml(emptyIcon)}</span>
          <h2 class="empty-state__title">${escapeHtml(emptyTitle)}</h2>
          <p class="empty-state__description">${escapeHtml(emptyDescription)}</p>
        </div>
      `;
      return;
    }
    container.innerHTML = tools.map((tool) => renderToolCard(tool, options)).join("");
  };

  // ---- ナビゲーションのアクティブ状態 ----
  const setActiveNav = () => {
    const fullPath = location.pathname || "";
    const path = fullPath.split("/").pop() || "index.html";
    // tools/ 配下の個別ツールページでは「ツール一覧」をアクティブにする
    const isToolPage = /\/tools\/[^/]+$/.test(fullPath);
    document.querySelectorAll(".nav__link").forEach((link) => {
      const href = link.getAttribute("href");
      const linkFile = href ? href.split("?")[0].split("/").pop() : "";
      const active = linkFile === path || (isToolPage && linkFile === "tools.html");
      link.classList.toggle("nav__link--active", active);
      if (active) {
        link.setAttribute("aria-current", "page");
      } else {
        link.removeAttribute("aria-current");
      }
    });
  };

  // ---- トースト通知 ----
  const showToast = (message, type = "info", duration = 3500) => {
    let container = document.getElementById("toast-container");
    if (!container) {
      container = document.createElement("div");
      container.id = "toast-container";
      container.className = "toast-container";
      document.body.appendChild(container);
    }
    const toast = document.createElement("div");
    toast.className = `toast toast--${type}`;
    const iconMap = { success: "✓", error: "✕", warning: "⚠", info: "ℹ" };
    toast.innerHTML = `
      <span class="toast__icon" aria-hidden="true">${iconMap[type] || "ℹ"}</span>
      <span class="toast__message">${escapeHtml(message)}</span>
      <button type="button" class="toast__close" data-action="dismiss-toast" aria-label="閉じる">${ICONS.close}</button>
    `;
    container.appendChild(toast);
    requestAnimationFrame(() => toast.classList.add("toast--show"));
    const timer = setTimeout(() => dismissToast(toast), duration);
    toast.querySelector('[data-action="dismiss-toast"]').addEventListener("click", () => {
      clearTimeout(timer);
      dismissToast(toast);
    });
  };

  const dismissToast = (toast) => {
    toast.classList.remove("toast--show");
    setTimeout(() => toast.remove(), 300);
  };

  // ---- 汎用ストレージラッパー（ゲーム等の拡張用） ----
  // ツール固有スクリプトから localStorage を直接操作せず、
  // 共通の破損耐性ラッパー経由で key-value を読み書きする。
  const getStoredItem = (key, fallback) => storageGet(key, fallback);
  const setStoredItem = (key, value) => storageSet(key, value);

  // ---- 結果コピー ----
  const copyToClipboard = async (text) => {
    try {
      await navigator.clipboard.writeText(text);
      showToast("クリップボードにコピーしました", "success");
      return true;
    } catch (err) {
      try {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.setAttribute("readonly", "");
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
        showToast("クリップボードにコピーしました", "success");
        return true;
      } catch (e) {
        showToast("コピーに失敗しました", "error");
        return false;
      }
    }
  };

  // ---- エラー表示/非表示 ----
  const showError = (containerId, message) => {
    const container = document.getElementById(containerId);
    if (!container) return;
    container.innerHTML = `<div class="error-message" role="alert">${ICONS.shield}<span>${escapeHtml(message)}</span></div>`;
    container.classList.remove("error-message--hidden");
  };

  const hideError = (containerId) => {
    const container = document.getElementById(containerId);
    if (!container) return;
    const el = container.querySelector(".error-message");
    if (el) el.remove();
    if (container.querySelectorAll(".error-message, .alert").length === 0) {
      container.classList.add("error-message--hidden");
    }
  };

  // ---- 入力値リセット ----
  const resetFormInputs = (form) => {
    if (!form) return;
    form.reset();
    const errorEl = form.querySelector(".error-message");
    if (errorEl) errorEl.remove();
  };

  // ---- 初期化 ----
  const init = () => {
    initTheme();
    setActiveNav();

    // テーマ切り替えボタン
    document.querySelectorAll('[data-action="toggle-theme"]').forEach((btn) => {
      btn.addEventListener("click", toggleTheme);
    });

    // お気に入りボタン（委譲）
    document.body.addEventListener("click", (e) => {
      const btn = e.target.closest('[data-action="toggle-favorite"]');
      if (btn) {
        e.preventDefault();
        const toolId = btn.getAttribute("data-tool-id");
        if (!toolId) return;
        const added = toggleFavorite(toolId);
        btn.classList.toggle("btn--favorite--active", added);
        btn.setAttribute("aria-label", added ? "お気に入りから解除" : "お気に入りに追加");
        btn.setAttribute("title", added ? "お気に入りから解除" : "お気に入りに追加");
        showToast(added ? "お気に入りに追加しました" : "お気に入りから削除しました", "info");
      }
    });

    // ツールを開いたときに最近使用履歴へ記録（遷移自体は止めない）
    document.body.addEventListener("click", (e) => {
      const link = e.target.closest('[data-action="open-tool"]');
      if (link) {
        const toolId = link.getAttribute("data-tool-id");
        if (toolId) addRecent(toolId);
      }
    });

    // コピーボタン（委譲）
    document.body.addEventListener("click", async (e) => {
      const btn = e.target.closest('[data-action="copy-to-clipboard"]');
      if (btn) {
        e.preventDefault();
        const targetId = btn.getAttribute("data-target");
        let text = "";
        if (targetId) {
          const el = document.getElementById(targetId);
          text = el ? el.textContent || el.value || "" : "";
        } else {
          text = btn.getAttribute("data-text") || "";
        }
        await copyToClipboard(text);
      }
    });

    // リセットボタン（委譲）
    document.body.addEventListener("click", (e) => {
      const btn = e.target.closest('[data-action="reset-form"]');
      if (btn) {
        e.preventDefault();
        const targetId = btn.getAttribute("data-target");
        const form = targetId ? document.getElementById(targetId) : btn.closest("form");
        if (form) resetFormInputs(form);
        showToast("入力内容をリセットしました", "info");
      }
    });

    // 外部リンクを新しいタブで開く
    document.querySelectorAll('a[href^="http"]').forEach((link) => {
      link.setAttribute("target", "_blank");
      link.setAttribute("rel", "noopener noreferrer");
    });
  };

  // ---- 公開API ----
  return {
    init,
    ICONS,
    escapeHtml,
    loadTools,
    getTools,
    getCategories,
    findToolById,
    findCategoryById,
    getFavorites,
    isFavorite,
    toggleFavorite,
    getFavoriteTools,
    getRecent,
    addRecent,
    removeRecent,
    clearRecent,
    getRecentTools,
    getPopularTools,
    getNewTools,
    filterTools,
    renderToolCard,
    renderToolsGrid,
    setActiveNav,
    showToast,
    showError,
    hideError,
    copyToClipboard,
    resetFormInputs,
    getStoredItem,
    setStoredItem,
    currentTheme: () => currentTheme,
  };
})();

// DOM読み込み完了時に初期化
document.addEventListener("DOMContentLoaded", () => {
  MottoTools.init();
});
