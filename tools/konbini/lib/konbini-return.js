(function() {
  // --- 人生シミュレーター連携（第3段階：勤務結果の受け渡し） ---
  // ゲーム本体（game.js）は変更せず、UIとウィンドウ操作のみを追加する。
  // 第3段階で所得・行動力・評判の連動を行うための受け渡し設計を含む。

  function addReturnButton() {
    var toolbar = document.getElementById('toolbar');
    if (!toolbar || document.getElementById('konbiniReturnBtn')) return;
    var btn = document.createElement('button');
    btn.id = 'konbiniReturnBtn';
    btn.textContent = '人生シミュレーターに戻る';
    btn.style.marginLeft = '0.5rem';
    toolbar.appendChild(btn);
    btn.addEventListener('click', function() {
      // ゲーム終了：日報表示中の自動翌日進行タイマーを止める
      try {
        if (typeof window.__stopKonbiniAutoNextDay === 'function') window.__stopKonbiniAutoNextDay();
      } catch (e) {}

      // 二重報酬防止用の一意IDを発行
      var sessionId = 'konbini_' + Date.now() + '_' + Math.random().toString(36).slice(2, 10);

      // ゲーム結果を取得（game.js が公開した関数から）
      var gameResult = null;
      try {
        if (typeof window.getKonbiniGameResult === 'function') {
          gameResult = window.getKonbiniGameResult();
        }
      } catch (e) {
        // 結果取得失敗時は null のまま
      }

      // 結果データを構築
      var result = {
        sessionId: sessionId,
        quit: true,
        returnedAt: Date.now(),
        gameResult: gameResult
      };

      // オーナー（人生シミュレーター）に結果を渡す
      if (window.opener && !window.opener.closed) {
        try {
          if (typeof window.opener.__onKonbiniGameResult === 'function') {
            window.opener.__onKonbiniGameResult(result);
          }
        } catch (e) {
          // 異オリジン等でアクセス不可の場合は無視
        }
      }

      window.close();
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', addReturnButton);
  } else {
    addReturnButton();
  }
})();
