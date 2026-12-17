// 網頁的主程式：讀資料 → 看網址後面的 #/… 決定畫哪一頁 → 畫進 <main id="app">。
//
//   #/              今日行情      view_today.js
//   #/item/品項key  單一品項走勢  view_item.js
//   #/forecast      預測與準確度  view_forecast.js
//
// 資料只有三個檔案（data/today.json、series.json、forecast.json），由 Python 的 run_stage6.py 每天產生。

import { errorPage, focusSelector } from './parts.js';
import * as forecastView from './view_forecast.js';
import * as itemView from './view_item.js';
import * as todayView from './view_today.js';

const SUPPORTED_SCHEMA = 1;
const FILES = ['today', 'series', 'forecast'];
const app = document.getElementById('app');

/** 目前畫面用到的所有狀態。要改就用 update() 換一份新的，不直接改裡面的值。 */
let state = Object.freeze({
  today: null, series: null, forecast: null,
  error: null,
  category: 'all',       // 今日行情選了哪個分類
  ranges: {},            // 每個品項的走勢圖選了幾天
  nowMs: Date.now(),      // 現在時間，用來判斷資料是不是太舊
  triedMs: 0,             // 上次去讀資料是什麼時候（不管成功失敗）
});

/** 資料的格式比這個網頁的程式新：一定要讓使用者知道要重開，不能悄悄沿用舊資料。 */
class ReloadNeeded extends Error {}

async function loadFile(name) {
  const response = await fetch(`data/${name}.json`, { cache: 'no-cache' });
  if (!response.ok) throw new Error(`data/${name}.json 讀取失敗（${response.status}）`);
  const data = await response.json();
  if (typeof data.schema !== 'number' || data.schema > SUPPORTED_SCHEMA) {
    throw new ReloadNeeded('資料的格式比這個網頁新。把網頁關掉重開一次，讓它更新。');
  }
  return data;
}

async function loadAll() {
  try {
    const loaded = await Promise.all(FILES.map(loadFile));
    // FILES 裡的每個名字都變成 state 的一個欄位：state.today、state.series、state.forecast。
    const data = Object.fromEntries(FILES.map((name, index) => [name, loaded[index]]));
    if (!Array.isArray(data.today.items) || !data.series.items || !data.forecast.track) throw new Error('資料檔的內容不完整。');
    state = Object.freeze({ ...state, ...data, error: null, nowMs: Date.now(), triedMs: Date.now() });
  } catch (error) {
    const message = error instanceof Error ? error.message : '發生沒有預期到的錯誤。';
    // 畫面上已經有資料時（例如放在背景很久後回來、剛好沒網路），保留原本的資料，不要整頁換成錯誤訊息。
    // 資料太舊的話，頁面最上面的提醒會說。
    const keep = !(error instanceof ReloadNeeded) && FILES.every((name) => state[name] != null);
    state = Object.freeze({ ...state, error: keep ? null : message, nowMs: Date.now(), triedMs: Date.now() });
  }
}

/** 網址後面的 #/… 對應到哪個畫面。 */
export function parseRoute(hash) {
  const path = hash.replace(/^#/, '') || '/';
  if (path === '/forecast') return { view: forecastView, arg: undefined };
  if (path.startsWith('/item/')) {
    let key = path.slice('/item/'.length);
    try { key = decodeURIComponent(key); } catch { /* 網址裡有壞掉的 % 編碼，照原樣當成找不到的品項 */ }
    return { view: itemView, arg: key };
  }
  return { view: todayView, arg: undefined };
}

function update(changes, options = {}) {
  state = Object.freeze({ ...state, ...changes });
  draw(options);
}

function draw({ keepScroll = false, focus = false } = {}) {
  if (state.error) {
    app.innerHTML = errorPage(state.error);
    document.title = '讀不到資料｜台灣民生物價';
    app.querySelector('[data-retry]')?.addEventListener('click', async () => {
      app.innerHTML = '<p class="muted">讀取中…</p>';
      await loadAll();
      draw();
    });
    return;
  }
  // 資料還在讀的時候就換了網址（例如點得很快）：先不畫，等資料讀完那一次再畫。
  if (!FILES.every((name) => state[name] != null)) return;
  const { view, arg } = parseRoute(window.location.hash);
  const page = view.render(state, arg);
  const refocus = keepScroll ? focusSelector(document.activeElement) : null;
  app.innerHTML = page.html;
  document.title = `${page.title}｜台灣民生物價`;
  document.querySelectorAll('.tab').forEach((tab) => {
    if (tab.dataset.tab === page.tab) tab.setAttribute('aria-current', 'page');
    else tab.removeAttribute('aria-current');
  });
  view.bind?.(app, state, update, arg);
  if (!keepScroll) window.scrollTo(0, 0);
  if (focus) app.querySelector('h1')?.focus({ preventScroll: true });   // 換頁後讓螢幕報讀軟體從標題念起
  // 按了分類鈕、天數鈕之後整頁重畫，原本那顆按鈕已經不在了；把焦點放回新畫出來的同一顆。
  if (refocus) app.querySelector(refocus)?.focus({ preventScroll: true });
}

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  // service worker 讓網頁離線也打得開；註冊失敗不影響平常使用，所以失敗就算了。
  navigator.serviceWorker.register('sw.js').catch(() => undefined);
}

window.addEventListener('hashchange', () => draw({ focus: true }));
// 手機把分頁放到背景很久之後再回來：超過一小時就重新讀一次資料。
document.addEventListener('visibilitychange', async () => {
  if (document.visibilityState !== 'visible' || Date.now() - state.triedMs < 3600000) return;
  await loadAll();
  draw({ keepScroll: true });
});

app.removeAttribute('data-boot');     // 告訴 index.html 裡的保險機制：主程式有跑起來
await loadAll();
draw();
registerServiceWorker();
