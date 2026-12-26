(function() {
  // --- 人生シミュレーター連携（第2段階：別ページ起動） ---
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
      // ゲーム結果をライフシミュレーター側に渡す（第3段階で使用）
      try {
        var save = localStorage.getItem('konbini-save');
        localStorage.setItem('konbini_game_result', JSON.stringify({
          quit: true,
          returnedAt: Date.now(),
          konbiniSave: save ? JSON.parse(save) : null
        }));
      } catch (e) {
        // localStorage 利用不可でも致命エラーにしない
      }
      // オーナー（人生シミュレーター）に通知
      if (window.opener && !window.opener.closed) {
        try {
          if (typeof window.opener.__onKonbiniGameReturned === 'function') {
            window.opener.__onKonbiniGameReturned();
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
