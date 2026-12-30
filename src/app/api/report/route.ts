import { NextRequest, NextResponse } from 'next/server';
import YahooFinance from 'yahoo-finance2';
import { fetchLiveMarketData } from '@/lib/marketData';
import { generateAIMemo, generateNewsSentiment, isOpenAICurrentlyAvailable } from '@/lib/openai';
import {
  buildAiModelError,
  buildInternalError,
  buildMarketDataError,
  buildTickerNotFoundError,
  isConfirmedTickerNotFound,
} from '@/lib/apiErrors';
import { EquityResearchReport } from '@/types';

const yahooFinance = new YahooFinance();
const LOG_PREFIX = '[Research API]';

// Helper to get ticker suggestions for common typos
function getTickerSuggestion(symbol: string): string | null {
  const clean = symbol.toUpperCase().trim();

  const typoMap: Record<string, string> = {
    'APPL': 'AAPL',
    'APLE': 'AAPL',
    'APP': 'AAPL',
    'APL': 'AAPL',
    'NVADA': 'NVDA',
    'NVD': 'NVDA',
    'NVDIA': 'NVDA',
    'NVAD': 'NVDA',
    'MSF': 'MSFT',
    'MSFTS': 'MSFT',
    'MC': 'MCD',
    'MCDD': 'MCD',
    'MCDON': 'MCD',
    'TSL': 'TSLA',
    'TESL': 'TSLA',
    'AMZ': 'AMZN',
    'NFL': 'NFLX',
    'FB': 'META',
    'GOGL': 'GOOGL',
    'GOOG': 'GOOGL'
  };

  if (typoMap[clean]) {
    return typoMap[clean];
  }

  // Edit distance character overlap with major tickers
  const coreTickers = ['AAPL', 'NVDA', 'MCD', 'MSFT', 'GOOGL', 'AMZN', 'TSLA', 'META'];
  for (const core of coreTickers) {
    if (core.startsWith(clean) && clean.length >= 2) {
      return core;
    }
    const coreChars = new Set(core.split(''));
    const cleanChars = clean.split('');
    const overlap = cleanChars.filter(c => coreChars.has(c)).length;
    if (overlap >= 3 && Math.abs(core.length - clean.length) <= 2) {
      return core;
    }
  }

  return null;
}

export async function GET(request: NextRequest) {
  let ticker = 'unknown';

  try {
    const { searchParams } = new URL(request.url);
    const tickerParam = searchParams.get('ticker');

    if (!tickerParam) {
      return NextResponse.json(
        { error: 'Query parameter "ticker" is required' },
        { status: 400 }
      );
    }

    ticker = tickerParam.toUpperCase().trim();

    // 1. Core Ticker Validation against Yahoo Finance
    try {
      const check = (await yahooFinance.quote(ticker)) as any;
      if (!check || (!check.regularMarketPrice && !check.shortName)) {
        const res = buildTickerNotFoundError(ticker, getTickerSuggestion(ticker), LOG_PREFIX);
        return NextResponse.json(res.body, { status: res.status });
      }
    } catch (err: any) {
      const res = isConfirmedTickerNotFound(err)
        ? buildTickerNotFoundError(ticker, getTickerSuggestion(ticker), LOG_PREFIX)
        : buildMarketDataError(ticker, 'ticker validation', err, LOG_PREFIX);
      return NextResponse.json(res.body, { status: res.status });
    }

    // 2. OpenAI API Key Presence Validation
    if (!isOpenAICurrentlyAvailable()) {
      console.warn(`${LOG_PREFIX} Request blocked: OpenAI API Key is missing.`);
      return NextResponse.json(
        {
          error: 'OpenAI API Key is not configured. The SEC Analyst Research Platform requires an OpenAI API key to compile institutional investment memos.',
          needsSetup: true
        },
        { status: 400 }
      );
    }

    console.log(`${LOG_PREFIX} Initiating live market data & AI memo compilation for: ${ticker}`);

    // 3. Fetch live stock data, returns, and news
    let liveData;
    try {
      liveData = await fetchLiveMarketData(ticker);
    } catch (marketErr: any) {
      const res = isConfirmedTickerNotFound(marketErr)
        ? buildTickerNotFoundError(ticker, getTickerSuggestion(ticker), LOG_PREFIX)
        : buildMarketDataError(ticker, 'market data fetch', marketErr, LOG_PREFIX);
      return NextResponse.json(res.body, { status: res.status });
    }

    // 4. Extract news headlines for AI contextual prompts
    const newsHeadlines = liveData.news.map(n => n.title);

    // 5. Generate the institutional AI investment memo
    let aiMemo;
    try {
      aiMemo = await generateAIMemo(liveData.overview, liveData.financials, newsHeadlines);
    } catch (openaiErr: any) {
      const res = buildAiModelError(ticker, openaiErr, LOG_PREFIX);
      return NextResponse.json(res.body, { status: res.status });
    }

    // 6. Summarize and analyze sentiment for the news stories in parallel
    const newsWithSentiment = await Promise.all(
      liveData.news.map(async (story) => {
        try {
          const sentiment = await generateNewsSentiment(story.title, story.source, ticker);
          return { ...story, sentimentAnalysis: sentiment };
        } catch (sentErr: any) {
          console.warn(`${LOG_PREFIX} Sentiment analysis failed for story "${story.title}":`, sentErr);
          return story;
        }
      })
    );

    // 7. Construct unified equity research report
    const reportPayload: EquityResearchReport = {
      ticker,
      generatedDate: new Date().toISOString().split('T')[0],
      overview: liveData.overview,
      financials: liveData.financials,
      performance: liveData.performance,
      memo: aiMemo,
      news: newsWithSentiment,
      isMockData: false
    };

    return NextResponse.json(reportPayload);
  } catch (err: any) {
    const res = buildInternalError(ticker, err, LOG_PREFIX);
    return NextResponse.json(res.body, { status: res.status });
  }
}
