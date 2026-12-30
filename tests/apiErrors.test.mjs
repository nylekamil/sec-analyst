import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAiModelError,
  buildInternalError,
  buildMarketDataError,
  buildTickerNotFoundError,
  isConfirmedTickerNotFound,
} from '../src/lib/apiErrors.ts';

test('nonexistent ticker returns 404 ticker_not_found', () => {
  const err = new Error('Ticker symbol "ZZZZQ" was not found on Yahoo Finance.');
  err.name = 'TickerNotFoundError';

  assert.equal(isConfirmedTickerNotFound(err), true);
  const res = buildTickerNotFoundError('ZZZZQ', null);
  assert.equal(res.status, 404);
  assert.equal(res.body.errorType, 'ticker_not_found');
  assert.equal(res.body.source, 'Yahoo Finance');
  assert.match(res.body.error, /not found/i);
  assert.equal(res.body.didYouMean, null);
});

test('simulated Yahoo FailedYahooValidationError returns 502 market_data_error, not ticker_not_found', () => {
  const validationErr = new Error('Failed Yahoo Schema validation');
  validationErr.name = 'FailedYahooValidationError';

  assert.equal(isConfirmedTickerNotFound(validationErr), false);
  const res = buildMarketDataError('MCD', 'market data fetch', validationErr);
  assert.equal(res.status, 502);
  assert.equal(res.body.errorType, 'market_data_error');
  assert.equal(res.body.source, 'Yahoo Finance');
  assert.equal(res.body.upstreamStatus, null);
  assert.match(res.body.error, /Yahoo Finance/);
  assert.doesNotMatch(res.body.error, /invalid ticker|not found/i);
});

test('Yahoo HTTPError 429 includes HTTP status and source name', () => {
  const rateLimitErr = new Error('Too Many Requests');
  rateLimitErr.name = 'HTTPError';
  rateLimitErr.code = 429;

  assert.equal(isConfirmedTickerNotFound(rateLimitErr), false);
  const res = buildMarketDataError('AAPL', 'ticker validation', rateLimitErr);
  assert.equal(res.status, 429);
  assert.equal(res.body.errorType, 'market_data_error');
  assert.equal(res.body.source, 'Yahoo Finance');
  assert.equal(res.body.upstreamStatus, 429);
  assert.equal(res.body.isRateLimit, true);
  assert.match(res.body.error, /HTTP 429/);
  assert.match(res.body.error, /Yahoo Finance/);
});

test('unrelated error mentioning "fetch" is not misclassified as 503 network outage', () => {
  const unrelatedErr = new Error('Could not parse fetched payload');

  const res = buildMarketDataError('MCD', 'market data fetch', unrelatedErr);
  assert.equal(res.status, 502);
  assert.equal(res.body.errorType, 'market_data_error');
});

test('ENOTFOUND returns 503 market_data_error', () => {
  const dnsErr = new Error('getaddrinfo ENOTFOUND query1.finance.yahoo.com');
  dnsErr.code = 'ENOTFOUND';

  const res = buildMarketDataError('MCD', 'ticker validation', dnsErr);
  assert.equal(res.status, 503);
  assert.equal(res.body.errorType, 'market_data_error');
  assert.equal(res.body.source, 'Yahoo Finance');
});

test('OpenAI error returns ai_model_error with upstream HTTP status', () => {
  const openaiErr = new Error('Failed to generate AI Investment Memo: Internal error');
  openaiErr.status = 500;

  const res = buildAiModelError('MCD', openaiErr);
  assert.equal(res.status, 502);
  assert.equal(res.body.errorType, 'ai_model_error');
  assert.equal(res.body.source, 'OpenAI');
  assert.equal(res.body.upstreamStatus, 500);
  assert.match(res.body.error, /OpenAI/);
  assert.match(res.body.error, /HTTP 500/);
});

test('unexpected error returns 500 internal_error', () => {
  const unexpectedErr = new TypeError('Cannot read properties of undefined');

  const res = buildInternalError('MCD', unexpectedErr);
  assert.equal(res.status, 500);
  assert.equal(res.body.errorType, 'internal_error');
  assert.match(res.body.error, /unexpected internal error/i);
});
