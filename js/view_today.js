// 畫面 1：今日行情。對應 Figma 的「1 今日行情」。

import { esc, mdWeekday } from './format.js';
import { header, itemRow, sourceLine, staleNotice } from './parts.js';

const ALL = 'all';

function chip(key, label, selected) {
  return `<button class="chip" type="button" data-category="${esc(key)}" aria-pressed="${selected}">${esc(label)}</button>`;
}

/**
 * @param {{today: any, category: string, nowMs: number}} state
 * @returns {{title: string, tab: string, html: string}}
 */
export function render(state) {
  const data = state.today;
  const known = data.categories.some((category) => category.key === state.category);
  const selected = known ? state.category : ALL;
  const items = selected === ALL ? data.items : data.items.filter((item) => item.category === selected);
  const hasFuel = items.some((item) => item.category === 'fuel');
  const onlyFuel = hasFuel && items.every((item) => item.category === 'fuel');

  const chips = [chip(ALL, '全部', selected === ALL),
    ...data.categories.map((category) => chip(category.key, category.label, selected === category.key))].join('');
  const farm = '這裡是批發價、拍賣價或公布的報價，不是你在店裡付的零售價。';
  const fuel = '油價是中油自營站的參考牌價，各加油站實際售價可能不同。';
  const what = onlyFuel ? fuel : farm + (hasFuel ? fuel : '');
  const missing = data.missing.length
    ? `<p class="small">還沒有資料的品項：${esc(data.missing.join('、'))}。</p>` : '';

  const html = staleNotice(data.generated_at, state.nowMs)
    + header('今日行情', `${mdWeekday(data.today)}・漲跌是和前 ${data.compare_days} 天的平均比`)
    + `<div class="chips" role="group" aria-label="分類">${chips}</div>`
    + (items.length ? `<ul class="rows">${items.map(itemRow).join('')}</ul>` : '<p>這一類目前沒有資料。</p>')
    + `<p class="small">${esc(what)}每一列的日期是那個價格的日期。點任何一列可以看走勢。</p>`
    + missing
    + sourceLine(data.categories.map((category) => category.key), data.generated_at);
  return { title: '今日行情', tab: 'today', html };
}

/** 接上分類鈕：按了就換分類、重畫。 */
export function bind(root, state, update) {
  root.querySelectorAll('[data-category]').forEach((button) => {
    button.addEventListener('click', () => update({ category: button.dataset.category }, { keepScroll: true }));
  });
}
