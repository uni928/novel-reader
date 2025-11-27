// 行頭に「全角スペース / 「 / 『」がある行を対象
// その前に半角スペースやタブがあっても許容
const targetPattern = /^[ \t　]*[　「『]/;

// 読み上げ対象行に対応する DOM 要素一覧（lines と同じ順序）
let lineInfos = [];

(function () {
  console.log("Novel Auto Reader content.js injected (ハイライト版)");

  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (msg.command === "collectText") {
      const lines = collectTargetLines();
      console.log("収集された行数:", lines.length);
      chrome.runtime.sendMessage({ command: "speakLines", lines });
      if (sendResponse) sendResponse({ ok: true });
      return; // 応答済み
    }

    if (msg.command === "goNext") {
      goNextPage();
      if (sendResponse) sendResponse({ ok: true });
      return;
    }

    if (msg.command === "highlightLine") {
      highlightLine(msg.index);
      if (sendResponse) sendResponse({ ok: true });
      return;
    }
  });

  // ページ内のテキストノードを全部走査して、
  // 改行ごとに分割 → 行頭パターンでフィルタ
  function collectTargetLines() {
    lineInfos = []; // リセット

    const walker = document.createTreeWalker(
      document.body,
      NodeFilter.SHOW_TEXT,
      {
        acceptNode(node) {
          if (!node.nodeValue) return NodeFilter.FILTER_REJECT;
          // 空白だけのテキストは無視
          if (node.nodeValue.replace(/\s+/g, "").length === 0) {
            return NodeFilter.FILTER_REJECT;
          }
          // script/style などは無視
          const parent = node.parentElement;
          if (!parent) return NodeFilter.FILTER_REJECT;
          const tag = parent.tagName;
          if (tag === "SCRIPT" || tag === "STYLE" || tag === "NOSCRIPT") {
            return NodeFilter.FILTER_REJECT;
          }
          return NodeFilter.FILTER_ACCEPT;
        }
      },
      false
    );

    const result = [];

    while (walker.nextNode()) {
      const textNode = walker.currentNode;
      const rawText = textNode.nodeValue;
      const parent = textNode.parentElement;

      // 改行単位で分解
      const rawLines = rawText.split(/\r?\n/);

      for (let rawLine of rawLines) {
        // 末尾の空白だけ削る（先頭は削らない）
        const lineNoTrailing = rawLine.replace(/\s+$/u, "");

        if (targetPattern.test(lineNoTrailing)) {
          // 読み上げ用にはインデントを落として本文だけにする
          const readable = lineNoTrailing.replace(/^[ \t　]+/u, "");
          if (readable.length > 0) {
            result.push(readable);
            // ハイライトには親要素単位で扱う（1行＝1段落前後のイメージ）
            lineInfos.push({
              element: parent
            });
          }
        }
      }
    }

    return result;
  }

  function goNextPage() {
    const links = Array.from(document.querySelectorAll("a"));
    const link = links.find(a =>
      (a.className && a.className.includes("next")) ||
      (a.rel && a.rel.includes("next")) ||
      (a.innerText && a.innerText.includes("next"))
    );

    if (link) {
      console.log("nextリンクをクリック:", link.href || link.innerText);
      link.click();
    } else {
      console.log("nextリンクが見つかりませんでした");
    }
  }

  // 指定 index の行を範囲選択し、スクロールする
  function highlightLine(index) {
    const info = lineInfos[index];
    if (!info || !info.element) return;

    const el = info.element;

    // Selection で範囲選択（ブラウザの標準ハイライトを利用）
    const range = document.createRange();
    try {
      range.selectNodeContents(el);
    } catch (e) {
      console.warn("selectNodeContents 失敗:", e);
      return;
    }

    const sel = window.getSelection();
    if (!sel) return;
    sel.removeAllRanges();
    sel.addRange(range);

    // 要素の位置を基準にスクロール
    const rect = el.getBoundingClientRect();
    const currentScrollY = window.scrollY || window.pageYOffset || 0;

    // 画面中央より少し下（例: 上から 30% くらいの位置）に来るように調整
    const targetY = currentScrollY + rect.top - window.innerHeight * 0.3;

    window.scrollTo({
      top: targetY,
      behavior: "smooth"
    });
  }
})();
