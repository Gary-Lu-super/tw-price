// 走勢圖：把「日期、價格」算成 SVG 的座標，再組成 SVG 字串。
// 不用任何外部圖表套件。這個檔案的函式都不碰畫面，可以單獨測試（tests_js/chart.test.js）。

import { dayNumber, esc, isoFromDayNumber, md, yearMonth } from './format.js';

/** 圖的大小（SVG 內部座標）。寬度會跟著螢幕縮放，比例不變。 */
export const SIZE = Object.freeze({ width: 358, height: 200, left: 40, right: 10, top: 10, bottom: 24 });

const NICE_STEPS = [1, 2, 2.5, 5, 10];
const LONG_SPAN_DAYS = 200;      // 橫軸超過這麼多天，日期只寫年月

/**
 * 縱軸刻度：挑整齊的數字（10、20、30…），大約 target 條。
 * @param {number} min @param {number} max @param {number} [target]
 * @returns {number[]}
 */
export function niceTicks(min, max, target = 4) {
  if (!(max > min)) return [min];
  const rough = (max - min) / target;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = power * (NICE_STEPS.find((candidate) => candidate * power >= rough) ?? 10);
  const ticks = [];
  for (let value = Math.ceil(min / step) * step; value <= max + step * 1e-9; value += step) {
    ticks.push(Number(value.toFixed(10)));
  }
  return ticks;
}

/**
 * 只留最後 days 天的資料。
 * @param {{dates: string[], prices: number[]}} series @param {number} days
 * @returns {{dates: string[], prices: number[]}}
 */
export function sliceRange(series, days) {
  if (!series.dates.length) return { dates: [], prices: [] };
  const firstDay = dayNumber(series.dates[series.dates.length - 1]) - days + 1;
  const start = series.dates.findIndex((iso) => dayNumber(iso) >= firstDay);
  return { dates: series.dates.slice(start), prices: series.prices.slice(start) };
}

/** 資料從頭到尾跨了幾天。 */
export function spanDays(series) {
  if (series.dates.length < 2) return series.dates.length;
  return dayNumber(series.dates[series.dates.length - 1]) - dayNumber(series.dates[0]) + 1;
}

/** 最高、最低、平均。沒有資料回傳 null。 */
export function summarize(prices) {
  if (!prices.length) return null;
  return {
    high: Math.max(...prices),
    low: Math.min(...prices),
    mean: prices.reduce((sum, price) => sum + price, 0) / prices.length,
  };
}

function tickLabel(value, step) {
  return step < 1 ? value.toFixed(1) : String(Math.round(value));
}

/**
 * 算出畫圖需要的所有座標。
 * @param {{dates: string[], prices: number[]}} series 要畫的那一段資料
 * @param {{style?: 'line'|'step', forecast?: Array<{start: string, end: string, value: number, low: number|null, high: number|null}>, size?: typeof SIZE}} [options]
 */
export function layout(series, options = {}) {
  const { style = 'line', forecast = [], size = SIZE } = options;
  if (!series.dates.length) return null;
  const days = series.dates.map(dayNumber);
  const firstDay = days[0];
  const lastDataDay = days[days.length - 1];
  const lastDay = forecast.length ? Math.max(lastDataDay, ...forecast.map((row) => dayNumber(row.end))) : lastDataDay;

  const values = [...series.prices, ...forecast.flatMap((row) => [row.value, row.low, row.high])]
    .filter((value) => value != null && Number.isFinite(value));
  const rawMin = Math.min(...values);
  const rawMax = Math.max(...values);
  const pad = rawMax > rawMin ? (rawMax - rawMin) * 0.08 : Math.max(Math.abs(rawMax) * 0.05, 1);
  const yMin = rawMin - pad;
  const yMax = rawMax + pad;

  const plotLeft = size.left;
  const plotRight = size.width - size.right;
  const plotTop = size.top;
  const plotBottom = size.height - size.bottom;
  const daySpan = Math.max(lastDay - firstDay, 1);
  const x = (day) => plotLeft + ((day - firstDay) / daySpan) * (plotRight - plotLeft);
  const y = (value) => plotBottom - ((value - yMin) / (yMax - yMin)) * (plotBottom - plotTop);

  const points = series.dates.map((date, index) => ({
    date, price: series.prices[index], x: x(days[index]), y: y(series.prices[index]),
  }));
  const tickValues = niceTicks(yMin, yMax);
  const step = tickValues.length > 1 ? tickValues[1] - tickValues[0] : 1;
  const longSpan = daySpan > LONG_SPAN_DAYS;
  const dateLabel = (day) => (longSpan ? yearMonth(isoFromDayNumber(day)) : md(isoFromDayNumber(day)));
  const middleDay = Math.round((firstDay + lastDay) / 2);

  return {
    size,
    style,
    points,
    path: linePath(points, style),
    ticks: tickValues.map((value) => ({ y: y(value), label: tickLabel(value, step) })),
    xLabels: [
      { x: plotLeft, anchor: 'start', label: dateLabel(firstDay) },
      { x: x(middleDay), anchor: 'middle', label: dateLabel(middleDay) },
      { x: plotRight, anchor: 'end', label: dateLabel(lastDay) },
    ],
    splitX: forecast.length ? x(lastDataDay) : null,
    bands: forecast.map((row) => {
      const x1 = x(dayNumber(row.start) - 0.5);
      const x2 = Math.min(x(dayNumber(row.end) + 0.5), plotRight);
      const hasBand = row.low != null && row.high != null;
      return {
        x1, x2, lineY: y(row.value),
        top: hasBand ? y(row.high) : null, bottom: hasBand ? y(row.low) : null,
      };
    }),
    plot: { left: plotLeft, right: plotRight, top: plotTop, bottom: plotBottom },
  };
}

const fixed = (value) => value.toFixed(1);

/** 折線（每天都不同的價格）或階梯線（一段時間才調一次的報價）。 */
export function linePath(points, style) {
  if (!points.length) return '';
  const [first, ...rest] = points;
  const start = `M${fixed(first.x)},${fixed(first.y)}`;
  if (style === 'step') {
    return start + rest.map((point) => `H${fixed(point.x)}V${fixed(point.y)}`).join('');
  }
  return start + rest.map((point) => `L${fixed(point.x)},${fixed(point.y)}`).join('');
}

/** 離 x 最近的那個點是第幾個。 */
export function nearestIndex(points, x) {
  let best = 0;
  for (let index = 1; index < points.length; index += 1) {
    if (Math.abs(points[index].x - x) < Math.abs(points[best].x - x)) best = index;
  }
  return best;
}

/**
 * 把 layout() 算好的座標組成 SVG。
 * @param {NonNullable<ReturnType<typeof layout>>} model @param {string} label 給螢幕報讀軟體的一句話
 * @returns {string}
 */
export function renderChart(model, label) {
  const { size, plot } = model;
  const last = model.points[model.points.length - 1];
  const grid = model.ticks.map((tick) => (
    `<line class="grid" x1="${plot.left}" x2="${plot.right}" y1="${fixed(tick.y)}" y2="${fixed(tick.y)}"/>`
    + `<text class="tick" x="${plot.left - 6}" y="${fixed(tick.y + 4)}" text-anchor="end">${esc(tick.label)}</text>`
  )).join('');
  const xLabels = model.xLabels.map((item) => (
    `<text class="tick" x="${fixed(item.x)}" y="${size.height - 6}" text-anchor="${item.anchor}">${esc(item.label)}</text>`
  )).join('');
  const bands = model.bands.map((band) => (
    (band.top == null ? '' : `<rect class="band" x="${fixed(band.x1)}" y="${fixed(band.top)}" width="${fixed(band.x2 - band.x1)}" height="${fixed(band.bottom - band.top)}"/>`)
    + `<line class="fc" x1="${fixed(band.x1)}" x2="${fixed(band.x2)}" y1="${fixed(band.lineY)}" y2="${fixed(band.lineY)}"/>`
  )).join('');
  const split = model.splitX == null ? '' : (
    `<line class="split" x1="${fixed(model.splitX)}" x2="${fixed(model.splitX)}" y1="${plot.top}" y2="${plot.bottom}"/>`
  );
  return `<svg viewBox="0 0 ${size.width} ${size.height}" role="img" aria-label="${esc(label)}">`
    + `${grid}${xLabels}${bands}${split}`
    + `<path class="line" d="${model.path}"/>`
    + `<circle class="last" cx="${fixed(last.x)}" cy="${fixed(last.y)}" r="4"/>`
    + `<line class="cross" data-cross x1="0" x2="0" y1="${plot.top}" y2="${plot.bottom}" visibility="hidden"/>`
    + `<circle class="dot" data-dot cx="0" cy="0" r="5" visibility="hidden"/>`
    + '</svg>';
}
