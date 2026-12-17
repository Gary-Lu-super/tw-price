// 把數字、日期變成畫面上的字。這裡的函式都不碰畫面，所以可以單獨測試（tests_js/format.test.js）。

const WEEKDAYS = '日一二三四五六';
const DAY_MS = 86400000;
const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** 放進 HTML 之前一定要先過這個函式，資料裡如果有 < > & 才不會把版面弄壞。 */
export const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ESCAPES[char]);

/** "2026-12-17" → { y: 2026, m: 12, d: 17 } */
export function parseDay(iso) {
  const [y, m, d] = String(iso).slice(0, 10).split('-').map(Number);
  return { y, m, d };
}

/** 日期換成「第幾天」的整數，方便算兩個日期差幾天。 */
export function dayNumber(iso) {
  const { y, m, d } = parseDay(iso);
  return Math.round(Date.UTC(y, m - 1, d) / DAY_MS);
}

export function isoFromDayNumber(number) {
  return new Date(number * DAY_MS).toISOString().slice(0, 10);
}

const two = (value) => String(value).padStart(2, '0');

/** "2026-12-17" → "12/17" */
export function md(iso) {
  const { m, d } = parseDay(iso);
  return `${two(m)}/${two(d)}`;
}

/** "2026-12-17" → "12/17（四）" */
export function mdWeekday(iso) {
  const { y, m, d } = parseDay(iso);
  return `${md(iso)}（${WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]}）`;
}

/** "2026-01-05" → "2026/1"（一年的圖，橫軸只寫年月） */
export function yearMonth(iso) {
  const { y, m } = parseDay(iso);
  return `${y}/${m}`;
}

export const span = (start, end) => `${md(start)}–${md(end)}`;

/** 只留「那幾天還沒過完」的預測。today 之前就結束的那一週已經是過去的事，不該再說成「之後」。 */
export const notOver = (rows, today) => rows.filter((row) => dayNumber(row.end) >= dayNumber(today));

const EXTRA_DIGITS = 60;      // 多看這麼多位，才分得出「剛好一半」和「差一點點一半」

/**
 * 四捨五入到小數 digits 位，結果和 Python 的 f"{value:.1f}" 完全一樣。
 * Telegram 摘要是 Python 算的，網頁是 JavaScript 算的；兩邊只在「剛好一半」時不同：
 * 32.25 留一位，JavaScript 內建的 toFixed 一律進位（32.3），Python 取偶數（32.2）。這裡照 Python 的。
 * @param {number} value @param {number} [digits] @returns {string}
 */
export function fixed(value, digits = 1) {
  const size = Math.abs(value);
  const exact = size.toFixed(digits + EXTRA_DIGITS);
  const tail = exact.slice(-EXTRA_DIGITS);
  const isHalf = tail[0] === '5' && !/[1-9]/.test(tail.slice(1));
  const floor = exact.slice(0, -EXTRA_DIGITS).replace(/\.$/, '');
  const roundDown = isHalf && Number(floor[floor.length - 1]) % 2 === 0;
  return (value < 0 ? '-' : '') + (roundDown ? floor : size.toFixed(digits));
}

/** 數字固定小數位數；沒有值顯示「—」。 */
export function num(value, digits = 1) {
  return value == null || !Number.isFinite(value) ? '—' : fixed(value, digits);
}

/**
 * 0.4795 → "48"。和 Python 的 f"{value:.0%}" 一樣：先乘 100 再捨入（Python 也是這個順序）。
 * @param {number} fraction @param {number} [digits] @returns {string}
 */
export function percentNumber(fraction, digits = 0) {
  return fixed(fraction * 100, digits);
}

/** 0.479 → "48%"；沒有值顯示「—」。 */
export function percent(fraction, digits = 0) {
  return fraction == null || !Number.isFinite(fraction) ? '—' : `${percentNumber(fraction, digits)}%`;
}

/** 漲跌幾 %：▲ 33.8%、▼ 5.1%、沒有變。 */
export function changeText(pct) {
  if (pct == null || !Number.isFinite(pct)) return '沒有前幾天可以比';
  if (Math.abs(pct) < 0.05) return '沒有變';
  return `${pct > 0 ? '▲' : '▼'} ${fixed(Math.abs(pct), 1)}%`;
}

export function changeClass(pct) {
  if (pct == null || !Number.isFinite(pct) || Math.abs(pct) < 0.05) return '';
  return pct > 0 ? 'up' : 'down';
}

/** "2026-12-17T18:31+08:00" → "12/17 18:31"（直接取字串，不受看的人所在時區影響） */
export function clock(generatedAt) {
  const text = String(generatedAt ?? '');
  return text.length >= 16 ? `${md(text)} ${text.slice(11, 16)}` : '';
}

/** 資料是幾小時前產生的。讀不懂時間就回傳 null。 */
export function hoursSince(generatedAt, nowMs) {
  const then = Date.parse(generatedAt);
  return Number.isFinite(then) ? (nowMs - then) / 3600000 : null;
}

/** 調了幾元：2 → "漲 2 元"、-3 → "跌 3 元" */
export function stepText(step) {
  if (step == null || !Number.isFinite(step) || step === 0) return '';
  return `${step > 0 ? '漲' : '跌'} ${Math.abs(step)} 元`;
}
