const TYPO_MAP: Record<string, string> = {
  APPL: 'AAPL',
  APLE: 'AAPL',
  APP: 'AAPL',
  APL: 'AAPL',
  NVADA: 'NVDA',
  NVD: 'NVDA',
  NVDIA: 'NVDA',
  NVAD: 'NVDA',
  MSF: 'MSFT',
  MSFTS: 'MSFT',
  MC: 'MCD',
  MCDD: 'MCD',
  MCDON: 'MCD',
  TSL: 'TSLA',
  TESL: 'TSLA',
  AMZ: 'AMZN',
  NFL: 'NFLX',
  FB: 'META',
  GOGL: 'GOOGL',
  GOOG: 'GOOGL',
};

const CORE_TICKERS = ['AAPL', 'NVDA', 'MCD', 'MSFT', 'GOOGL', 'AMZN', 'TSLA', 'META'];

/**
 * Optimal string alignment (restricted Damerau-Levenshtein) distance.
 * Treats single-character insertions, deletions, substitutions, and
 * adjacent transpositions (e.g. APPL <-> AAPL) each as edit distance 1.
 */
function damerauLevenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));

  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,      // deletion
        dp[i][j - 1] + 1,      // insertion
        dp[i - 1][j - 1] + cost // substitution
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        dp[i][j] = Math.min(dp[i][j], dp[i - 2][j - 2] + 1); // transposition
      }
    }
  }

  return dp[m][n];
}

/**
 * Returns a close ticker suggestion for likely typos, or null if no close match exists.
 * Never returns the input symbol itself.
 */
export function getTickerSuggestion(symbol: string): string | null {
  const clean = symbol.toUpperCase().trim();
  if (!clean) {
    return null;
  }

  if (TYPO_MAP[clean] && TYPO_MAP[clean] !== clean) {
    return TYPO_MAP[clean];
  }

  if (CORE_TICKERS.includes(clean)) {
    return null;
  }

  let bestMatch: string | null = null;
  let bestDistance = Infinity;

  for (const candidate of CORE_TICKERS) {
    const distance = damerauLevenshtein(clean, candidate);
    const maxAllowed = clean.length >= 5 && candidate.length >= 5 ? 2 : 1;
    if (distance <= maxAllowed && distance < bestDistance) {
      bestDistance = distance;
      bestMatch = candidate;
    }
  }

  return bestMatch;
}
