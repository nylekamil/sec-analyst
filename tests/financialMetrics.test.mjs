import test from 'node:test';
import assert from 'node:assert/strict';
import {
  compareMultipleToBenchmark,
  computeFinancialMetrics,
  computeValuationStatus,
} from '../src/lib/financialMetrics.ts';
import { buildMemoPrompt } from '../src/lib/memoPrompt.ts';
import { getTickerSuggestion } from '../src/lib/tickerSuggestion.ts';
import { formatNewsDate } from '../src/lib/newsDate.ts';

const sampleOverview = {
  ticker: 'MCD',
  name: "McDonald's Corporation",
  sector: 'Consumer Cyclical',
  industry: 'Restaurants',
  marketCap: 204776407040,
  headquarters: 'Chicago, IL, United States',
  ceo: 'N/A',
  description: "McDonald's operates and franchises restaurants worldwide.",
};

const sampleFinancials = {
  currentPrice: 290.14,
  revenue: 27782000640,
  revenueGrowth: 1.1,
  netIncome: 8995000320,
  eps: 12.64,
  freeCashFlow: 5669749760,
  operatingMargin: 46.08,
  grossMargin: 57.62,
  debt: 54542999552,
  cash: 1192999936,
  currentPE: 22.95,
  forwardPE: 21.3,
  evEbitda: 18.4,
  priceToSales: 7.37,
  high52Week: 326.32,
  low52Week: 243.53,
};

test('net margin equals net income / revenue and is distinct from operating margin', () => {
  const metrics = computeFinancialMetrics(sampleOverview, sampleFinancials);
  const expectedNetMargin = Math.round((sampleFinancials.netIncome / sampleFinancials.revenue) * 10000) / 100;

  assert.equal(metrics.netMarginPercent, expectedNetMargin);
  assert.equal(metrics.netMarginPercent, 32.38);
  assert.equal(metrics.operatingMarginPercent, 46.08);
  assert.notEqual(metrics.netMarginPercent, metrics.operatingMarginPercent);
});

test('net margin is null when revenue is zero or missing', () => {
  const zeroRev = computeFinancialMetrics(sampleOverview, { ...sampleFinancials, revenue: 0 });
  const nullRev = computeFinancialMetrics(sampleOverview, { ...sampleFinancials, revenue: null });
  assert.equal(zeroRev.netMarginPercent, null);
  assert.equal(nullRev.netMarginPercent, null);
});

test('FCF conversion, FCF yield, EV, and net cash are computed in code', () => {
  const metrics = computeFinancialMetrics(sampleOverview, sampleFinancials);
  assert.equal(metrics.fcfConversionPercent, 63.03);
  assert.equal(metrics.fcfYieldPercent, 2.77);
  assert.equal(metrics.impliedFcfMultiple, 36.1);
  assert.equal(
    metrics.enterpriseValueUsd,
    sampleOverview.marketCap + sampleFinancials.debt - sampleFinancials.cash
  );
  assert.equal(metrics.netCashUsd, sampleFinancials.cash - sampleFinancials.debt);
});

test('21.3x forward P/E versus 19.8x benchmark is labeled a premium', () => {
  const cmp = compareMultipleToBenchmark(21.3, 19.8);
  assert.equal(cmp.multiple, 21.3);
  assert.equal(cmp.benchmark, 19.8);
  assert.equal(cmp.diffPercent, 7.6);
  assert.equal(cmp.label, 'premium');

  const metrics = computeFinancialMetrics(sampleOverview, sampleFinancials, {
    historicalAveragePE: 19.8,
  });
  assert.equal(metrics.peComparisons.forwardPE_vs_historicalAveragePE.label, 'premium');
  assert.equal(metrics.peComparisons.forwardPE_vs_historicalAveragePE.diffPercent, 7.6);
});

test('multiple below benchmark is labeled a discount; equal is in line', () => {
  const discount = compareMultipleToBenchmark(18.0, 19.8);
  assert.equal(discount.label, 'discount');
  assert.equal(discount.diffPercent, -9.1);

  const inLine = compareMultipleToBenchmark(19.8, 19.8);
  assert.equal(inLine.label, 'in line');
  assert.equal(inLine.diffPercent, 0);
});

test('memo prompt passes fixed computed JSON and contains no raw financial inputs', () => {
  const metrics = computeFinancialMetrics(sampleOverview, sampleFinancials, {
    historicalAveragePE: 19.8,
    industryAveragePE: 22.5,
  });
  const prompt = buildMemoPrompt(sampleOverview, metrics, ['Sample headline']);

  // Contains precomputed metrics JSON and explicit anti-confusion rules
  assert.match(prompt, /"netMarginPercent": 32\.38/);
  assert.match(prompt, /"operatingMarginPercent": 46\.08/);
  assert.match(prompt, /"label": "premium"/);
  assert.match(prompt, /NEVER call operatingMarginPercent "net margin"/);
  assert.match(prompt, /NEVER calculate, divide, subtract, convert units/);

  // Contains NO raw figures the model could miscalculate
  const forbiddenRawValues = [
    String(sampleOverview.marketCap),
    String(sampleFinancials.currentPrice),
    String(sampleFinancials.revenue),
    String(sampleFinancials.netIncome),
    String(sampleFinancials.freeCashFlow),
    String(sampleFinancials.debt),
    String(sampleFinancials.cash),
    String(sampleFinancials.eps),
    String(sampleFinancials.high52Week),
    String(sampleFinancials.low52Week),
    (sampleFinancials.revenue / 1e9).toFixed(2),
    (sampleFinancials.netIncome / 1e9).toFixed(2),
    (sampleFinancials.freeCashFlow / 1e9).toFixed(2),
    (sampleOverview.marketCap / 1e9).toFixed(2),
  ];

  for (const raw of forbiddenRawValues) {
    assert.equal(prompt.includes(raw), false, `Prompt must not contain raw input value: ${raw}`);
  }
});

test('ticker suggestion only returns close matches and never self-suggests', () => {
  assert.equal(getTickerSuggestion('ZZZZQ'), null);
  assert.equal(getTickerSuggestion('XYZW'), null);
  assert.equal(getTickerSuggestion('FOOBAR'), null);
  assert.equal(getTickerSuggestion('MCD'), null);
  assert.equal(getTickerSuggestion('AAPL'), null);
  assert.equal(getTickerSuggestion('APPL'), 'AAPL');
  assert.equal(getTickerSuggestion('NVAD'), 'NVDA');
  assert.equal(getTickerSuggestion('MCDF'), 'MCD');
  assert.equal(getTickerSuggestion('GOOGR'), 'GOOGL');
});

test('memo prompt includes forward-vs-trailing rule and removes valuationStatus from model output', () => {
  const metrics = computeFinancialMetrics(sampleOverview, sampleFinancials);
  const prompt = buildMemoPrompt(sampleOverview, metrics, ['Sample headline']);

  assert.match(prompt, /forward P\/E below trailing P\/E means earnings are expected to grow/i);
  assert.match(prompt, /MUST NOT be described as undervaluation or as "cheap"/i);
  assert.equal(prompt.includes('"valuationStatus"'), false);
});

test('computeValuationStatus returns Not rated when no sourced benchmarks exist', () => {
  const noBenchmarks = computeFinancialMetrics(sampleOverview, {
    ...sampleFinancials,
    currentPE: 30,
    forwardPE: 15, // much lower forward P/E must NOT mark stock as Cheap
  });
  assert.equal(computeValuationStatus(noBenchmarks), 'Not rated: no benchmark data');

  const cheap = computeFinancialMetrics(sampleOverview, { ...sampleFinancials, currentPE: 16, forwardPE: 15 }, {
    historicalAveragePE: 20,
  });
  assert.equal(computeValuationStatus(cheap), 'Cheap');

  const fair = computeFinancialMetrics(sampleOverview, { ...sampleFinancials, currentPE: 20.5, forwardPE: 20 }, {
    historicalAveragePE: 20,
  });
  assert.equal(computeValuationStatus(fair), 'Fair');

  const expensive = computeFinancialMetrics(sampleOverview, { ...sampleFinancials, currentPE: 26, forwardPE: 24 }, {
    historicalAveragePE: 20,
  });
  assert.equal(computeValuationStatus(expensive), 'Expensive');
});

test('formatNewsDate handles Date objects, Unix seconds, Unix milliseconds, and ISO strings', () => {
  const d = new Date('2026-12-29T20:47:13.000Z');
  assert.equal(formatNewsDate(d), '2026-12-29');
  assert.equal(formatNewsDate(Math.floor(d.getTime() / 1000)), '2026-12-29');
  assert.equal(formatNewsDate(d.getTime()), '2026-12-29');
  assert.equal(formatNewsDate('2026-12-29T20:47:13.000Z'), '2026-12-29');
  assert.equal(formatNewsDate(null, new Date('2026-12-30T00:00:00.000Z')), '2026-12-30');
});
