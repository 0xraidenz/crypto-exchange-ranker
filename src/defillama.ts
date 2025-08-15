import "dotenv/config";
const DEFILLAMA_BASE = process.env.DEFILLAMA_BASE || "https://api.llama.fi";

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

/**
 * DEX spot aggregated by protocol
 * Example: GET https://api.llama.fi/dexs
 * Returns array with { name, volume24h, volume7d, chains, url, ... }
 */
export async function fetchDexSpotLLama(): Promise<any[]> {
  const cacheKey = "dex_spot";
  const cached = getCached<any[]>(cacheKey);
  if (cached) return cached;

  const url = `${DEFILLAMA_BASE}/dexs`;

  try {
    console.log(`Fetching DEX spot data: ${url}`);

    const r = await fetch(url, {
      headers: {
        Accept: "application/json",
        "User-Agent": "Exchange-Ranker-TS/1.0",
      },
    });

    if (!r.ok) {
      const errorText = await r.text();
      throw new Error(
        `Failed to fetch DEX spot from DefiLlama: HTTP ${r.status} - ${errorText}`
      );
    }

    const data = await r.json();
    console.log(`Fetched ${data.length} DEX spot protocols`);
    setCache(cacheKey, data, 600000); // Cache for 10 minutes due to rate limits
    return data;
  } catch (error) {
    console.error("DEX spot fetch error:", error);
    throw error;
  }
}

/**
 * DEX perps aggregated
 * Example: GET https://api.llama.fi/perp/dexs
 * Returns array with { name, dailyVolume, weeklyVolume, openInterest?, url?, ... }
 */
export async function fetchDexPerpsLLama(): Promise<any[]> {
  const cacheKey = "dex_perps";
  const cached = getCached<any[]>(cacheKey);
  if (cached) return cached;

  const url = `${DEFILLAMA_BASE}/perp/dexs`;

  try {
    console.log(`Fetching DEX perps data: ${url}`);

    const r = await fetch(url, {
      headers: {
        Accept: "application/json",
        "User-Agent": "Exchange-Ranker-TS/1.0",
      },
    });

    if (!r.ok) {
      const errorText = await r.text();
      throw new Error(
        `Failed to fetch perp DEX from DefiLlama: HTTP ${r.status} - ${errorText}`
      );
    }

    const data = await r.json();
    console.log(`Fetched ${data.length} DEX perps protocols`);
    setCache(cacheKey, data, 600000); // Cache for 10 minutes due to rate limits
    return data;
  } catch (error) {
    console.error("DEX perps fetch error:", error);
    throw error;
  }
}
