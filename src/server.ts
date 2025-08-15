import 'dotenv/config';
import express from 'express';
import { fetchBTCPriceUSD, fetchCexSpot, fetchCexFutures } from './coingecko.js';
import { fetchDexSpotLLama, fetchDexPerpsLLama } from './defillama.js';
import { rankCexSpot, rankCexFutures, rankDexSpot, rankDexPerps, ALGO_NAME } from './scoring.js';
import type { Category, RankingResponse } from './types.js';

const app = express();
app.use(express.json());

app.get('/health', (_req, res) => res.json({ ok: true, ts: new Date().toISOString() }));

app.get('/rankings', async (req, res) => {
  try {
    const category = (req.query.category as Category) || 'cex_spot';
    const limit = Math.min( Number(req.query.limit || 100), 200 );
    const btcUsd = await fetchBTCPriceUSD();

    let items: any[] = [];
    if (category === 'cex_spot') {
      items = rankCexSpot(await fetchCexSpot(), btcUsd);
    } else if (category === 'cex_futures') {
      items = rankCexFutures(await fetchCexFutures(), btcUsd);
    } else if (category === 'dex_spot') {
      items = rankDexSpot(await fetchDexSpotLLama());
    } else if (category === 'dex_perps') {
      items = rankDexPerps(await fetchDexPerpsLLama());
    } else {
      return res.status(400).json({ error: 'Invalid category' });
    }

    const resp: RankingResponse = {
      category,
      algo: ALGO_NAME,
      generatedAt: new Date().toISOString(),
      items: items.slice(0, limit)
    };
    res.json(resp);
  } catch (e: any) {
    console.error(e);
    res.status(500).json({ error: e?.message || 'Internal error' });
  }
});

const port = Number(process.env.PORT || 3030);
app.listen(port, () => {
  console.log(`Exchange Ranker running at http://localhost:${port}`);
  console.log('Try: /rankings?category=cex_spot&limit=20');
});
