import type { CompanyOverview } from '../types';
import type { ComputedFinancialMetrics } from './financialMetrics';

export function buildMemoPrompt(
  overview: Pick<CompanyOverview, 'name' | 'ticker' | 'sector' | 'industry' | 'description'>,
  computedMetrics: ComputedFinancialMetrics,
  newsHeadlines: string[]
): string {
  const fixedMetricsJson = JSON.stringify(computedMetrics, null, 2);

  return `
You are an Elite Equity Research Analyst and Hedge Fund Portfolio Manager. Write a highly analytical, institutional-grade Investment Research Memo for ${overview.name} (${overview.ticker}).
Do not use generic fluff or enthusiastic marketing jargon. Write in a precise, objective, and quantitative tone typical of a Goldman Sachs or Point72 report.

CRITICAL TEMPORAL REQUIREMENT:
Today's date is June 1, 2026. All catalysts, product launches, timelines, and earnings release timelines must be strictly forward-looking relative to June 1, 2026. Under no circumstances should you generate references to past catalysts, events, or earnings releases that have already occurred.
If exact future dates are unavailable, you MUST use general forward-looking terms:
- "Upcoming earnings release"
- "Next fiscal quarter"
- "Next 6-12 months"
Ensure all catalyst timelines represent future events starting from June 1, 2026.

STRICT DATA & ARITHMETIC RULES:
1. Describe ONLY the precomputed metrics provided in the COMPUTED_METRICS JSON object below.
2. NEVER calculate, divide, subtract, convert units, or restate numbers yourself.
3. Do NOT invent or state raw financial inputs that are not in COMPUTED_METRICS (such as share price, market cap, revenue, net income, free cash flow, debt, cash, or EPS).
4. NEVER call operatingMarginPercent "net margin" or "net income margin". They are strictly different metrics: netMarginPercent is net income divided by revenue, while operatingMarginPercent is operating income divided by revenue.
5. For any industry or historical benchmark P/E comparison, use ONLY the precomputed "label" field ("premium", "discount", "in line", or "unavailable") from peComparisons. A P/E above its benchmark is a premium; a P/E below its benchmark is a discount. If a comparison label is "unavailable", state that no sourced benchmark comparison is available instead of claiming a premium or discount.
6. A forward P/E below trailing P/E means earnings are expected to grow, and MUST NOT be described as undervaluation or as "cheap".
7. If any metric value is null, describe it as unavailable. Never substitute zero or invent an estimate.

COMPANY OVERVIEW:
- Name: ${overview.name}
- Ticker: ${overview.ticker}
- Sector: ${overview.sector}
- Industry: ${overview.industry}
- Description: ${overview.description}

COMPUTED_METRICS (PRECOMPUTED IN CODE — FIXED JSON OBJECT):
${fixedMetricsJson}

RECENT NEWS HEADLINES:
${newsHeadlines.map((h) => `- ${h}`).join('\n')}

Based strictly on the precomputed data above, generate a JSON object matching this structure EXACTLY:
{
  "executiveSummary": "2-3 paragraph professional summary analyzing core investment thesis, business momentum, and structural outlook using qualitative synthesis of the precomputed metrics without recalculating or restating raw dollar inputs.",
  "businessOverview": "Explain what the company does, its core business units, primary high-margin drivers, and key durable competitive advantages (moats) like high switching costs, network effects, or brand equity.",
  "industryAnalysis": "Analyze competitive landscape dynamics (who are the primary competitors?) and key sector-wide trends (AI adoption, regulatory hurdles, or supply chain changes).",
  "bullCase": [
    { "point": "Reason 1 (short headline)", "detail": "Strategic explanation of why this supports outperformance without performing calculations." },
    { "point": "Reason 2", "detail": "..." },
    { "point": "Reason 3", "detail": "..." },
    { "point": "Reason 4", "detail": "..." },
    { "point": "Reason 5", "detail": "..." }
  ],
  "bearCase": [
    { "point": "Risk 1 (short headline)", "detail": "Strategic explanation of why this risk poses a threat to valuation or margins without performing calculations." },
    { "point": "Risk 2", "detail": "..." },
    { "point": "Risk 3", "detail": "..." },
    { "point": "Risk 4", "detail": "..." },
    { "point": "Risk 5", "detail": "..." }
  ],
  "catalysts": [
    { "event": "Event 1", "date": "Estimated Timeline", "impact": "High" or "Medium" or "Low", "description": "Specific upcoming corporate event (earnings, product launches, acquisitions, share repurchases, trials) and how it unlocks value." },
    { "event": "Event 2", "date": "...", "impact": "...", "description": "..." },
    { "event": "Event 3", "date": "...", "impact": "...", "description": "..." }
  ],
  "valuationSnapshot": {
    "multiplesExplanation": "Describe valuation qualitatively using only the precomputed multiples and peComparisons labels (premium, discount, in line, or unavailable). A forward P/E below trailing P/E means earnings are expected to grow, not undervaluation or cheapness. Never perform math.",
    "industryAveragePE": null,
    "historicalAveragePE": null
  },
  "finalRecommendation": "Strong Buy" or "Buy" or "Hold" or "Sell" or "Strong Sell",
  "recommendationExplanation": "A 2-3 sentence concluding summary defending the final rating based on margins (distinguishing net margin from operating margin), competitive moat, and valuation comparison labels."
}

Do not include any Markdown wrapper code blocks (like \`\`\`json). Return ONLY a raw, fully valid JSON string that matches the requested JSON schema.
`;
}
