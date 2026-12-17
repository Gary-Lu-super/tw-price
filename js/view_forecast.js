// 畫面 3：預測與準確度。對應 Figma 的「3 預測與準確度」。
// 數字全部來自 data/forecast.json；這裡只負責排成畫面，不做任何計算以外的判斷。

import { esc, md, notOver, num, percent, percentNumber, span, stepText } from './format.js';
import { header, row, sourceLine, staleNotice } from './parts.js';
import { levelText } from './view_item.js';

const WEEK_NAMES = ['第一週', '第二週'];

function usedRow(horizon) {
  return horizon.rows.find((candidate) => candidate.used);
}

function pText(value) {
  if (value == null) return '算不出來';
  return value < 0.001 ? '小於 0.001' : value.toFixed(3);
}

// ---------- 最新的預測 ----------

function cabbageSection(cabbage, today) {
  if (!cabbage || !cabbage.rows.length) return '';
  const current = notOver(cabbage.rows, today);
  if (!current.length) {
    return `<h2>${esc(cabbage.label)}之後兩週</h2>`
      + `<p>最近一次預測是 ${esc(md(cabbage.made_on))} 做的，那兩週已經過了，新的還沒做出來。</p>`;
  }
  const level = levelText(cabbage.interval_level);
  const rows = current.map((item) => row({
    name: `${span(item.start, item.end)} 平均`,
    note: item.low == null || item.high == null ? '沒有區間（還沒跑過回測）'
      : `${level}的機會在 ${num(item.low)}–${num(item.high)} 之間`,
    value: num(item.value),
    unit: cabbage.unit,
    tag: item.label ?? '',
  })).join('');
  const reference = cabbage.reference == null ? '' : (
    `<p class="small">持平、偏漲、偏跌是和最近 7 天的平均 ${num(cabbage.reference)} 比，差 ${cabbage.flat_pct}% 以內算持平。</p>`
  );
  return `<h2>${esc(cabbage.label)}之後兩週</h2>`
    + `<p class="small">${esc(cabbage.place)}的批發價，不是零售價・用到 ${md(cabbage.made_on)} 為止的資料</p>`
    + `<ul class="rows">${rows}</ul>${reference}`;
}

function eggSection(egg, today) {
  const current = egg ? notOver(egg.rows, today) : [];
  if (!current.length) return '';
  const rows = current.map((item) => row({
    name: `${span(item.start, item.end)}（${item.days} 天內）`,
    note: '會調價的機率，不分漲跌',
    value: item.probability == null ? '—' : percentNumber(item.probability),
    unit: '%',
  })).join('');
  const now = egg.price == null ? '' : `大運輸價，目前 ${num(egg.price)} ${egg.unit}`;
  const last = egg.last_change ? `・上次調價 ${md(egg.last_change)}（${stepText(egg.last_step)}）` : '';
  const upTo = egg.made_on ? `・機率用到 ${md(egg.made_on)} 為止的報價` : '';
  return '<h2>雞蛋調價機率</h2>'
    + `<p class="small">${esc(now + last + upTo)}</p>`
    + `<ul class="rows">${rows}</ul>`;
}

// ---------- 過去準不準 ----------

// 每一週各自決定用哪個方法（可能一週採用模型、另一週沒有），所以一週寫一句，不共用結論。
function cabbageSummary(backtest) {
  const year = String(backtest.test[0]).slice(0, 4);
  const count = backtest.horizons[0]?.n;
  const parts = backtest.horizons.map((horizon, index) => {
    const name = WEEK_NAMES[index] ?? `第 ${horizon.first_day}–${horizon.last_day} 天`;
    const error = `${num(usedRow(horizon)?.test)}%`;
    return horizon.adopted
      ? `${esc(name)}用「${esc(horizon.used_label)}」，平均差 ${error}；只會「${esc(horizon.baseline_label)}」的話是 ${num(horizon.baseline_test)}%。`
      : `${esc(name)}模型沒有贏過 baseline，用的就是「${esc(horizon.used_label)}」，平均差 ${error}。`;
  });
  return `<p>高麗菜：${esc(year)} 年起模擬預測 ${esc(count)} 次。${parts.join('')}</p>`;
}

function eggSummary(backtest) {
  const parts = backtest.horizons.map((horizon) => (
    `${esc(horizon.days)} 天內用「${esc(horizon.used_label)}」，分數 ${num(usedRow(horizon)?.test, 3)}`
  ));
  const noModel = backtest.horizons.every((horizon) => !horizon.adopted);
  const why = noModel ? '試過的模型都沒有在兩段期間贏過 baseline，所以沒採用。它說得出大概多常調，說不出哪一週會調。' : '';
  return `<p>雞蛋：${parts.join('；')}。永遠說五成會得 0.25，越小越好。${why}</p>`;
}

function cabbageTable(horizon, level) {
  const rows = horizon.rows.map((item) => (
    `<tr class="${item.used ? 'used' : ''}"><td>${esc(item.label)}${item.used ? '　← 採用' : ''}`
    + `<br><span class="muted">${item.kind === 'baseline' ? 'baseline' : '模型'}</span></td>`
    + `<td>${num(item.select)}%</td><td>${num(item.test)}%</td><td>${percent(item.hit)}</td></tr>`
  )).join('');
  const verdict = horizon.adopted
    ? `採用模型「${esc(horizon.candidate_label)}」：兩段期間都比最好的 baseline「${esc(horizon.baseline_label)}」準。`
    : `不採用模型：最好的模型「${esc(horizon.candidate_label)}」沒有在兩段期間都贏過「${esc(horizon.baseline_label)}」。`;
  const coverage = horizon.coverage == null ? ''
    : `說「${levelText(level)}的機會落在這個範圍」，檢驗期 ${horizon.coverage_n} 次裡實際落在範圍內的有 ${percent(horizon.coverage)}。`;
  return '<div class="table-wrap"><table>'
    + `<caption>高麗菜：第 ${horizon.first_day}–${horizon.last_day} 天的平均</caption>`
    + '<thead><tr><th scope="col">方法</th><th scope="col">選擇期誤差</th><th scope="col">檢驗期誤差</th><th scope="col">方向猜對</th></tr></thead>'
    + `<tbody>${rows}</tbody></table></div>`
    + `<p class="small">${verdict}檢驗期兩者差距的 DM 檢定 p 值：${pText(horizon.p_value)}。${coverage}</p>`;
}

function eggTable(horizon) {
  const rows = horizon.rows.map((item) => (
    `<tr class="${item.used ? 'used' : ''}"><td>${esc(item.label)}${item.used ? '　← 採用' : ''}`
    + `<br><span class="muted">${item.kind === 'baseline' ? 'baseline' : '模型'}</span></td>`
    + `<td>${num(item.select, 3)}</td><td>${num(item.test, 3)}</td></tr>`
  )).join('');
  const calibration = horizon.calibration.map((item) => (
    `<tr><td>${percent(item.from)}–${percent(item.to)}</td><td>${percent(item.said)}</td>`
    + `<td>${percent(item.happened)}</td><td>${item.n}</td></tr>`
  )).join('');
  return '<div class="table-wrap"><table>'
    + `<caption>雞蛋：未來 ${horizon.days} 天內會不會調價</caption>`
    + '<thead><tr><th scope="col">方法</th><th scope="col">選擇期分數</th><th scope="col">檢驗期分數</th></tr></thead>'
    + `<tbody>${rows}</tbody></table></div>`
    + `<p class="small">檢驗期實際有調價的比例是 ${percent(horizon.observed)}。p 值：${pText(horizon.p_value)}。</p>`
    + (calibration ? '<div class="table-wrap"><table>'
      + `<caption>採用的方法說幾成、實際幾成（${horizon.days} 天）</caption>`
      + '<thead><tr><th scope="col">它說的機率</th><th scope="col">平均說</th><th scope="col">實際發生</th><th scope="col">幾天</th></tr></thead>'
      + `<tbody>${calibration}</tbody></table></div>` : '');
}

function accuracySection(cabbage, egg) {
  const cabbageTest = cabbage?.backtest;
  const eggTest = egg?.backtest;
  if (!cabbageTest && !eggTest) {
    return '<h2>過去準不準</h2><p>還沒有跑過回測，所以沒有準確度可以看。</p>';
  }
  const periods = cabbageTest ? (
    `<p class="small">回測：假裝回到過去每一個星期天，只用當時已有的資料預測，再和後來的實際價格比。`
    + `選擇期（${esc(cabbageTest.select[0])} 到 ${esc(cabbageTest.select[1])}）用來挑方法，`
    + `檢驗期（${esc(cabbageTest.test[0])} 到 ${esc(cabbageTest.test[1])}）挑好之後才看。`
    + '誤差是「差了實際價格的百分之幾」取平均，越小越好。</p>') : '';
  const eggPeriods = eggTest ? (
    `<p class="small">雞蛋的選擇期是 ${esc(eggTest.select[0])} 到 ${esc(eggTest.select[1])}，`
    + `檢驗期是 ${esc(eggTest.test[0])} 到 ${esc(eggTest.test[1])}，每天當一次預測日。`
    + '分數是 Brier 分數：機率和實際結果（有調是 1、沒調是 0）差距的平方。</p>') : '';
  return '<h2>過去準不準</h2>'
    + (cabbageTest ? cabbageSummary(cabbageTest) : '')
    + (eggTest ? eggSummary(eggTest) : '')
    + '<details><summary>看每個方法的比較表</summary><div class="details-body">'
    + periods
    + (cabbageTest ? cabbageTest.horizons.map((horizon) => cabbageTable(horizon, cabbageTest.interval_level)).join('') : '')
    + eggPeriods
    + (eggTest ? eggTest.horizons.map(eggTable).join('') : '')
    + '</div></details>';
}

// ---------- 實際發出去的預測 ----------

function trackSection(track, unit) {
  if (!track.count) {
    const saved = track.saved ? `已經存了 ${track.saved} 筆，` : '';
    return '<h2>實際發出去的預測</h2>'
      + `<p>還沒有可以對答案的。每天的預測存了就不改，${saved}等那 7 天過完才知道準不準。</p>`
      + '<p class="small">上面的準確度是事後模擬；這一段才是真的事前說出口的預測。</p>';
  }
  const rows = track.rows.map((item) => (
    `<tr><td>${esc(md(item.made_on))}</td><td>${esc(span(item.start, item.end))}</td><td>${num(item.value)}</td>`
    + `<td>${num(item.actual)}</td><td>${num(item.error_pct)}%</td>`
    + `<td>${item.inside == null ? '—' : (item.inside ? '有' : '沒有')}</td></tr>`
  )).reverse().join('');
  const inside = track.with_interval ? `有區間的 ${track.with_interval} 筆裡，實際落在區間內 ${track.inside} 筆。` : '';
  return '<h2>實際發出去的預測</h2>'
    + `<p>高麗菜到目前對過答案的有 ${track.count} 筆，平均差 ${num(track.mean_error_pct)}%。${inside}</p>`
    + '<div class="table-wrap"><table>'
    + `<thead><tr><th scope="col">預測日</th><th scope="col">預測哪幾天</th><th scope="col">預測</th><th scope="col">實際</th>`
    + `<th scope="col">誤差</th><th scope="col">落在區間</th></tr></thead><tbody>${rows}</tbody></table></div>`
    + `<p class="small">單位 ${esc(unit)}。最多列最近 ${track.rows.length} 筆。</p>`;
}

/** @returns {{title: string, tab: string, html: string}} */
export function render(state) {
  const data = state.forecast;
  const latest = cabbageSection(data.cabbage, data.today) + eggSection(data.egg, data.today);
  const notes = data.notes.map((note) => `<p class="small">※ ${esc(note)}</p>`).join('');
  const html = staleNotice(data.generated_at, state.nowMs)
    + header('預測', data.disclaimer)
    + (latest || '<p>目前沒有預測。</p>')
    + notes
    + accuracySection(data.cabbage, data.egg)
    + trackSection(data.track, data.cabbage?.unit ?? '元/公斤')
    + `<h2>這些數字不能說明什麼</h2><ul class="plain">${data.limits.map((line) => `<li>${esc(line)}</li>`).join('')}</ul>`
    + sourceLine(['veg', 'egg'], data.generated_at);
  return { title: '預測', tab: 'forecast', html };
}
