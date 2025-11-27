document.addEventListener("DOMContentLoaded", () => {
  const speedInput = document.getElementById("speed");

  // 保存済み速度の復元
  chrome.storage.sync.get("speed", (data) => {
    if (typeof data.speed === "number") {
      speedInput.value = data.speed;
    }
  });

  speedInput.addEventListener("change", () => {
    const value = Number(speedInput.value) || 5;
    chrome.runtime.sendMessage({ command: "updateSpeed", speed: value });
  });

  document.getElementById("start").addEventListener("click", () => {
    // 読み上げフラグON
    chrome.runtime.sendMessage({ command: "startRead" });

    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      const tab = tabs[0];
      if (!tab || tab.id === undefined) {
        alert("アクティブなタブが見つかりません。");
        return;
      }

      // まず content.js をこのタブに注入
      chrome.scripting.executeScript(
        {
          target: { tabId: tab.id },
          files: ["content.js"]
        },
        () => {
          if (chrome.runtime.lastError) {
            console.warn("executeScript error:", chrome.runtime.lastError.message);
            alert(
              "このタブにはコンテンツスクリプトを挿入できません。\n\n" +
              "エラー: " + chrome.runtime.lastError.message + "\n\n" +
              "chrome:// や 拡張機能ページ などでは動作しません。\n" +
              "小説サイトの本文ページ（http/https）を開いた状態で実行してください。"
            );
            return;
          }

          // 注入に成功したら collectText を送る
          chrome.tabs.sendMessage(
            tab.id,
            { command: "collectText" },
            () => {
              if (chrome.runtime.lastError) {
                console.warn("collectText sendMessage error:", chrome.runtime.lastError.message);
                alert(
                  "メッセージ送信でエラーが発生しました。\n\n" +
                  "エラー: " + chrome.runtime.lastError.message
                );
              }
            }
          );
        }
      );
    });
  });

  document.getElementById("stop").addEventListener("click", () => {
    chrome.runtime.sendMessage({ command: "stopRead" });
  });
});
