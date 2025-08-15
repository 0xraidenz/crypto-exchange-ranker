import "dotenv/config";
const COINGECKO_BASE =
  process.env.COINGECKO_BASE || "https://api.coingecko.com/api/v3";

// Simple in-memory cache to avoid rate limiting
const cache = new Map<string, { data: any; timestamp: number; ttl: number }>();

function getCached<T>(key: string): T | null {
  const cached = cache.get(key);
  if (cached && Date.now() - cached.timestamp < cached.ttl) {
    console.log(`Using cached data for ${key}`);
    return cached.data;
  }
  return null;
}

function setCache<T>(key: string, data: T, ttlMs: number = 60000): void {
  cache.set(key, { data, timestamp: Date.now(), ttl: ttlMs });
}

export async function fetchBTCPriceUSD(): Promise<number> {
  const cacheKey = "btc_price";
  const cached = getCached<number>(cacheKey);
  if (cached) return cached;

  // Try multiple price sources as fallback
  const priceSources = [
    {
      name: "CoinGecko",
      url: `${COINGECKO_BASE}/simple/price?ids=bitcoin&vs_currencies=usd`,
      parser: (data: any) => data?.bitcoin?.usd,
    },
    {
      name: "Blockchain.info",
      url: "https://api.blockchain.info/ticker",
      parser: (data: any) => data?.USD?.last,
    },
    {
      name: "CoinDesk",
      url: "https://api.coindesk.com/v1/bpi/currentprice.json",
      parser: (data: any) =>
        parseFloat(data?.bpi?.USD?.rate?.replace(/,/g, "")),
    },
  ];

  for (const source of priceSources) {
    try {
      console.log(`Trying ${source.name} for BTC price: ${source.url}`);

      const r = await fetch(source.url, {
        headers: {
          Accept: "application/json",
          "User-Agent": "Exchange-Ranker-TS/1.0",
        },
      });

      if (r.status === 429) {
        console.log(`${source.name} rate limited, trying next source...`);
        continue;
      }

      if (!r.ok) {
        console.error(`${source.name} HTTP ${r.status}`);
        continue;
      }

      const data = await r.json();
      const price = source.parser(data);

      if (price && typeof price === "number" && price > 1000) {
        console.log(`BTC price from ${source.name}: $${price}`);
        setCache(cacheKey, price, 300000); // Cache for 5 minutes due to rate limits
        return price;
      }
    } catch (error) {
      console.error(`${source.name} failed:`, error);
    }
  }

  // If all sources fail, use fallback
  console.log("All price sources failed, using fallback price");
  const fallbackPrice = 43000;
  setCache(cacheKey, fallbackPrice, 60000); // Short cache for fallback
  return fallbackPrice;
}

// CEX spot
export async function fetchCexSpot(): Promise<any[]> {
  const cacheKey = "cex_spot";
  const cached = getCached<any[]>(cacheKey);
  if (cached) return cached;

  const url = `${COINGECKO_BASE}/exchanges`;

  try {
    console.log(`Fetching CEX spot exchanges: ${url}`);

    const r = await fetch(url, {
      headers: {
        Accept: "application/json",
        "User-Agent": "Exchange-Ranker-TS/1.0",
      },
    });

    if (!r.ok) {
      const errorText = await r.text();
      throw new Error(
        `Failed to fetch exchanges: HTTP ${r.status} - ${errorText}`
      );
    }

    const data = await r.json();
    console.log(`Fetched ${data.length} CEX spot exchanges`);
    setCache(cacheKey, data, 600000); // Cache for 10 minutes due to rate limits
    return data;
  } catch (error) {
    console.error("CEX spot fetch error:", error);
    if ((error as any)?.message?.includes("429")) {
      throw new Error("API rate limited. Please try again in a few minutes.");
    }
    throw error;
  }
}

// CEX futures (derivatives exchanges)
export async function fetchCexFutures(): Promise<any[]> {
  const cacheKey = "cex_futures";
  const cached = getCached<any[]>(cacheKey);
  if (cached) return cached;

  const url = `${COINGECKO_BASE}/derivatives/exchanges`;

  try {
    console.log(`Fetching CEX futures exchanges: ${url}`);

    const r = await fetch(url, {
      headers: {
        Accept: "application/json",
        "User-Agent": "Exchange-Ranker-TS/1.0",
      },
    });

    if (!r.ok) {
      const errorText = await r.text();
      throw new Error(
        `Failed to fetch derivatives exchanges: HTTP ${r.status} - ${errorText}`
      );
    }

    const data = await r.json();
    console.log(`Fetched ${data.length} CEX futures exchanges`);
    setCache(cacheKey, data, 600000); // Cache for 10 minutes due to rate limits
    return data;
  } catch (error) {
    console.error("CEX futures fetch error:", error);
    if ((error as any)?.message?.includes("429")) {
      throw new Error("API rate limited. Please try again in a few minutes.");
    }
    throw error;
  }
}

// DEX spot (coingecko provides decentralized exchanges list)
export async function fetchDexSpot(): Promise<any[]> {
  // https://api.coingeck.com/api/v3/exchanges/decentralized ?
  // Coingecko has an endpoint /exchanges?category=decentralized in some versions; not public in all mirrors.
  // We use DefiLlama for DEX data instead (more robust). Kept for future.
  return [];
}
