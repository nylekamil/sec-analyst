import type { CompanyOverview, FinancialDashboard, ValuationStatus } from '../types';

export type ValuationComparisonLabel = 'premium' | 'discount' | 'in line' | 'unavailable';

export interface PEBenchmarks {
  industryAveragePE?: number | null;
  historicalAveragePE?: number | null;
}

export interface BenchmarkComparison {
  multiple: number | null;
  benchmark: number | null;
  diffPercent: number | null;
  label: ValuationComparisonLabel;
}

export interface ComputedFinancialMetrics {
  netMarginPercent: number | null;
  operatingMarginPercent: number | null;
  grossMarginPercent: number | null;
  revenueGrowthPercent: number | null;
  fcfConversionPercent: number | null;
  fcfYieldPercent: number | null;
  impliedFcfMultiple: number | null;
  enterpriseValueUsd: number | null;
  netCashUsd: number | null;
  trailingPE: number | null;
  forwardPE: number | null;
  evEbitda: number | null;
  priceToSales: number | null;
  peComparisons: {
    trailingPE_vs_industryAveragePE: BenchmarkComparison;
    trailingPE_vs_historicalAveragePE: BenchmarkComparison;
    forwardPE_vs_industryAveragePE: BenchmarkComparison;
    forwardPE_vs_historicalAveragePE: BenchmarkComparison;
    forwardPE_vs_trailingPE: BenchmarkComparison;
  };
}

function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

function isPositiveFinite(value: number | null | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

/**
 * Compares a P/E multiple against a benchmark in code.
 * A multiple strictly above the benchmark is a "premium";
 * strictly below is a "discount"; equal is "in line".
 */
export function compareMultipleToBenchmark(
  multiple: number | null | undefined,
  benchmark: number | null | undefined
): BenchmarkComparison {
  const cleanMultiple = typeof multiple === 'number' && Number.isFinite(multiple) ? roundTo(multiple, 2) : null;
  const cleanBenchmark = typeof benchmark === 'number' && Number.isFinite(benchmark) ? roundTo(benchmark, 2) : null;

  if (!isPositiveFinite(multiple) || !isPositiveFinite(benchmark)) {
    return {
      multiple: cleanMultiple,
      benchmark: cleanBenchmark,
      diffPercent: null,
      label: 'unavailable',
    };
  }

  const diffPercent = roundTo(((multiple / benchmark) - 1) * 100, 1);
  let label: ValuationComparisonLabel = 'in line';
  if (multiple > benchmark) {
    label = 'premium';
  } else if (multiple < benchmark) {
    label = 'discount';
  }

  return {
    multiple: cleanMultiple,
    benchmark: cleanBenchmark,
    diffPercent,
    label,
  };
}

/**
 * Computes all derived financial metrics deterministically in code.
 * Raw inputs (revenue, net income, FCF, debt, cash, market cap) are used here
 * and excluded from the AI memo prompt so the model never performs arithmetic.
 */
export function computeFinancialMetrics(
  overview: Pick<CompanyOverview, 'marketCap'>,
  financials: FinancialDashboard,
  benchmarks?: PEBenchmarks
): ComputedFinancialMetrics {
  const netMarginPercent =
    financials.netIncome !== null &&
    financials.netIncome !== undefined &&
    financials.revenue !== null &&
    financials.revenue !== undefined &&
    financials.revenue !== 0
      ? roundTo((financials.netIncome / financials.revenue) * 100, 2)
      : null;

  const operatingMarginPercent =
    financials.operatingMargin !== null && financials.operatingMargin !== undefined
      ? roundTo(financials.operatingMargin, 2)
      : null;

  const grossMarginPercent =
    financials.grossMargin !== null && financials.grossMargin !== undefined
      ? roundTo(financials.grossMargin, 2)
      : null;

  const revenueGrowthPercent =
    financials.revenueGrowth !== null && financials.revenueGrowth !== undefined
      ? roundTo(financials.revenueGrowth, 2)
      : null;

  const fcfConversionPercent =
    financials.freeCashFlow !== null &&
    financials.freeCashFlow !== undefined &&
    financials.netIncome !== null &&
    financials.netIncome !== undefined &&
    financials.netIncome > 0
      ? roundTo((financials.freeCashFlow / financials.netIncome) * 100, 2)
      : null;

  const fcfYieldPercent =
    financials.freeCashFlow !== null &&
    financials.freeCashFlow !== undefined &&
    overview.marketCap > 0
      ? roundTo((financials.freeCashFlow / overview.marketCap) * 100, 2)
      : null;

  const impliedFcfMultiple =
    financials.freeCashFlow !== null &&
    financials.freeCashFlow !== undefined &&
    financials.freeCashFlow > 0 &&
    overview.marketCap > 0
      ? roundTo(overview.marketCap / financials.freeCashFlow, 1)
      : null;

  const hasBalanceSheet =
    financials.debt !== null &&
    financials.debt !== undefined &&
    financials.cash !== null &&
    financials.cash !== undefined;

  const enterpriseValueUsd = hasBalanceSheet
    ? overview.marketCap + (financials.debt as number) - (financials.cash as number)
    : null;

  const netCashUsd = hasBalanceSheet
    ? (financials.cash as number) - (financials.debt as number)
    : null;

  const trailingPE =
    financials.currentPE !== null && financials.currentPE !== undefined
      ? roundTo(financials.currentPE, 2)
      : null;

  const forwardPE =
    financials.forwardPE !== null && financials.forwardPE !== undefined
      ? roundTo(financials.forwardPE, 2)
      : null;

  const evEbitda =
    financials.evEbitda !== null && financials.evEbitda !== undefined
      ? roundTo(financials.evEbitda, 2)
      : null;

  const priceToSales =
    financials.priceToSales !== null && financials.priceToSales !== undefined
      ? roundTo(financials.priceToSales, 2)
      : null;

  return {
    netMarginPercent,
    operatingMarginPercent,
    grossMarginPercent,
    revenueGrowthPercent,
    fcfConversionPercent,
    fcfYieldPercent,
    impliedFcfMultiple,
    enterpriseValueUsd,
    netCashUsd,
    trailingPE,
    forwardPE,
    evEbitda,
    priceToSales,
    peComparisons: {
      trailingPE_vs_industryAveragePE: compareMultipleToBenchmark(
        financials.currentPE,
        benchmarks?.industryAveragePE ?? null
      ),
      trailingPE_vs_historicalAveragePE: compareMultipleToBenchmark(
        financials.currentPE,
        benchmarks?.historicalAveragePE ?? null
      ),
      forwardPE_vs_industryAveragePE: compareMultipleToBenchmark(
        financials.forwardPE,
        benchmarks?.industryAveragePE ?? null
      ),
      forwardPE_vs_historicalAveragePE: compareMultipleToBenchmark(
        financials.forwardPE,
        benchmarks?.historicalAveragePE ?? null
      ),
      forwardPE_vs_trailingPE: compareMultipleToBenchmark(
        financials.forwardPE,
        financials.currentPE
      ),
    },
  };
}

/**
 * Computes valuation status strictly from sourced industry/historical P/E benchmarks.
 * Intentionally excludes forwardPE_vs_trailingPE because a lower forward P/E indicates
 * expected earnings growth, not undervaluation.
 */
export function computeValuationStatus(metrics: ComputedFinancialMetrics): ValuationStatus {
  const benchmarkDiffs = [
    metrics.peComparisons.forwardPE_vs_industryAveragePE.diffPercent,
    metrics.peComparisons.forwardPE_vs_historicalAveragePE.diffPercent,
    metrics.peComparisons.trailingPE_vs_industryAveragePE.diffPercent,
    metrics.peComparisons.trailingPE_vs_historicalAveragePE.diffPercent,
  ].filter((d): d is number => typeof d === 'number' && Number.isFinite(d));

  if (benchmarkDiffs.length === 0) {
    return 'Not rated: no benchmark data';
  }

  const avgDiff = benchmarkDiffs.reduce((sum, d) => sum + d, 0) / benchmarkDiffs.length;
  if (avgDiff <= -10) return 'Cheap';
  if (avgDiff >= 10) return 'Expensive';
  return 'Fair';
}
