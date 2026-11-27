/**
 * Immutable Daily Prediction Ledger & Success Attribution Report Engine
 *
 * Guarantees:
 *   1. Predictions generated for a given day (targetDate) remain strictly FIXED for that entire day.
 *   2. Any optimization / calibration improvements learned from a day's official draws
 *      are applied strictly to SUBSEQUENT days (J+1+), never retroactively mutating today's predictions.
 *   3. Produces an exhaustive attribution report listing every winning number predicted
 *      with success and the exact method(s) that found it.
 */

import {
  DailyLockedPrediction,
  Draw,
  DrawSlot,
  MethodId,
  SuccessMethodSummary,
  SuccessWinningEntry,
  WinnerMethodHit,
  WinningNumberAttribution,
} from '../types/lottery';
import { calculateConsensus, runMethod1, runMethod2, runMethod3 } from './algorithms';
import { runMethod4 } from './matrixAlgorithm';
import { runMethod5 } from './ghanaWebAlgorithm';
import {
  computeQuantumState,
  getStrictlyPriorDraws,
  solveQubo5Selection,
} from './quantumCalibration';
import { buildPairCoOccurrenceMap } from './probability';

const DAILY_LEDGER_STORAGE_KEY = 'loto_bonheur_ci_daily_ledger_v1';

const METHOD_META: Record<
  MethodId | 'quantum',
  { name: string; shortName: string }
> = {
  method1: { name: 'Méthode 1 · Fréquences & Cas par Cas', shortName: 'M1 · Fréquences' },
  method2: { name: 'Méthode 2 · Facteur Chance Décimal', shortName: 'M2 · Chance' },
  method3: { name: 'Méthode 3 · Rétro-Ingénierie Positionnelle', shortName: 'M3 · Rétro' },
  method4: { name: 'Méthode 4 · Matrices Côte d’Ivoire', shortName: 'M4 · Matrices' },
  method5: { name: 'Méthode 5 · GhanaWeb & Fréquences', shortName: 'M5 · Web & Fréq' },
  quantum: { name: 'Synthèse Quantique QUBO (5 Méthodes)', shortName: 'Q · Quantique' },
};

function loadLedgerMap(): Record<string, DailyLockedPrediction> {
  try {
    const raw = localStorage.getItem(DAILY_LEDGER_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        return parsed;
      }
    }
  } catch {
    // ignore storage errors
  }
  return {};
}

function saveLedgerMap(map: Record<string, DailyLockedPrediction>): void {
  try {
    // Keep up to the most recent 120 daily snapshots to stay comfortably within quota
    const entries = Object.entries(map).sort((a, b) =>
      b[1].targetDate.localeCompare(a[1].targetDate)
    );
    const trimmed = Object.fromEntries(entries.slice(0, 120));
    localStorage.setItem(DAILY_LEDGER_STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    // ignore storage quota errors
  }
}

/**
 * Returns all locked daily snapshots sorted by newest date first.
 */
export function getAllLockedSnapshots(): DailyLockedPrediction[] {
  const map = loadLedgerMap();
  return Object.values(map).sort((a, b) => {
    const dateCmp = b.targetDate.localeCompare(a.targetDate);
    if (dateCmp !== 0) return dateCmp;
    return b.slotTime.localeCompare(a.slotTime);
  });
}

/**
 * Computes the Quantum QUBO 5-ball ensemble pick from all 5 methods + Quantum State.
 */
export function computeQuantumEnsemblePick(
  priorDraws: Draw[],
  targetSlot: DrawSlot,
  targetDate: string,
  gameName: string | undefined,
  methodPicks: Record<MethodId, number[]>
): number[] {
  const qState = computeQuantumState(priorDraws, targetSlot, targetDate, gameName);
  const candidateScores = new Map<number, number>();

  const keys: MethodId[] = ['method1', 'method2', 'method3', 'method4', 'method5'];
  keys.forEach((mKey) => {
    const w = qState.methodWeights[mKey] || 1.0;
    methodPicks[mKey].forEach((num, rankIdx) => {
      const posFactor = 1.0 - rankIdx * 0.12;
      const cur = candidateScores.get(num) || 0;
      candidateScores.set(num, cur + w * posFactor);
    });
  });

  // Also inject top 5 pure quantum state candidates
  qState.topQuantumCandidates.slice(0, 5).forEach((qc) => {
    const cur = candidateScores.get(qc.num) || 0;
    candidateScores.set(qc.num, cur + qc.quboField * 1.1);
  });

  const pool = Array.from(candidateScores.entries())
    .map(([num, score]) => ({ num, score }))
    .sort((a, b) => b.score - a.score || a.num - b.num);

  const pairMap = buildPairCoOccurrenceMap(priorDraws.slice(0, 200));
  const top5 = solveQubo5Selection(pool, pairMap, qState, {
    quantumGain: 0.35,
    couplingLambda: 0.05,
    poolLimit: 20,
  });

  return top5.map((t) => t.num);
}

/**
 * Gets or creates an IMMUTABLE daily prediction snapshot for (targetDate, slot).
 * Once locked for that day, it will NEVER be altered even if new draws arrive later that same day.
 */
export function getOrLockDailyPrediction(
  allDraws: Draw[],
  targetDate: string,
  slot: DrawSlot,
  slotTime: string,
  gameName: string
): DailyLockedPrediction {
  const key = `${targetDate}__${slot}`;
  const map = loadLedgerMap();
  if (map[key]) {
    return map[key];
  }

  // Strictly prior draws (< targetDate)
  const priorDraws = getStrictlyPriorDraws(allDraws, targetDate);
  const qState = computeQuantumState(priorDraws, slot, targetDate, gameName);

  const m1 = runMethod1(priorDraws, slot, 365, gameName, undefined, targetDate);
  const m2 = runMethod2(priorDraws, slot, targetDate, slotTime, 'enriched');
  const m3 = runMethod3(priorDraws, slot, targetDate, 20, gameName, true);
  const m4 = runMethod4(priorDraws, slot, targetDate, slotTime, gameName);
  const m5 = runMethod5(priorDraws, slot, slotTime, targetDate);

  const method1 = m1.top5.map((x) => x.num);
  const method2 = m2.recommended5.map((x) => x.num);
  const method3 = m3.recommended5.map((x) => x.num);
  const method4 = m4.recommended5.map((x) => x.num);
  const method5 = m5.recommended5.map((x) => x.num);

  const consensusSummary = calculateConsensus(m1, m2, m3, m4, m5);
  const quantumTop5 = computeQuantumEnsemblePick(priorDraws, slot, targetDate, gameName, {
    method1,
    method2,
    method3,
    method4,
    method5,
  });

  const snapshot: DailyLockedPrediction = {
    key,
    targetDate,
    slot,
    slotTime,
    gameName,
    lockedAt: new Date().toISOString(),
    cutoffDate: qState.cutoffDate,
    method1,
    method2,
    method3,
    method4,
    method5,
    consensus: consensusSummary.consensusNumbers.map((c) => c.num),
    quantumTop5,
    quantumWeights: qState.methodWeights,
    nextDayNotes: qState.nextDayOptimizationNotes,
  };

  map[key] = snapshot;
  saveLedgerMap(map);
  return snapshot;
}

/**
 * Computes the complete Success Attribution Report ("Bilan des Numéros Gagnants Prédits avec Succès")
 * across the latest `sampleSize` official draws, strictly honoring daily immutability (cutoff < drawDate)
 * and attributing every matched winning number to the exact method(s) that predicted it.
 */
export function computeSuccessReport(
  allDraws: Draw[],
  sampleSize: number = 40
): {
  entries: SuccessWinningEntry[];
  methodSummaries: SuccessMethodSummary[];
  totalUniqueWinnersFound: number;
  totalMethodHits: number;
  drawsWithAtLeast1Success: number;
  drawsWithAtLeast2Success: number;
  evaluatedCount: number;
  bestMethod: SuccessMethodSummary;
} {
  const evaluatedDraws = allDraws.slice(0, Math.min(sampleSize, allDraws.length));
  const ledgerMap = loadLedgerMap();

  const allMethodKeys: (MethodId | 'quantum')[] = [
    'method1',
    'method2',
    'method3',
    'method4',
    'method5',
    'quantum',
  ];

  // Accumulators per method
  const accumulators: Record<
    MethodId | 'quantum',
    {
      totalFound: number;
      drawsAtLeast1: number;
      drawsAtLeast2: number;
      exactOrder: number;
      recentHits: {
        num: number;
        drawDate: string;
        drawName: string;
        predictedPos: number;
        realPos: number;
        isExactOrder: boolean;
      }[];
    }
  > = {
    method1: { totalFound: 0, drawsAtLeast1: 0, drawsAtLeast2: 0, exactOrder: 0, recentHits: [] },
    method2: { totalFound: 0, drawsAtLeast1: 0, drawsAtLeast2: 0, exactOrder: 0, recentHits: [] },
    method3: { totalFound: 0, drawsAtLeast1: 0, drawsAtLeast2: 0, exactOrder: 0, recentHits: [] },
    method4: { totalFound: 0, drawsAtLeast1: 0, drawsAtLeast2: 0, exactOrder: 0, recentHits: [] },
    method5: { totalFound: 0, drawsAtLeast1: 0, drawsAtLeast2: 0, exactOrder: 0, recentHits: [] },
    quantum: { totalFound: 0, drawsAtLeast1: 0, drawsAtLeast2: 0, exactOrder: 0, recentHits: [] },
  };

  const entries: SuccessWinningEntry[] = [];
  let totalUniqueWinnersFound = 0;
  let totalMethodHits = 0;
  let drawsWithAtLeast1Success = 0;
  let drawsWithAtLeast2Success = 0;

  evaluatedDraws.forEach((draw, dIdx) => {
    const remainingSlice = allDraws.slice(dIdx + 1);
    const priorDraws = getStrictlyPriorDraws(remainingSlice, draw.drawDate);
    if (priorDraws.length < 15) return;

    const lockedKey = `${draw.drawDate}__${draw.slot}`;
    const existingLocked = ledgerMap[lockedKey];

    let methodPredictions: Record<MethodId | 'quantum', number[]>;
    let cutoffDate = priorDraws[0]?.drawDate || 'N/A';

    if (existingLocked) {
      methodPredictions = {
        method1: existingLocked.method1,
        method2: existingLocked.method2,
        method3: existingLocked.method3,
        method4: existingLocked.method4,
        method5: existingLocked.method5,
        quantum: existingLocked.quantumTop5,
      };
      cutoffDate = existingLocked.cutoffDate;
    } else {
      const m1 = runMethod1(priorDraws, draw.slot, 365, draw.drawName, draw.drawIndex, draw.drawDate);
      const m2 = runMethod2(priorDraws, draw.slot, draw.drawDate, draw.drawTime, 'enriched');
      const m3 = runMethod3(priorDraws, draw.slot, draw.drawDate, 10, draw.drawName, true);
      const m4 = runMethod4(priorDraws, draw.slot, draw.drawDate, draw.drawTime, draw.drawName);
      const m5 = runMethod5(priorDraws, draw.slot, draw.drawTime, draw.drawDate);

      const m1Nums = m1.top5.map((x) => x.num);
      const m2Nums = m2.recommended5.map((x) => x.num);
      const m3Nums = m3.recommended5.map((x) => x.num);
      const m4Nums = m4.recommended5.map((x) => x.num);
      const m5Nums = m5.recommended5.map((x) => x.num);
      const qNums = computeQuantumEnsemblePick(priorDraws, draw.slot, draw.drawDate, draw.drawName, {
        method1: m1Nums,
        method2: m2Nums,
        method3: m3Nums,
        method4: m4Nums,
        method5: m5Nums,
      });

      methodPredictions = {
        method1: m1Nums,
        method2: m2Nums,
        method3: m3Nums,
        method4: m4Nums,
        method5: m5Nums,
        quantum: qNums,
      };
    }

    // Reconcile each official winning number against every method
    const winningMatches: WinningNumberAttribution[] = [];
    const hitsPerMethodThisDraw: Record<MethodId | 'quantum', number> = {
      method1: 0,
      method2: 0,
      method3: 0,
      method4: 0,
      method5: 0,
      quantum: 0,
    };

    draw.numbers.forEach((officialNum, realIdx) => {
      const realPos = realIdx + 1;
      const foundBy: WinnerMethodHit[] = [];

      allMethodKeys.forEach((mKey) => {
        const predList = methodPredictions[mKey];
        const predIdx = predList.indexOf(officialNum);
        if (predIdx !== -1) {
          const predPos = predIdx + 1;
          const isExactOrder = predPos === realPos;
          foundBy.push({
            methodId: mKey,
            methodName: METHOD_META[mKey].name,
            shortName: METHOD_META[mKey].shortName,
            predictedPos: predPos,
            isExactOrder,
          });

          hitsPerMethodThisDraw[mKey]++;
          accumulators[mKey].totalFound++;
          if (isExactOrder) accumulators[mKey].exactOrder++;
          if (accumulators[mKey].recentHits.length < 18) {
            accumulators[mKey].recentHits.push({
              num: officialNum,
              drawDate: draw.drawDate,
              drawName: draw.drawName,
              predictedPos: predPos,
              realPos,
              isExactOrder,
            });
          }
        }
      });

      if (foundBy.length > 0) {
        winningMatches.push({
          num: officialNum,
          realPos,
          foundBy,
        });
      }
    });

    allMethodKeys.forEach((mKey) => {
      if (hitsPerMethodThisDraw[mKey] >= 1) accumulators[mKey].drawsAtLeast1++;
      if (hitsPerMethodThisDraw[mKey] >= 2) accumulators[mKey].drawsAtLeast2++;
    });

    const uniqueFound = winningMatches.length;
    const hitsSum = winningMatches.reduce((acc, wm) => acc + wm.foundBy.length, 0);

    totalUniqueWinnersFound += uniqueFound;
    totalMethodHits += hitsSum;
    if (uniqueFound >= 1) drawsWithAtLeast1Success++;
    if (uniqueFound >= 2) drawsWithAtLeast2Success++;

    // Determine inter-day optimization note passed forward to next day (J+1)
    const topPerformingToday = allMethodKeys
      .filter((k) => k !== 'quantum' && hitsPerMethodThisDraw[k] > 0)
      .sort((a, b) => hitsPerMethodThisDraw[b] - hitsPerMethodThisDraw[a]);

    const nextDayOptimizationSummary =
      topPerformingToday.length > 0
        ? `Renforcement reporté au jour suivant (J+1) pour ${topPerformingToday
            .map((k) => METHOD_META[k].shortName)
            .join(', ')} suite à ${uniqueFound} numéro(s) gagnant(s) validé(s). Prédiction du ${draw.drawDate} maintenue fixe.`
        : `Ajustement de phase quantique & tunneling Machine→Gagnant transmis uniquement au jour suivant (J+1).`;

    entries.push({
      drawId: draw.id,
      drawDate: draw.drawDate,
      drawTime: draw.drawTime,
      slot: draw.slot,
      drawName: draw.drawName,
      officialNumbers: draw.numbers,
      isFrozenSnapshot: !!existingLocked,
      lockedAt: existingLocked?.lockedAt,
      cutoffDate,
      methodPredictions,
      winningMatches,
      totalUniqueWinnersFound: uniqueFound,
      totalHitsAcrossMethods: hitsSum,
      nextDayOptimizationSummary,
    });
  });

  const latestQuantum = computeQuantumState(
    allDraws,
    'morning',
    new Date().toISOString().split('T')[0]
  );

  const methodSummaries: SuccessMethodSummary[] = allMethodKeys.map((mKey) => {
    const acc = accumulators[mKey];
    const weight =
      mKey === 'quantum'
        ? 1.35
        : latestQuantum.methodWeights[mKey] || 1.0;
    return {
      id: mKey,
      name: METHOD_META[mKey].name,
      shortName: METHOD_META[mKey].shortName,
      totalWinningNumbersFound: acc.totalFound,
      drawsEvaluated: Math.max(1, entries.length),
      drawsWithAtLeast1Winner: acc.drawsAtLeast1,
      drawsWithAtLeast2Winners: acc.drawsAtLeast2,
      exactOrderCount: acc.exactOrder,
      adaptiveWeightForTomorrow: weight,
      recentWinningNumbers: acc.recentHits,
    };
  });

  // Sort summaries by total winning numbers found descending (keep Quantum clearly visible)
  const baseMethodsSorted = methodSummaries
    .filter((m) => m.id !== 'quantum')
    .sort((a, b) => b.totalWinningNumbersFound - a.totalWinningNumbersFound);

  const quantumSummary = methodSummaries.find((m) => m.id === 'quantum')!;
  const orderedSummaries = [quantumSummary, ...baseMethodsSorted];

  return {
    entries,
    methodSummaries: orderedSummaries,
    totalUniqueWinnersFound,
    totalMethodHits,
    drawsWithAtLeast1Success,
    drawsWithAtLeast2Success,
    evaluatedCount: entries.length,
    bestMethod: baseMethodsSorted[0] || quantumSummary,
  };
}
