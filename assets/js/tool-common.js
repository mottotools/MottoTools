/* ============================================================
   MottoTools - 個別ツールページ共通スクリプト
   ・ページ表示時に最近使用履歴へ記録
   ・お気に入りボタンの初期表示と同期
   ・共通リセットボタンの処理
   ・data/tools.json からツール名・説明を補完
   ============================================================ */

const MottoToolPage = (() => {
  const FAV_ADD = "お気に入りに追加";
  const FAV_REMOVE = "お気に入りから解除";

  const setup = (options = {}) => {
    const toolId = document.body.getAttribute("data-tool-id") || "";
    const favBtn = document.getElementById("tool-favorite");

    const syncFavorite = () => {
      if (!favBtn || !toolId) return;
      const fav = MottoTools.isFavorite(toolId);
      favBtn.classList.toggle("btn--favorite--active", fav);
      favBtn.setAttribute("aria-label", fav ? FAV_REMOVE : FAV_ADD);
      favBtn.setAttribute("title", fav ? FAV_REMOVE : FAV_ADD);
      favBtn.setAttribute("aria-pressed", String(fav));
    };

    if (favBtn && toolId) {
      if (!favBtn.querySelector("svg")) {
        favBtn.innerHTML = MottoTools.ICONS.heart;
      }
      syncFavorite();
      // common.js の委譲クリック処理（お気に入り切り替え）の後に表示を同期する
      favBtn.addEventListener("click", () => {
        setTimeout(syncFavorite, 0);
      });
    }

    if (toolId) {
      // 個別ツールページを開いた時点で最近使用履歴に記録する
      MottoTools.addRecent(toolId);
    }

    // ツールごとのリセット処理
    document.querySelectorAll('[data-action="tool-reset"]').forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.preventDefault();
        if (typeof options.onReset === "function") {
          options.onReset();
        }
        if (options.resetMessage !== false) {
          MottoTools.showToast(options.resetMessage || "入力内容をリセットしました", "info");
        }
      });
    });

    // ツール名・説明を data/tools.json から補完する（静的HTMLと同じ内容）
    if (toolId) {
      (async () => {
        try {
          const data = await MottoTools.loadTools();
          const tool = data.tools.find((t) => t.id === toolId);
          if (!tool) return;
          document.title = `${tool.name} | MottoTools - もっと便利に。もっと手軽に。`;
          document.querySelectorAll("[data-tool-name]").forEach((el) => {
            el.textContent = tool.name;
          });
          document.querySelectorAll("[data-tool-title]").forEach((el) => {
            el.textContent = tool.name;
          });
          document.querySelectorAll("[data-tool-description]").forEach((el) => {
            el.textContent = tool.description;
          });
          document.querySelectorAll("[data-tool-icon]").forEach((el) => {
            el.textContent = tool.icon;
          });
        } catch (err) {
          // ページ本体の機能は data/tools.json に依存しないため、失敗しても続行する
          console.error("[MottoTools] tool meta load error:", err);
        }
      })();
    }

    if (typeof options.onReady === "function") {
      try {
        options.onReady();
      } catch (err) {
        console.error("[MottoTools] tool onReady error:", err);
      }
    }
    return Promise.resolve();
  };

  // ---- 共通の表示ヘルパー ----
  const pad2 = (n) => String(n).padStart(2, "0");

  const formatBytes = (bytes) => {
    if (!Number.isFinite(bytes)) return "-";
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  };

  const formatInt = (n) => Number(n).toLocaleString("ja-JP");

  return { setup, pad2, formatBytes, formatInt };
})();
