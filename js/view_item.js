// 畫面 2：單一品項的走勢。對應 Figma 的「2 品項走勢」。

import { SIZE, layout, nearestIndex, renderChart, sliceRange, spanDays, summarize } from './chart.js';
import { changeText, dayNumber, esc, md, notOver, num, percent, span, stepText } from './format.js';
import { header, rowNote, sourceLine, stat } from './parts.js';

const RANGES = [{ days: 30, label: '30 天' }, { days: 90, label: '90 天' }, { days: 365, label: '1 年' }];
const DEFAULT_RANGE = 30;
const RANGE_SLACK_DAYS = 5;          // 差這幾天以內不計較（週末、假日沒有交易）
const FORECAST_MAX_RANGE = 90;       // 一年的圖上，兩週的預測只剩一小點，就不畫了
const TENTHS = '一二三四五六七八九';

/** 0.8 → 「八成」；不是整十的（例如 0.85）寫成 85%。 */
export function levelText(level) {
  const hundred = Math.round(level * 100);
  return hundred % 10 === 0 && hundred > 0 && hundred < 100 ? `${TENTHS[hundred / 10 - 1]}成` : `${hundred}%`;
}

/**
 * 這個品項的資料夠畫哪幾種天數。資料只有一個月就不給「90 天」「1 年」；
 * 資料比選項短很多（例如只有半年卻要畫「1 年」）時，那個選項改叫「全部」，不讓標籤說謊。
 */
export function availableRanges(series) {
  const total = spanDays(series);
  return RANGES
    .filter((range, index) => index === 0 || total > RANGES[index - 1].days + RANGE_SLACK_DAYS)
    .map((range, index) => (index > 0 && total < range.days - RANGE_SLACK_DAYS ? { ...range, label: '全部' } : range));
}

/** 這一頁要用到的東西先算好，畫畫面和接滑鼠事件都用同一份。 */
export function prepare(state, key) {
  const item = state.today.items.find((candidate) => candidate.key === key);
  const full = state.series.items[key];
  if (!item || !full) return null;
  const ranges = availableRanges(full);
  const wanted = state.ranges[key] ?? DEFAULT_RANGE;
  const days = ranges.some((range) => range.days === wanted) ? wanted : ranges[ranges.length - 1].days;
  const series = sliceRange(full, days);
  const cabbage = state.forecast?.cabbage;
  const priceForecast = item.forecast === 'price' && cabbage?.item_key === key ? cabbage : null;
  const egg = state.forecast?.egg;
  const changeForecast = item.forecast === 'change' && egg?.item_key === key ? egg : null;
  const today = state.today.today;
  const lastDay = dayNumber(full.dates[full.dates.length - 1]);
  // 預測有可能比價格舊（某天預測沒跑成、價格照常更新）。這時候：
  // 已經過完的那一週不列；預測的日子和已經有的真實價格重疊時，圖上不畫預測，只留文字並說明。
  const forecastRows = priceForecast ? notOver(priceForecast.rows, today) : [];
  const forecastBehind = priceForecast != null && dayNumber(priceForecast.made_on) < lastDay;
  const ahead = forecastRows.length > 0 && forecastRows.every((row) => dayNumber(row.start) > lastDay);
  const overlay = ahead && days <= FORECAST_MAX_RANGE ? forecastRows : [];
  const changeRows = changeForecast ? notOver(changeForecast.rows, today) : [];
  const changeBehind = changeForecast?.made_on != null && dayNumber(changeForecast.made_on) < lastDay;
  return {
    item, ranges, days, series, priceForecast, changeForecast, overlay, forecastRows, forecastBehind, changeRows, changeBehind,
    model: layout(series, { style: item.style, forecast: overlay }),
  };
}

function readoutText(point, unit) {
  return `${md(point.date)}　${num(point.price)} ${unit}`;
}

function priceBox(forecast, rows, behind) {
  if (!rows.length) return '';
  const level = levelText(forecast.interval_level);
  const lines = rows.map((row) => (
    `<p class="box-line">${esc(span(row.start, row.end))}　約 ${num(row.value)} ${esc(forecast.unit)}　${esc(row.label ?? '')}</p>`
    + (row.low == null || row.high == null ? ''
      : `<p class="small">${level}的機會在 ${num(row.low)}–${num(row.high)} 之間</p>`)
  )).join('');
  const past = (forecast.backtest?.horizons ?? []).map((horizon, index) => {
    const used = horizon.rows.find((row) => row.used);
    return used ? `${num(used.test, 0)}%（第${index === 0 ? '一' : '二'}週）` : '';
  }).filter(Boolean);
  const accuracy = past.length ? `<p class="small strong">這個方法過去平均差 ${past.join('、')}。</p>` : '';
  const old = behind
    ? `<p class="small strong">這是用到 ${esc(md(forecast.made_on))} 為止的價格做的預測，之後的新價格還沒算進去。</p>` : '';
  return '<section class="box" aria-label="預測">'
    + '<p class="small">之後兩週的平均批發價（僅供參考）</p>'
    + lines
    + old
    + accuracy
    + '<a class="more" href="#/forecast">看準確度 ›</a>'
    + '</section>';
}

function changeBox(forecast, rows, behind) {
  if (!rows.length) return '';
  const lines = rows.map((row) => (
    `<p class="box-line">${esc(span(row.start, row.end))}（${esc(row.days)} 天內）　約 ${percent(row.probability)}</p>`
  )).join('');
  const last = forecast.last_change
    ? `上次調價是 ${md(forecast.last_change)}（${stepText(forecast.last_step)}），到現在 ${forecast.days_since} 天。` : '';
  return '<section class="box" aria-label="調價機率">'
    + '<p class="small">之後會調價的機率（僅供參考）</p>'
    + lines
    + `<p class="small">${esc(last)}只估會不會調，不估漲或跌。</p>`
    + (behind ? `<p class="small strong">這個機率是用到 ${esc(md(forecast.made_on))} 為止的報價算的，之後的新報價還沒算進去。</p>` : '')
    + '<a class="more" href="#/forecast">看準確度 ›</a>'
    + '</section>';
}

function dataTable(view) {
  const rows = view.series.dates.map((date, index) => (
    `<tr><td>${esc(date)}</td><td>${num(view.series.prices[index])}</td></tr>`
  )).reverse().join('');
  return '<details><summary>看每一天的數字</summary><div class="details-body"><div class="table-wrap"><table>'
    + `<thead><tr><th scope="col">日期</th><th scope="col">${esc(view.item.unit)}</th></tr></thead>`
    + `<tbody>${rows}</tbody></table></div></div></details>`;
}

/** @returns {{title: string, tab: string, html: string}} */
export function render(state, key) {
  const view = prepare(state, key);
  if (!view || !view.model) {
    return {
      title: '找不到品項',
      tab: 'today',
      html: `<a class="back" href="#/">‹ 今日行情</a>${header('找不到這個品項', '可能是網址打錯，或這個品項還沒有資料')}`,
    };
  }
  const { item, model } = view;
  const priceWord = item.price_label || '報價';
  const stats = summarize(view.series.prices);
  const last = model.points[model.points.length - 1];
  const chips = view.ranges.length > 1
    ? `<div class="chips" role="group" aria-label="要看幾天">${view.ranges.map((range) => (
      `<button class="chip" type="button" data-range="${range.days}" aria-pressed="${range.days === view.days}">${range.label}</button>`
    )).join('')}</div>`
    : `<p class="small">這個品項目前只有 ${spanDays(view.series)} 天的資料。</p>`;
  const label = `${item.label}最近 ${spanDays(view.series)} 天的${priceWord}，${view.series.dates.length} 個交易日，`
    + `最高 ${num(stats.high)}、最低 ${num(stats.low)} ${item.unit}`;
  const legend = view.overlay.length
    ? '<p class="small">虛線右邊是預測：粗線是那 7 天的平均，灰色是可能的範圍。</p>' : '';
  const daysLabel = view.ranges.find((range) => range.days === view.days)?.label ?? `${view.days} 天`;

  const html = '<a class="back" href="#/">‹ 今日行情</a>'
    + header(item.label, [item.place, item.note].filter(Boolean).join('・'))
    + `<div class="stats">${stat(`最新${priceWord}（${item.unit}）・${md(item.date)}`, num(item.price))}`
    + `${stat(`比前 ${state.today.compare_days} 天平均`, changeText(item.change_pct))}</div>`
    + chips
    + '<div class="chart-box">'
    + `<p class="readout" data-readout aria-live="polite">${esc(readoutText(last, item.unit))}</p>`
    + `<div class="chart" data-chart role="group" tabindex="0" aria-label="走勢圖，按左右鍵可以逐日看價格">${renderChart(model, label)}</div>`
    + legend
    + '</div>'
    + `<div class="stats">${stat(`${daysLabel}最高`, num(stats.high))}${stat(`${daysLabel}最低`, num(stats.low))}`
    + `${stat(`${daysLabel}平均`, num(stats.mean))}</div>`
    + (view.priceForecast ? priceBox(view.priceForecast, view.forecastRows, view.forecastBehind) : '')
    + (view.changeForecast ? changeBox(view.changeForecast, view.changeRows, view.changeBehind) : '')
    + dataTable(view)
    + sourceLine([item.category], state.today.generated_at);
  return { title: item.label, tab: 'today', html };
}

/** 接上「幾天」的按鈕，以及圖上用手指、滑鼠、鍵盤看每一天的價格。 */
export function bind(root, state, update, key) {
  const view = prepare(state, key);
  if (!view || !view.model) return;
  root.querySelectorAll('[data-range]').forEach((button) => {
    button.addEventListener('click', () => {
      update({ ranges: { ...state.ranges, [key]: Number(button.dataset.range) } }, { keepScroll: true });
    });
  });

  const chart = root.querySelector('[data-chart]');
  const readout = root.querySelector('[data-readout]');
  const cross = root.querySelector('[data-cross]');
  const dot = root.querySelector('[data-dot]');
  if (!chart || !readout || !cross || !dot) return;
  const { points } = view.model;
  let current = points.length - 1;

  const show = (index) => {
    current = Math.max(0, Math.min(points.length - 1, index));
    const point = points[current];
    cross.setAttribute('x1', point.x.toFixed(1));
    cross.setAttribute('x2', point.x.toFixed(1));
    dot.setAttribute('cx', point.x.toFixed(1));
    dot.setAttribute('cy', point.y.toFixed(1));
    cross.setAttribute('visibility', 'visible');
    dot.setAttribute('visibility', 'visible');
    readout.textContent = readoutText(point, view.item.unit);
  };
  const reset = () => {
    current = points.length - 1;
    cross.setAttribute('visibility', 'hidden');
    dot.setAttribute('visibility', 'hidden');
    readout.textContent = readoutText(points[current], view.item.unit);
  };
  const fromPointer = (event) => {
    const box = chart.getBoundingClientRect();
    if (box.width > 0) show(nearestIndex(points, ((event.clientX - box.left) / box.width) * SIZE.width));
  };
  chart.addEventListener('pointerdown', fromPointer);
  chart.addEventListener('pointermove', fromPointer);
  chart.addEventListener('pointerleave', (event) => { if (event.pointerType === 'mouse') reset(); });
  chart.addEventListener('blur', reset);
  chart.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    show(current + (event.key === 'ArrowLeft' ? -1 : 1));
  });
}
