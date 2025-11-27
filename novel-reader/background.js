let isReading = false;
let speed = 5;
let currentTabId = null; // 読み上げ中のタブIDを保持

// 起動時に速度を復元
chrome.storage.sync.get("speed", (data) => {
  if (typeof data.speed === "number") {
    speed = data.speed;
  }
});

// メッセージ受信
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.command === "updateSpeed") {
    speed = msg.speed;
    chrome.storage.sync.set({ speed });
  }

  if (msg.command === "startRead") {
    isReading = true;
    // currentTabId は speakLines 受信時に確定させる
    if (sendResponse) sendResponse({ ok: true });
    return;
  }

  if (msg.command === "stopRead") {
    isReading = false;
    currentTabId = null;
    chrome.tts.stop();
    if (sendResponse) sendResponse({ ok: true });
    return;
  }

  // content.js から来る（最初の1回で tab.id を確定）
  if (msg.command === "speakLines") {
    if (sender.tab && sender.tab.id !== undefined) {
      currentTabId = sender.tab.id;
      readLinesSequentially(msg.lines, sender.tab.id);
    }
    if (sendResponse) sendResponse({ ok: true });
    return;
  }
});

// 行を順番に読み上げて、毎行ハイライト＋最後に next へ
async function readLinesSequentially(lines, tabId) {
  for (let i = 0; i < lines.length; i++) {
    if (!isReading) return;

    // 今の行をハイライトさせる
    chrome.tabs.sendMessage(
      tabId,
      { command: "highlightLine", index: i },
      () => {
        // ここで lastError を読んでおくことで
        // "The message port closed..." を抑制
        if (chrome.runtime.lastError) {
          console.warn("highlightLine sendMessage error:", chrome.runtime.lastError.message);
        }
      }
    );

    await speak(lines[i]);
  }

  // 全行読み終えたら next へ
  if (isReading && tabId !== undefined) {
    chrome.tabs.sendMessage(
      tabId,
      { command: "goNext" },
      () => {
        if (chrome.runtime.lastError) {
          console.warn("goNext sendMessage error:", chrome.runtime.lastError.message);
        }
      }
    );
  }
}

function speak(text) {
  return new Promise((resolve) => {
    chrome.tts.speak(text, {
      rate: speed,
      onEvent: (event) => {
        if (event.type === "end" || event.type === "error") {
          resolve();
        }
      }
    });
  });
}

// 🔁 ページ遷移(更新)を監視して、同じタブで isReading 中なら自動再開
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (!isReading) return;
  if (tabId !== currentTabId) return;
  if (changeInfo.status !== "complete") return;

  // ページ読み込み完了 → content.js 注入 → collectText で再度行収集＆読み上げ
  chrome.scripting.executeScript(
    {
      target: { tabId },
      files: ["content.js"]
    },
    () => {
      if (chrome.runtime.lastError) {
        console.warn("executeScript (onUpdated) error:", chrome.runtime.lastError.message);
        return;
      }

      chrome.tabs.sendMessage(
        tabId,
        { command: "collectText" },
        () => {
          // ここも lastError を取っておくことで
          // "The message port closed..." の警告を抑制
          if (chrome.runtime.lastError) {
            console.warn("collectText sendMessage (onUpdated) error:", chrome.runtime.lastError.message);
          }
        }
      );
    }
  );
});
