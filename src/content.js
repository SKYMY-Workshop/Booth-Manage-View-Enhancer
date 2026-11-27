(function () {
  "use strict";

  const STORAGE_KEY_COLLAPSED = "booth_variation_default_collapsed";
  const STORAGE_KEY_TAGS_HIDDEN = "booth_tags_default_hidden";
  const STORAGE_KEY_COMPACT = "booth_compact_mode";
  const STORAGE_KEY_TILE = "booth_tile_mode";
  const STORAGE_KEY_TILE_HEIGHT = "booth_tile_height";
  const STORAGE_KEY_SUMMARY_HIDDEN = "booth_summary_hidden";

  const DEFAULT_TILE_HEIGHT = 420;

  // 加工前の商品は CSS で隠し、加工が済んだ商品から順に見せる
  // （元の一覧が一瞬見えるのを防ぐ）
  const PENDING_CLASS = "booth-enhancer-pending";
  const READY_CLASS = "booth-ready";
  document.documentElement.classList.add(PENDING_CLASS);

  function revealItems() {
    clearTimeout(revealTimer);
    document.documentElement.classList.remove(PENDING_CLASS);
  }

  // 設定の読み込みに失敗しても一覧が隠れたままにならないようにする保険
  const revealTimer = setTimeout(revealItems, 3000);

  let settings = null;
  let currentTileHeight = DEFAULT_TILE_HEIGHT;

  /**
   * 要素から直接のテキストノードのみ取得する（子要素のテキストを除外）
   */
  function getDirectText(el) {
    let text = "";
    for (const node of el.childNodes) {
      if (node.nodeType === Node.TEXT_NODE) {
        text += node.textContent;
      }
    }
    return text.trim();
  }

  /**
   * 数値セルから .data-heading を除いた値テキストを取得する
   */
  function getValueText(li, selector) {
    const el = li.querySelector(selector);
    if (!el) return "–";
    const countEl = el.querySelector(".count");
    if (countEl) return countEl.textContent.trim();
    return getDirectText(el) || "–";
  }

  /**
   * バリエーション行からデータを抽出する
   */
  function parseVariationRow(li) {
    const label = li.querySelector(".dashboard-items-variation-label");
    // 新構造では商品名は span.break-all 内に入る。無ければラベル直下のテキストノードにフォールバック
    const nameSpan = label ? label.querySelector("span.break-all") : null;
    const name = nameSpan
      ? nameSpan.textContent.trim()
      : label
        ? getDirectText(label)
        : "";
    const price = getValueText(li, ".number.price");
    const stock = getValueText(li, ".number.stock");
    const qty = getValueText(li, ".number.sales_quantity");
    const sales = getValueText(li, ".number.sales_subtotal");
    return { name, price, stock, qty, sales };
  }

  function parseMoney(str) {
    const cleaned = str.replace(/[¥,\s–-]/g, "");
    const num = parseInt(cleaned, 10);
    return isNaN(num) ? 0 : num;
  }

  function parseQty(str) {
    const cleaned = str.replace(/[,\s–-]/g, "");
    const num = parseInt(cleaned, 10);
    return isNaN(num) ? 0 : num;
  }

  /**
   * バリエーション行の一覧を取得する
   * （BOOTHの構造変更により li.row → li.flex 等になったため直下の li を対象にする）
   */
  function getVariationRows(originalVariation) {
    return originalVariation.querySelectorAll(":scope > li");
  }

  /**
   * 合計（件数・販売数・売上）だけを計算する。畳んだタイルに出すのはこれだけ
   */
  function computeTotals(originalVariation) {
    const rows = getVariationRows(originalVariation);
    let totalQty = 0;
    let totalSales = 0;
    rows.forEach((li) => {
      totalQty += parseQty(getValueText(li, ".number.sales_quantity"));
      totalSales += parseMoney(getValueText(li, ".number.sales_subtotal"));
    });
    return { count: rows.length, totalQty, totalSales };
  }

  function appendCell(tr, tagName, className, text) {
    const cell = document.createElement(tagName);
    if (className) cell.className = className;
    cell.textContent = text;
    tr.appendChild(cell);
    return cell;
  }

  /**
   * コンパクトテーブルを生成する
   */
  function buildCompactTable(variations) {
    const table = document.createElement("table");
    table.className = "booth-compact-table";

    const thead = document.createElement("thead");
    const headRow = document.createElement("tr");
    appendCell(headRow, "th", "", "バリエーション");
    appendCell(headRow, "th", "num", "価格");
    appendCell(headRow, "th", "num", "在庫");
    appendCell(headRow, "th", "num", "販売数");
    appendCell(headRow, "th", "num", "売上金額");
    thead.appendChild(headRow);
    table.appendChild(thead);

    const tbody = document.createElement("tbody");
    variations.forEach((v) => {
      const tr = document.createElement("tr");
      appendCell(tr, "td", "variation-name", v.name).title = v.name;
      appendCell(tr, "td", "num", v.price);
      appendCell(tr, "td", "num", v.stock);
      appendCell(tr, "td", "num", parseQty(v.qty).toLocaleString());
      appendCell(tr, "td", "num", "¥" + parseMoney(v.sales).toLocaleString());
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);

    return table;
  }

  /**
   * コンパクトテーブルがまだ無ければ作る。
   * 畳んだままの商品では作らず、展開されたときに初めて作る
   */
  function ensureCompactTable(item) {
    const compactWrap = item.querySelector(".booth-compact-table-wrap");
    const originalVariation = item.querySelector("ul.dashboard-items-variation");
    if (!compactWrap || !originalVariation || compactWrap.firstChild) return;

    const variations = Array.from(getVariationRows(originalVariation)).map(parseVariationRow);
    compactWrap.appendChild(buildCompactTable(variations));
  }

  /**
   * 商品1件にUI要素を追加する
   */
  function processItem(item) {
    if (item.classList.contains(READY_CLASS)) return;
    // 途中で失敗しても隠れたままにならないよう、先に印を付ける
    item.classList.add(READY_CLASS);

    const originalVariation = item.querySelector("ul.dashboard-items-variation");
    if (originalVariation) {
      const { count, totalQty, totalSales } = computeTotals(originalVariation);

      // サマリー（合計）を独立要素として作成（折りたたんでも表示される）
      const summary = document.createElement("div");
      summary.className = "booth-compact-summary";
      const summaryLabel = document.createElement("span");
      summaryLabel.className = "summary-label";
      summaryLabel.textContent = `　合計 (${count})`;
      const summaryQty = document.createElement("span");
      summaryQty.className = "summary-value";
      summaryQty.textContent = `販売数: ${totalQty.toLocaleString()}`;
      const summarySales = document.createElement("span");
      summarySales.className = "summary-value";
      summarySales.textContent = `売上: ¥${totalSales.toLocaleString()}`;
      summary.append(summaryLabel, summaryQty, summarySales);

      // テーブルの入れ物だけ先に作る（中身は展開時に作る）
      const compactWrap = document.createElement("div");
      compactWrap.className = "booth-compact-table-wrap";

      // サマリー → テーブルの順で挿入
      originalVariation.after(summary);
      summary.after(compactWrap);

      // サマリー非表示の適用
      if (settings.summaryHidden) {
        summary.classList.add("booth-summary-hidden");
      }

      // コンパクトモードの適用
      if (settings.compact) {
        originalVariation.style.display = "none";
      } else {
        summary.style.display = "none";
        compactWrap.style.display = "none";
      }

      // 折りたたみボタン
      const btn = document.createElement("button");
      btn.className = "booth-variation-toggle-btn";
      btn.textContent = "▼";
      btn.title = "バリエーションを折りたたむ/展開する";

      const collapseTarget = settings.compact ? compactWrap : originalVariation;
      if (settings.defaultCollapsed) {
        collapseTarget.classList.add("booth-collapsed");
        btn.classList.add("collapsed");
        // タイルモード時は CSS 側でこのクラスを見て高さを auto にする
        item.classList.add("booth-item-collapsed");
      } else if (settings.compact) {
        ensureCompactTable(item);
      }

      btn.addEventListener("click", () => {
        const activeTarget = settings.compact ? compactWrap : originalVariation;
        const isCollapsed = activeTarget.classList.toggle("booth-collapsed");
        if (!isCollapsed && settings.compact) {
          ensureCompactTable(item);
        }
        btn.classList.toggle("collapsed", isCollapsed);
        item.classList.toggle("booth-item-collapsed", isCollapsed);
      });

      item.appendChild(btn);
    }

    // タグ非表示
    const tagsList = item.querySelector("ul.dashboard-items-tags");
    if (tagsList && settings.tagsHidden) {
      tagsList.classList.add("booth-tags-hidden");
    }

    // タイルモードのレイアウト
    if (settings.tile) {
      setTileLayout(item, true);
    }
  }

  /**
   * 読み込み済みの商品を加工する。
   * ページの読み込み中は、最後まで読み込まれた商品だけを対象にする
   */
  function processAvailableItems(parsingDone) {
    prepareList();

    document.querySelectorAll(`li.js-item-wrapper:not(.${READY_CLASS})`).forEach((item) => {
      // 次の要素がまだ無い商品は、HTMLの読み込み途中の可能性があるので次回に回す
      const complete =
        parsingDone || item.nextElementSibling || (item.parentElement && item.parentElement.nextSibling);
      if (complete) processItem(item);
    });
  }

  /**
   * 一覧の入れ物が現れた時点で、タイルモードのクラスと高さを付ける
   */
  let listPrepared = false;

  function prepareList() {
    if (listPrepared || !document.getElementById("items")) return;
    listPrepared = true;
    if (settings.tile) {
      applyTileClasses(true);
      applyTileHeight(currentTileHeight);
    }
  }

  /**
   * コンパクトモードの切り替え
   */
  function toggleCompactMode(compact) {
    document.querySelectorAll("li.js-item-wrapper").forEach((item) => {
      const original = item.querySelector("ul.dashboard-items-variation");
      const compactWrap = item.querySelector(".booth-compact-table-wrap");
      const summary = item.querySelector(".booth-compact-summary");
      if (!original || !compactWrap) return;

      if (compact) {
        const wasCollapsed = original.classList.contains("booth-collapsed");
        if (!wasCollapsed) ensureCompactTable(item);
        original.style.display = "none";
        compactWrap.style.display = "";
        if (summary) summary.style.display = "";
        compactWrap.classList.toggle("booth-collapsed", wasCollapsed);
        original.classList.remove("booth-collapsed");
      } else {
        const wasCollapsed = compactWrap.classList.contains("booth-collapsed");
        compactWrap.style.display = "none";
        if (summary) summary.style.display = "none";
        original.style.display = "";
        original.classList.toggle("booth-collapsed", wasCollapsed);
        compactWrap.classList.remove("booth-collapsed");
      }
    });
  }

  /**
   * 商品1件のレイアウトをタイル用に組み替える／元に戻す
   */
  function setTileLayout(item, enabled) {
    const footer = item.querySelector(".dashboard-item-footer");
    const summary = item.querySelector(".booth-compact-summary");
    const itemLabel = item.querySelector(".cell.item-label");
    if (!itemLabel) return;

    if (enabled) {
      // 1. 商品名を取り出してタイル最上部に配置
      if (!item.querySelector(".booth-tile-title")) {
        const nameLink = itemLabel.querySelector("span > a.nav, a.nav");
        const nameEmpty = itemLabel.querySelector("i.name-empty");
        const titleText = nameLink
          ? nameLink.textContent.trim()
          : nameEmpty
            ? nameEmpty.textContent.trim()
            : "";

        const titleDiv = document.createElement("div");
        titleDiv.className = "booth-tile-title";
        titleDiv.textContent = titleText;
        titleDiv.title = titleText;

        // 商品ページへのリンク
        if (nameLink) {
          titleDiv.style.cursor = "pointer";
          titleDiv.addEventListener("click", () => {
            window.open(nameLink.href, "_blank");
          });
        }

        // タイルの先頭（.cell.item-name-with-stock の先頭）に挿入
        const stockCell = item.querySelector(".cell.item-name-with-stock");
        if (stockCell) {
          stockCell.prepend(titleDiv);
        }
      }

      // 2. バッジ（公開中/下書き）をフッター内に移動
      const badge = itemLabel.querySelector(".badge");
      if (badge && footer && !badge.classList.contains("booth-badge-moved")) {
        const statsDiv = footer.querySelector(".dashboard-item-footer-stats");
        if (statsDiv) {
          statsDiv.appendChild(badge);
        }
        badge.classList.add("booth-badge-moved");
      }

      // 3. フッターを item-label 内に移動
      if (footer) {
        itemLabel.appendChild(footer);
        footer.classList.add("booth-footer-moved");
      }

      // 4. サマリーを item-label 内の末尾に移動
      if (summary) {
        itemLabel.appendChild(summary);
        summary.classList.add("booth-summary-moved");
      }

      // 5. 元の商品名・URL・brを非表示
      itemLabel.querySelectorAll("span, a.full-url, br").forEach((el) => {
        if (!el.closest(".dashboard-item-footer") && !el.closest(".booth-compact-summary")) {
          el.classList.add("booth-tile-hidden");
        }
      });
    } else {
      // === 元に戻す ===
      const stockCell = item.querySelector(".cell.item-name-with-stock");
      const compactWrap = item.querySelector(".booth-compact-table-wrap");

      // タイトル削除
      const titleDiv = item.querySelector(".booth-tile-title");
      if (titleDiv) titleDiv.remove();

      // バッジを元の場所に戻す
      const badge = item.querySelector(".badge.booth-badge-moved");
      if (badge) {
        itemLabel.prepend(badge);
        badge.classList.remove("booth-badge-moved");
      }

      // フッターを元に戻す
      if (footer && stockCell) {
        stockCell.appendChild(footer);
        footer.classList.remove("booth-footer-moved");
      }

      // サマリーを元に戻す
      if (summary && compactWrap) {
        compactWrap.before(summary);
        summary.classList.remove("booth-summary-moved");
      }

      // 非表示を解除
      itemLabel.querySelectorAll(".booth-tile-hidden").forEach((el) => {
        el.classList.remove("booth-tile-hidden");
      });
    }
  }

  /**
   * 一覧の入れ物にタイルモードのクラスを付け外しする
   */
  function applyTileClasses(enabled) {
    const itemsList = document.getElementById("items");
    if (!itemsList) return;

    itemsList.classList.toggle("booth-tile-mode", enabled);

    // 親セクションにクラスを付与（CSS幅制限解除用）
    const parentSection = itemsList.closest(".section");
    if (parentSection) {
      parentSection.classList.toggle("booth-tile-section", enabled);
    }
  }

  /**
   * タイル表示モードの切り替え
   */
  function toggleTileMode(enabled) {
    if (!document.getElementById("items")) return;

    applyTileClasses(enabled);

    // 加工済みの商品のレイアウトを組み替える
    document.querySelectorAll(`li.js-item-wrapper.${READY_CLASS}`).forEach((item) => {
      setTileLayout(item, enabled);
    });

    // 高さスライダーの表示切替
    const slider = document.querySelector(".booth-tile-height-control");
    if (slider) {
      slider.style.display = enabled ? "flex" : "none";
    }

    // 高さの指定は CSS 側でタイルモード時だけ効くので、解除時の後始末は不要
    if (enabled) {
      applyTileHeight(currentTileHeight);
    }
  }

  /**
   * タイルの高さを適用する
   */
  function applyTileHeight(height) {
    currentTileHeight = height;
    const itemsList = document.getElementById("items");
    if (!itemsList) return;

    // 全タイルを1個ずつ書き換えず、親の CSS 変数1つで反映する
    itemsList.style.setProperty("--booth-tile-height", height + "px");
  }

  /**
   * タイル高さ調整スライダーを作成する
   */
  function createHeightSlider(initialHeight, visible) {
    const wrap = document.createElement("div");
    wrap.className = "booth-tile-height-control";
    wrap.style.display = visible ? "flex" : "none";

    const label = document.createElement("label");
    label.textContent = "タイル高さ";

    const slider = document.createElement("input");
    slider.type = "range";
    slider.min = "250";
    slider.max = "800";
    slider.value = String(initialHeight);

    const valueLabel = document.createElement("span");
    valueLabel.className = "booth-height-value";
    valueLabel.textContent = initialHeight + "px";

    slider.addEventListener("input", () => {
      const val = parseInt(slider.value, 10);
      valueLabel.textContent = val + "px";
      applyTileHeight(val);
    });

    slider.addEventListener("change", () => {
      chrome.storage.sync.set({ [STORAGE_KEY_TILE_HEIGHT]: parseInt(slider.value, 10) });
    });

    wrap.appendChild(label);
    wrap.appendChild(slider);
    wrap.appendChild(valueLabel);
    document.body.appendChild(wrap);
  }

  /**
   * ポップアップからリアルタイムで設定変更を反映
   */
  function onSettingsChanged(changes) {
    if (changes[STORAGE_KEY_TAGS_HIDDEN]) {
      const hidden = changes[STORAGE_KEY_TAGS_HIDDEN].newValue;
      document.querySelectorAll("ul.dashboard-items-tags").forEach((el) => {
        el.classList.toggle("booth-tags-hidden", hidden);
      });
      settings.tagsHidden = hidden;
    }
    if (changes[STORAGE_KEY_SUMMARY_HIDDEN]) {
      const hidden = changes[STORAGE_KEY_SUMMARY_HIDDEN].newValue;
      document.querySelectorAll(".booth-compact-summary").forEach((el) => {
        el.classList.toggle("booth-summary-hidden", hidden);
      });
      settings.summaryHidden = hidden;
    }
    if (changes[STORAGE_KEY_COMPACT]) {
      const compact = changes[STORAGE_KEY_COMPACT].newValue;
      toggleCompactMode(compact);
      settings.compact = compact;
    }
    if (changes[STORAGE_KEY_TILE]) {
      const tile = changes[STORAGE_KEY_TILE].newValue;
      settings.tile = tile;
      toggleTileMode(tile);
    }
    if (changes[STORAGE_KEY_TILE_HEIGHT]) {
      const height = changes[STORAGE_KEY_TILE_HEIGHT].newValue;
      applyTileHeight(height);
      // スライダーの値も同期
      const slider = document.querySelector(".booth-tile-height-control input[type='range']");
      const valueLabel = document.querySelector(".booth-height-value");
      if (slider) slider.value = String(height);
      if (valueLabel) valueLabel.textContent = height + "px";
    }
  }

  /**
   * ページの読み込みが終わった後の仕上げ
   */
  function finish() {
    try {
      // 残りの商品を加工
      processAvailableItems(true);

      // 高さスライダー作成
      createHeightSlider(currentTileHeight, settings.tile);

      // 動的に商品が追加される場合に備えてMutationObserverで監視
      const itemsList = document.getElementById("items");
      if (itemsList) {
        const observer = new MutationObserver(() => {
          processAvailableItems(true);
        });
        observer.observe(itemsList, { childList: true });
      }

      chrome.storage.onChanged.addListener(onSettingsChanged);
    } finally {
      revealItems();
    }
  }

  /**
   * 加工を開始する。読み込み中なら、商品が届くたびに1件ずつ加工して見せる
   */
  function start() {
    if (document.readyState !== "loading") {
      finish();
      return;
    }

    processAvailableItems(false);

    const loadingObserver = new MutationObserver(() => {
      processAvailableItems(false);
    });
    loadingObserver.observe(document.documentElement, { childList: true, subtree: true });

    document.addEventListener(
      "DOMContentLoaded",
      () => {
        loadingObserver.disconnect();
        finish();
      },
      { once: true }
    );
  }

  // ===================================
  // 初期化
  // ===================================
  chrome.storage.sync.get(
    {
      [STORAGE_KEY_COLLAPSED]: true,
      [STORAGE_KEY_TAGS_HIDDEN]: true,
      [STORAGE_KEY_COMPACT]: true,
      [STORAGE_KEY_TILE]: true,
      [STORAGE_KEY_TILE_HEIGHT]: DEFAULT_TILE_HEIGHT,
      [STORAGE_KEY_SUMMARY_HIDDEN]: false,
    },
    (result) => {
      try {
        settings = {
          defaultCollapsed: result[STORAGE_KEY_COLLAPSED],
          tagsHidden: result[STORAGE_KEY_TAGS_HIDDEN],
          compact: result[STORAGE_KEY_COMPACT],
          tile: result[STORAGE_KEY_TILE],
          tileHeight: result[STORAGE_KEY_TILE_HEIGHT],
          summaryHidden: result[STORAGE_KEY_SUMMARY_HIDDEN],
        };
        currentTileHeight = settings.tileHeight;

        // 設定が読めたので保険のタイマーは止め、以降は finish() で表示を解除する
        clearTimeout(revealTimer);
        start();
      } catch (e) {
        revealItems();
        throw e;
      }
    }
  );
})();
