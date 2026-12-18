// 三個畫面共用的零件：頁首、品項列、來源說明。每個函式回傳一段 HTML 字串。
// 對應 Figma 左邊「元件」框裡的頁首、品項列。

import { changeClass, changeText, clock, esc, hoursSince, md, num } from './format.js';

const STALE_HOURS = 36;      // 資料超過這麼多小時沒更新，就在畫面最上面提醒

/** 頁首：大標題加一行灰色副標。 */
export function header(title, sub) {
  return `<header class="header"><h1 tabindex="-1">${esc(title)}</h1><p class="sub">${esc(sub)}</p></header>`;
}

/** 一個品項是「哪裡的、什麼價、哪一天」，例如 台北一市場・批發價・12/16。 */
export function rowNote(item) {
  return [item.place, item.price_label || '報價', md(item.date)].filter(Boolean).join('・');
}

/**
 * 品項列：左邊品名和說明，右邊價格、單位、漲跌。href 有值就整列可以點。
 * @param {{name: string, note: string, value: string, unit: string, tag?: string, tagClass?: string, href?: string}} row
 */
export function row({ name, note, value, unit, tag = '', tagClass = '', href = '' }) {
  const inner = '<span class="row-left">'
    + `<span class="row-name">${esc(name)}</span><span class="row-note">${esc(note)}</span></span>`
    + '<span class="row-right">'
    + `<span class="row-price"><span class="price">${esc(value)}</span><span class="unit">${esc(unit)}</span></span>`
    + (tag ? `<span class="change ${esc(tagClass)}">${esc(tag)}</span>` : '')
    + '</span>';
  return href ? `<li><a class="row" href="${esc(href)}">${inner}</a></li>` : `<li><div class="row">${inner}</div></li>`;
}

/** 今日行情裡的一列。 */
export function itemRow(item) {
  const stale = item.stale ? '・很久沒更新' : '';
  return row({
    name: item.label,
    note: rowNote(item) + stale,
    value: num(item.price),
    unit: item.unit,
    tag: changeText(item.change_pct),
    tagClass: `${changeClass(item.change_pct)}${item.big ? ' big' : ''}`,
    href: `#/item/${encodeURIComponent(item.key)}`,
  });
}

/** 一排數字裡的一格。 */
export function stat(label, value) {
  return `<div class="stat"><span class="stat-label">${esc(label)}</span><span class="stat-value">${esc(value)}</span></div>`;
}

export const LICENSE_URL = 'https://data.gov.tw/license';

/**
 * 每個分類的資料是哪個機關的哪一份開放資料。名稱照政府資料開放平臺（data.gov.tw）上登記的寫。
 * 授權條款要求標示：提供機關、年份、資料名稱、條款名稱與網址；沒有標示就不算取得授權，所以不要刪。
 */
export const SOURCES = Object.freeze({
  veg: Object.freeze({ agency: '農業部', dataset: '農產品交易行情' }),
  fruit: Object.freeze({ agency: '農業部', dataset: '農產品交易行情' }),
  fish: Object.freeze({ agency: '農業部', dataset: '漁產品交易行情' }),
  meat: Object.freeze({ agency: '農業部', dataset: '毛豬交易行情' }),
  egg: Object.freeze({ agency: '農業部', dataset: '家禽交易行情(白肉雞/雞蛋)' }),
  fuel: Object.freeze({ agency: '台灣中油股份有限公司', dataset: '中油主產品牌價' }),
});

/**
 * ['veg', 'fuel'], '2026' → 農業部 2026「農產品交易行情」；台灣中油股份有限公司 2026「中油主產品牌價」
 * @param {string[]} categories @param {string} year @returns {string}
 */
export function sourceText(categories, year) {
  const known = categories.map((key) => SOURCES[key]).filter(Boolean);
  const agencies = [...new Set(known.map((source) => source.agency))];
  return agencies.map((agency) => {
    const names = [...new Set(known.filter((source) => source.agency === agency).map((source) => `「${source.dataset}」`))];
    return `${agency} ${year}${names.join('')}`;
  }).join('；');
}

/** 每頁最下面：資料來源與授權、更新時間、這不是官方網站。 */
export function sourceLine(categories, generatedAt) {
  const year = String(generatedAt ?? '').slice(0, 4);
  return `<p class="small">資料來源：${esc(sourceText(categories, year))}。`
    + `依<a href="${LICENSE_URL}" rel="noopener">政府資料開放授權條款－第1版</a>（${LICENSE_URL}）利用。`
    + `更新時間 ${esc(clock(generatedAt))}</p>`
    + '<p class="small">這是個人的非官方網站。平均、漲跌幅與預測是本站用上面的資料自己算的，'
    + '不是原提供機關公布的數字，也不代表機關的立場。</p>';
}

/** 資料太久沒更新時的提醒；還新就回傳空字串。 */
export function staleNotice(generatedAt, nowMs) {
  const hours = hoursSince(generatedAt, nowMs);
  if (hours == null || hours < STALE_HOURS) return '';
  return `<p class="notice">這些資料是 ${esc(clock(generatedAt))} 更新的，已經超過 ${Math.floor(hours / 24)} 天，可能不是最新的價格。</p>`;
}

/**
 * 重畫前記下焦點在哪個按鈕上（分類鈕、天數鈕），重畫後才能把焦點放回同一個按鈕。
 * 不這樣做的話，用鍵盤或螢幕報讀軟體的人按完按鈕，焦點會掉回頁面最上面。
 * @param {{dataset?: Record<string, string | undefined>} | null} element
 * @returns {string | null}
 */
export function focusSelector(element) {
  const data = element?.dataset;
  if (!data) return null;
  const found = ['category', 'range'].find((name) => data[name] != null);
  return found && /^[\w-]+$/.test(data[found]) ? `[data-${found}="${data[found]}"]` : null;
}

/** 讀不到資料時整頁顯示的訊息。 */
export function errorPage(message) {
  return `${header('讀不到資料', '台灣民生物價')}`
    + `<p>${esc(message)}</p>`
    + '<p class="small">先確認網路有通，再按一次重試。如果一直不行，可能是資料檔還沒產生。</p>'
    + '<button class="button" type="button" data-retry>重試</button>';
}
