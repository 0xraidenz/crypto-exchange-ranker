export type Category = 'cex_spot' | 'cex_futures' | 'dex_spot' | 'dex_perps';

export interface RankedItem {
  rank: number;
  name: string;
  id?: string;
  symbol?: string;
  url?: string;
  score: number;        // 0..100
  metrics: Record<string, number | string | null>;
  source: string;       // which API we used
}

export interface RankingResponse {
  category: Category;
  algo: string;
  generatedAt: string;
  items: RankedItem[];
}
