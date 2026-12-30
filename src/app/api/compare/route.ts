import { NextRequest, NextResponse } from 'next/server';
import YahooFinance from 'yahoo-finance2';
import { fetchLiveMarketData } from '@/lib/marketData';
import { generateAIComparison, isOpenAICurrentlyAvailable } from '@/lib/openai';
import {
  buildAiModelError,
  buildInternalError,
  buildMarketDataError,
  buildTickerNotFoundError,
  isConfirmedTickerNotFound,
} from '@/lib/apiErrors';
import { ComparisonReport } from '@/types';

const yahooFinance = new YahooFinance();
const LOG_PREFIX = '[Compare API]';

async function validateTicker(ticker: string) {
  try {
    const check = (await yahooFinance.quote(ticker)) as any;
    if (!check || (!check.regularMarketPrice && !check.shortName)) {
      return buildTickerNotFoundError(ticker, null, LOG_PREFIX);
    }
    return null;
  } catch (err: any) {
    return isConfirmedTickerNotFound(err)
      ? buildTickerNotFoundError(ticker, null, LOG_PREFIX)
      : buildMarketDataError(ticker, 'ticker validation', err, LOG_PREFIX);
  }
}

export async function GET(request: NextRequest) {
  let subject = 'comparison';

  try {
    const { searchParams } = new URL(request.url);
    const tickerAParam = searchParams.get('tickerA');
    const tickerBParam = searchParams.get('tickerB');

    if (!tickerAParam || !tickerBParam) {
      return NextResponse.json(
        { error: 'Both "tickerA" and "tickerB" query parameters are required.' },
        { status: 400 }
      );
    }

    const tickerA = tickerAParam.toUpperCase().trim();
    const tickerB = tickerBParam.toUpperCase().trim();
    subject = `${tickerA} vs ${tickerB}`;

    if (tickerA === tickerB) {
      return NextResponse.json(
        { error: 'Please enter two different stock symbols for a comparative analysis.' },
        { status: 400 }
      );
    }

    // 1. Ticker Validation Checks
    const validationErrA = await validateTicker(tickerA);
    if (validationErrA) {
      return NextResponse.json(validationErrA.body, { status: validationErrA.status });
    }

    const validationErrB = await validateTicker(tickerB);
    if (validationErrB) {
      return NextResponse.json(validationErrB.body, { status: validationErrB.status });
    }

    // 2. OpenAI Key Check
    if (!isOpenAICurrentlyAvailable()) {
      console.warn(`${LOG_PREFIX} Request blocked: OpenAI API Key is missing.`);
      return NextResponse.json(
        { error: 'OpenAI API Key is not configured in .env.local. A valid key is required for comparison memos.', needsSetup: true },
        { status: 400 }
      );
    }

    console.log(`${LOG_PREFIX} Querying data for comparison: ${subject}`);

    // 3. Fetch live data for both companies in parallel
    let liveDataA;
    let liveDataB;
    try {
      [liveDataA, liveDataB] = await Promise.all([
        fetchLiveMarketData(tickerA),
        fetchLiveMarketData(tickerB),
      ]);
    } catch (marketErr: any) {
      const failedTicker =
        isConfirmedTickerNotFound(marketErr) && marketErr?.message?.includes(tickerB)
          ? tickerB
          : isConfirmedTickerNotFound(marketErr) && marketErr?.message?.includes(tickerA)
            ? tickerA
            : subject;
      const res = isConfirmedTickerNotFound(marketErr)
        ? buildTickerNotFoundError(failedTicker, null, LOG_PREFIX)
        : buildMarketDataError(subject, 'market data fetch', marketErr, LOG_PREFIX);
      return NextResponse.json(res.body, { status: res.status });
    }

    // 4. Generate the comparative AI memo
    let aiComparison;
    try {
      aiComparison = await generateAIComparison(
        liveDataA.overview,
        liveDataA.financials,
        liveDataB.overview,
        liveDataB.financials
      );
    } catch (openaiErr: any) {
      const res = buildAiModelError(subject, openaiErr, LOG_PREFIX);
      return NextResponse.json(res.body, { status: res.status });
    }

    // 5. Construct comparison payload
    const comparisonPayload: ComparisonReport = {
      tickerA,
      tickerB,
      generatedDate: new Date().toISOString().split('T')[0],
      dataA: {
        overview: liveDataA.overview,
        financials: liveDataA.financials,
        performance: liveDataA.performance,
      },
      dataB: {
        overview: liveDataB.overview,
        financials: liveDataB.financials,
        performance: liveDataB.performance,
      },
      aiAnalysis: aiComparison,
    };

    return NextResponse.json(comparisonPayload);
  } catch (err: any) {
    const res = buildInternalError(subject, err, LOG_PREFIX);
    return NextResponse.json(res.body, { status: res.status });
  }
}
