export const MARKET_DATA_SOURCE = 'Yahoo Finance';
export const AI_MODEL_SOURCE = 'OpenAI';

const NETWORK_ERROR_CODES = new Set([
  'ENOTFOUND',
  'ETIMEDOUT',
  'ECONNREFUSED',
  'ECONNRESET',
  'EAI_AGAIN',
  'EHOSTUNREACH',
]);

const NETWORK_ERROR_NAMES = new Set(['AbortError', 'TimeoutError']);

const NETWORK_ERROR_PHRASES = [
  'fetch failed',
  'network error',
  'network request failed',
  'socket hang up',
];

export type ApiErrorType =
  | 'ticker_not_found'
  | 'market_data_error'
  | 'ai_model_error'
  | 'internal_error';

export interface ApiErrorResult {
  status: number;
  body: {
    error: string;
    errorType: ApiErrorType;
    source?: string;
    upstreamStatus?: number | null;
    didYouMean?: string | null;
    isRateLimit?: boolean;
  };
}

export function extractHttpStatus(err: any): number | null {
  if (typeof err?.status === 'number' && err.status >= 100 && err.status <= 599) {
    return err.status;
  }
  if (typeof err?.code === 'number' && err.code >= 100 && err.code <= 599) {
    return err.code;
  }
  if (typeof err?.code === 'string' && /^[1-5]\d{2}$/.test(err.code)) {
    return Number(err.code);
  }
  return null;
}

export function isConfirmedTickerNotFound(err: any): boolean {
  if (extractHttpStatus(err) === 404) {
    return true;
  }
  const name = String(err?.name || '');
  if (name === 'TickerNotFoundError' || name === 'NotFoundError') {
    return true;
  }
  const message = String(err?.message || '').toLowerCase();
  return message.includes('quote not found') || message.includes('symbol not found');
}

export function isNetworkFailure(err: any): boolean {
  const code = typeof err?.code === 'string' ? err.code : '';
  if (NETWORK_ERROR_CODES.has(code)) {
    return true;
  }
  const name = String(err?.name || '');
  if (NETWORK_ERROR_NAMES.has(name)) {
    return true;
  }
  const message = String(err?.message || '').toLowerCase();
  return NETWORK_ERROR_PHRASES.some((phrase) => message.includes(phrase));
}

export function buildTickerNotFoundError(
  ticker: string,
  suggestion: string | null = null,
  logPrefix = '[Research API]'
): ApiErrorResult {
  const safeSuggestion = suggestion === ticker ? null : suggestion;
  console.log(`${logPrefix} Ticker not found on ${MARKET_DATA_SOURCE}: ${ticker}. Suggestion: ${safeSuggestion}`);

  return {
    status: 404,
    body: {
      error: `Ticker symbol "${ticker}" was not found on ${MARKET_DATA_SOURCE}. Please confirm the ticker exists and try again.`,
      errorType: 'ticker_not_found',
      source: MARKET_DATA_SOURCE,
      didYouMean: safeSuggestion,
    },
  };
}

export function buildMarketDataError(
  subject: string,
  stage: string,
  err: any,
  logPrefix = '[Research API]'
): ApiErrorResult {
  const upstreamStatus = extractHttpStatus(err);
  const message = String(err?.message || 'Unknown error');
  const isRateLimit =
    upstreamStatus === 429 ||
    message.toLowerCase().includes('too many requests') ||
    message.toLowerCase().includes('rate limit');
  const isNetwork = isNetworkFailure(err);

  console.error(`${logPrefix} ${MARKET_DATA_SOURCE} request failed during ${stage} for ${subject}:`, {
    upstreamStatus,
    name: err?.name,
    code: err?.code,
    message,
    error: err,
  });

  const statusLabel =
    upstreamStatus !== null
      ? `HTTP ${upstreamStatus}`
      : `HTTP status unavailable (${err?.code || err?.name || 'Error'})`;

  return {
    status: isRateLimit ? 429 : isNetwork ? 503 : 502,
    body: {
      error: isRateLimit
        ? `Market data request to ${MARKET_DATA_SOURCE} was rate limited (${statusLabel}) for "${subject}". Please try again shortly.`
        : `Market data request to ${MARKET_DATA_SOURCE} failed (${statusLabel}) while loading "${subject}". Please try again shortly.`,
      errorType: 'market_data_error',
      source: MARKET_DATA_SOURCE,
      upstreamStatus,
      ...(isRateLimit ? { isRateLimit: true } : {}),
    },
  };
}

export function buildAiModelError(
  subject: string,
  err: any,
  logPrefix = '[Research API]'
): ApiErrorResult {
  const upstreamStatus = extractHttpStatus(err);
  const message = String(err?.message || 'Unknown error');
  const isRateLimit =
    upstreamStatus === 429 ||
    message.toLowerCase().includes('rate limit') ||
    message.toLowerCase().includes('quota');

  console.error(`${logPrefix} ${AI_MODEL_SOURCE} call failed for ${subject}:`, {
    upstreamStatus,
    name: err?.name,
    code: err?.code,
    message,
    error: err,
  });

  const statusLabel = upstreamStatus !== null ? ` (HTTP ${upstreamStatus})` : '';

  return {
    status: isRateLimit ? 429 : 502,
    body: {
      error: isRateLimit
        ? `AI model call to ${AI_MODEL_SOURCE} failed due to rate limit or quota exceeded${statusLabel} while generating the report for "${subject}".`
        : `AI model call to ${AI_MODEL_SOURCE} failed${statusLabel} while generating the report for "${subject}". Please try again shortly.`,
      errorType: 'ai_model_error',
      source: AI_MODEL_SOURCE,
      upstreamStatus,
      ...(isRateLimit ? { isRateLimit: true } : {}),
    },
  };
}

export function buildInternalError(
  subject: string,
  err: any,
  logPrefix = '[Research API]'
): ApiErrorResult {
  console.error(`${logPrefix} Unexpected internal error for ${subject}:`, err);

  return {
    status: 500,
    body: {
      error: `An unexpected internal error occurred while processing "${subject}". Please try again shortly.`,
      errorType: 'internal_error',
    },
  };
}
