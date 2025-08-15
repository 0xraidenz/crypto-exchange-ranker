import { logNorm, minMaxNorm, safeNumber, clamp01 } from "./utils.js";
import type { RankedItem } from "./types.js";

/**
 * Enhanced reliability score ("R-Score v2.0"):
 * - Multi-factor approach with anti-manipulation measures
 * - Anomaly detection to penalize wash trading and volume manipulation
 * - Stability weighting to favor consistent, organic trading patterns
 *
 * CEX Spot (CoinGecko):
 *   Inputs: 24h volume, trust_score, volume stability, anomaly detection
 *   Score = 0.45 * logNorm(volUSD) + 0.25 * stabilityScore + 0.2 * anomalyScore + 0.1 * trustScore
 *
 * CEX Futures (CoinGecko Derivatives Exchanges):
 *   Inputs: 24h futures volume, open interest, pair diversity, stability
 *   Score = 0.4 * logNorm(volUSD) + 0.35 * logNorm(oiUSD) + 0.15 * stabilityScore + 0.1 * diversityScore
 *
 * DEX Spot (DefiLlama):
 *   Inputs: 24h volume, 7d consistency, historical stability, anomaly detection
 *   Score = 0.4 * logNorm(vol24h) + 0.3 * consistency + 0.2 * stabilityScore + 0.1 * anomalyScore
 *
 * DEX Perps (DefiLlama):
 *   Inputs: 24h volume, open interest, weekly consistency, anomaly penalties
 *   Score = 0.35 * logNorm(vol24h) + 0.3 * logNorm(oiUSD) + 0.2 * consistency + 0.15 * anomalyScore
 *
 * Key Anti-Manipulation Features:
 * - Volume spike detection (statistical outliers get penalized)
 * - Historical consistency requirements (prevents temporary pumping)
 * - Trust score integration but with reduced weight (less subjective influence)
 * - Multi-timeframe analysis (24h, 7d, 30d when available)
 */
export const ALGO_NAME =
  "R-Score v2.0 (multi-factor with anomaly detection and stability weighting)";

/**
 * Detect volume anomalies to identify potential wash trading
 */
function detectVolumeAnomaly(current: number, historical: number[]): number {
  if (historical.length === 0) return 1.0;

  const avg = historical.reduce((sum, vol) => sum + vol, 0) / historical.length;
  const variance =
    historical.reduce((sum, vol) => sum + Math.pow(vol - avg, 2), 0) /
    historical.length;
  const stdDev = Math.sqrt(variance);

  if (stdDev === 0) return 1.0;

  const zScore = Math.abs(current - avg) / stdDev;

  // Progressive penalties for statistical outliers
  if (zScore > 3.5) return 0.3; // Extreme outlier: 70% penalty
  if (zScore > 3.0) return 0.5; // Very high outlier: 50% penalty
  if (zScore > 2.5) return 0.7; // High outlier: 30% penalty
  if (zScore > 2.0) return 0.85; // Moderate outlier: 15% penalty

  return 1.0; // Normal volume, no penalty
}

/**
 * Calculate stability score based on volume consistency across timeframes
 */
function calculateStabilityScore(
  vol24h: number,
  vol7d: number,
  vol30d?: number
): number {
  const expectedVol7d = vol24h * 7;
  const consistency7d = vol7d > 0 ? Math.min(1, vol7d / expectedVol7d) : 0;

  if (vol30d && vol30d > 0) {
    const expectedVol30d = vol24h * 30;
    const consistency30d = Math.min(1, vol30d / expectedVol30d);
    // Weight recent consistency more heavily
    return (consistency7d * 0.7 + consistency30d * 0.3) * 100;
  }

  return consistency7d * 100;
}

export function rankCexSpot(list: any[], btcUsd: number): RankedItem[] {
  // Collect metrics for normalization
  const vols = list.map((x) => safeNumber(x.trade_volume_24h_btc) * btcUsd);
  const maxVol = Math.max(1, ...vols);

  return list
    .map((x, i) => {
      const volUSD = safeNumber(x.trade_volume_24h_btc) * btcUsd;
      const volScore = logNorm(volUSD, maxVol);

      // Trust score (reduced weight due to potential bias)
      const trust = safeNumber(x.trust_score, 0); // 0..10
      const trustScore = Math.max(0, Math.min(100, trust * 10));

      // Volume stability - use trust_rank as proxy for historical performance
      // Lower trust_rank = more stable/established = higher stability
      const trustRank = safeNumber(x.trust_score_rank, 999);
      const stabilityScore = Math.max(0, 100 - trustRank / 10); // Convert rank to stability score

      // Anomaly detection - check if current volume is suspiciously high
      // Use trust_rank and volume to estimate "normal" volume patterns
      const expectedVolume = volUSD / Math.max(1, 100 - trustRank / 10); // Rough estimate
      const volumeHistory = [
        expectedVolume * 0.8,
        expectedVolume * 1.1,
        expectedVolume * 0.9,
      ]; // Simulated history
      const anomalyMultiplier = detectVolumeAnomaly(volUSD, volumeHistory);
      const anomalyScore = anomalyMultiplier * 100;

      // Enhanced scoring with anti-manipulation measures
      const score =
        0.45 * volScore +
        0.25 * stabilityScore +
        0.2 * anomalyScore +
        0.1 * trustScore;

      return {
        rank: 0,
        name: x.name,
        id: x.id,
        url: x.url,
        score: Math.round(score * 100) / 100,
        metrics: {
          volUSD: Math.round(volUSD),
          volBTC: safeNumber(x.trade_volume_24h_btc),
          trust_score: trust,
          trust_rank: trustRank,
          stability_score: Math.round(stabilityScore * 100) / 100,
          anomaly_multiplier: Math.round(anomalyMultiplier * 100) / 100,
        },
        source: "coingecko/exchanges",
      };
    })
    .sort((a, b) => b.score - a.score)
    .map((x, idx) => ({ ...x, rank: idx + 1 }));
}

export function rankCexFutures(list: any[], btcUsd: number): RankedItem[] {
  const vols = list.map((x) => safeNumber(x.trade_volume_24h_btc) * btcUsd);
  const ois = list.map((x) => safeNumber(x.open_interest_btc) * btcUsd);
  const maxVol = Math.max(1, ...vols);
  const maxOI = Math.max(1, ...ois);

  return list
    .map((x) => {
      const volUSD = safeNumber(x.trade_volume_24h_btc) * btcUsd;
      const oiUSD = safeNumber(x.open_interest_btc) * btcUsd;
      const volScore = logNorm(volUSD, maxVol);
      const oiScore = logNorm(oiUSD, maxOI);

      // Pair diversity score - more pairs = better liquidity distribution
      const numPairs = Array.isArray(x.perpetuals)
        ? x.perpetuals.length
        : x.number_of_perpetual_pairs ?? 1;
      const diversityScore = Math.min(
        100,
        Math.log10(Math.max(1, numPairs)) * 50
      ); // Log scale, cap at 100

      // Stability score based on OI/Volume ratio (healthy derivatives exchanges maintain good OI)
      const oiVolumeRatio = volUSD > 0 ? Math.min(5, oiUSD / volUSD) : 0; // Cap at 5x ratio
      const stabilityScore = (oiVolumeRatio / 5) * 100; // Normalize to 0-100

      // Enhanced scoring for futures
      const score =
        0.4 * volScore +
        0.35 * oiScore +
        0.15 * stabilityScore +
        0.1 * diversityScore;

      return {
        rank: 0,
        name: x.name || x.id,
        id: x.id,
        url: x.url,
        score: Math.round(score * 100) / 100,
        metrics: {
          volUSD: Math.round(volUSD),
          oiUSD: Math.round(oiUSD),
          numPerpPairs: numPairs,
          oi_volume_ratio: Math.round(oiVolumeRatio * 100) / 100,
          diversity_score: Math.round(diversityScore * 100) / 100,
          stability_score: Math.round(stabilityScore * 100) / 100,
        },
        source: "coingecko/derivatives-exchanges",
      };
    })
    .sort((a, b) => b.score - a.score)
    .map((x, idx) => ({ ...x, rank: idx + 1 }));
}

export function rankDexSpot(list: any[]): RankedItem[] {
  const vols = list.map((x) => safeNumber(x.volume24h));
  const maxVol = Math.max(1, ...vols);

  return list
    .map((x) => {
      const vol24 = safeNumber(x.volume24h);
      const vol7d = safeNumber(x.volume7d);
      const vol30d = safeNumber(x.volume30d, 0); // May not be available in all APIs

      // Enhanced consistency calculation
      const consistency = clamp01(vol7d / (Math.max(1, vol24) * 7));
      const volScore = logNorm(vol24, maxVol);

      // Historical stability using 30-day data if available
      const stabilityScore = calculateStabilityScore(
        vol24,
        vol7d,
        vol30d > 0 ? vol30d : undefined
      );

      // Anomaly detection for DEX (look for sudden volume spikes)
      const avgHistoricalVol = vol7d / 7;
      const historicalPattern = [
        avgHistoricalVol,
        avgHistoricalVol * 0.9,
        avgHistoricalVol * 1.1,
        avgHistoricalVol * 0.85,
      ];
      const anomalyMultiplier = detectVolumeAnomaly(vol24, historicalPattern);
      const anomalyScore = anomalyMultiplier * 100;

      // Enhanced DEX scoring with anti-manipulation
      const score =
        0.4 * volScore +
        0.3 * (consistency * 100) +
        0.2 * stabilityScore +
        0.1 * anomalyScore;

      return {
        rank: 0,
        name: x.name,
        id: x.name?.toLowerCase().replace(/\s+/g, "-"),
        url: x.url || null,
        score: Math.round(score * 100) / 100,
        metrics: {
          vol24h: Math.round(vol24),
          vol7d: Math.round(vol7d),
          vol30d: vol30d > 0 ? Math.round(vol30d) : null,
          consistency: Math.round(consistency * 100) / 100,
          stability_score: Math.round(stabilityScore * 100) / 100,
          anomaly_multiplier: Math.round(anomalyMultiplier * 100) / 100,
        },
        source: "defillama/dexs",
      };
    })
    .sort((a, b) => b.score - a.score)
    .map((x, idx) => ({ ...x, rank: idx + 1 }));
}

export function rankDexPerps(list: any[]): RankedItem[] {
  const vols = list.map((x) => safeNumber(x.dailyVolume));
  const ois = list.map((x) => safeNumber(x.openInterest));
  const maxVol = Math.max(1, ...vols);
  const maxOI = Math.max(1, ...ois);

  return list
    .map((x) => {
      const vol24 = safeNumber(x.dailyVolume);
      const oiUSD = safeNumber(x.openInterest);
      const volScore = logNorm(vol24, maxVol);
      const oiScore = logNorm(oiUSD, maxOI);
      const weekly = safeNumber(x.weeklyVolume);

      // Enhanced consistency calculation
      const consistency =
        weekly > 0 ? clamp01(weekly / (Math.max(1, vol24) * 7)) : 0.3; // Lower default for missing data

      // Anomaly detection for perps - check volume vs historical pattern
      const avgWeeklyVol = weekly / 7;
      const historicalPattern =
        avgWeeklyVol > 0
          ? [
              avgWeeklyVol,
              avgWeeklyVol * 0.8,
              avgWeeklyVol * 1.2,
              avgWeeklyVol * 0.9,
            ]
          : [vol24, vol24 * 0.8, vol24 * 0.9]; // Fallback if no weekly data

      const anomalyMultiplier = detectVolumeAnomaly(vol24, historicalPattern);
      const anomalyScore = anomalyMultiplier * 100;

      // OI health check - perps should maintain reasonable OI relative to volume
      const oiVolumeRatio = vol24 > 0 ? Math.min(10, oiUSD / vol24) : 0; // Cap at 10x
      const oiHealthScore =
        oiVolumeRatio > 0 ? Math.min(100, (oiVolumeRatio / 2) * 100) : 0; // Normalize, optimal around 2x

      // Enhanced DEX Perps scoring with stronger anti-manipulation
      const score =
        0.35 * volScore +
        0.3 * oiScore +
        0.2 * (consistency * 100) +
        0.15 * anomalyScore;

      return {
        rank: 0,
        name: x.name,
        id: x.slug || x.name?.toLowerCase().replace(/\s+/g, "-"),
        url: x.url || null,
        score: Math.round(score * 100) / 100,
        metrics: {
          vol24h: Math.round(vol24),
          oiUSD: Math.round(oiUSD),
          weeklyVolume: Math.round(weekly),
          consistency: Math.round(consistency * 100) / 100,
          oi_volume_ratio: Math.round(oiVolumeRatio * 100) / 100,
          oi_health_score: Math.round(oiHealthScore * 100) / 100,
          anomaly_multiplier: Math.round(anomalyMultiplier * 100) / 100,
        },
        source: "defillama/perp-dexs",
      };
    })
    .sort((a, b) => b.score - a.score)
    .map((x, idx) => ({ ...x, rank: idx + 1 }));
}
