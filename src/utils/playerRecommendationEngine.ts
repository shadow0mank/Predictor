import { Draw, DrawSlot, MethodId } from '../types/lottery';
import { SLOTS_CONFIG } from '../data/seedDraws';
import {
  computeSuccessReport,
  getOrLockDailyPrediction,
  SuccessReportOutput,
} from './dailyPredictionLedger';
import { computeQuantumState, getStrictlyPriorDraws } from './quantumCalibration';
import { buildPairCoOccurrenceMap } from './probability';

export type EngineKey = MethodId | 'quantum';

export interface EngineBilanProfile {
  id: EngineKey;
  name: string;
  shortName: string;
  globalHits: number;
  globalDrawsWithHit: number;
  globalDrawsEvaluated: number;
  globalTwoSure: number;
  globalExactOrder: number;
  slotHits: number;
  slotDrawsWithHit: number;
  slotDrawsEvaluated: number;
  slotHitRatePct: number;
  trustWeight: number;
}

export interface RecommendedNumberDetail {
  num: number;
  rank: number;
  decisionScore: number;
  confidencePct: number;
  endorsingEngines: {
    id: EngineKey;
    shortName: string;
    predictedPos: number;
    engineSlotHitRatePct: number;
    engineGlobalHits: number;
  }[];
  bilanSuccessfulPredictionsCount: number;
  bilanSlotSuccessCount: number;
  quantumAmplitude: number;
  harmonicPhase: number;
  machineTunneling: number;
  reason: string;
}

export interface SlotPlayRecommendation {
  slot: DrawSlot;
  slotTime: string;
  gameName: string;
  cutoffDate: string;
  banker1N: RecommendedNumberDetail;
  twoSure2N: {
    numbers: [number, number];
    coOccurrenceCount: number;
    combinedConfidencePct: number;
    rationale: string;
  };
  trio3N: number[];
  quinte5N: number[];
  rankedCandidates: RecommendedNumberDetail[];
  slotEngineRanking: EngineBilanProfile[];
  topGlobalEngine: EngineBilanProfile;
  topSlotEngine: EngineBilanProfile;
  topValidatedNumbersInBilan: {
    num: number;
    timesSuccessfullyPredicted: number;
    slotTimes: number;
  }[];
  strategicAdvice: string[];
  reportMeta: {
    from: string;
    to: string;
    distinctDays: number;
    evaluatedCount: number;
    totalUniqueWinnersFound: number;
  };
}

export interface DailyFullPlaySheetItem {
  slot: DrawSlot;
  slotTime: string;
  gameName: string;
  banker: number;
  twoSure: [number, number];
  quinte: number[];
  leaderEngineShort: string;
  confidencePct: number;
}

const ENGINE_LABELS: Record<EngineKey, { name: string; shortName: string }> = {
  quantum: { name: 'Synthèse Quantique QUBO (5 Méthodes)', shortName: 'Q · Quantique' },
  method1: { name: 'Méthode 1 · Fréquences & Cas par Cas', shortName: 'M1 · Fréquences' },
  method2: { name: 'Méthode 2 · Facteur Chance Décimal', shortName: 'M2 · Chance' },
  method3: { name: 'Méthode 3 · Rétro-Ingénierie Positionnelle', shortName: 'M3 · Rétro' },
  method4: { name: 'Méthode 4 · Matrices Côte d’Ivoire', shortName: 'M4 · Matrices' },
  method5: { name: 'Méthode 5 · GhanaWeb & Fréquences', shortName: 'M5 · Web & Fréq' },
};

const ALL_ENGINE_KEYS: EngineKey[] = [
  'quantum',
  'method1',
  'method2',
  'method3',
  'method4',
  'method5',
];

function computeSlotEngineProfiles(
  report: SuccessReportOutput,
  slot: DrawSlot
): {
  profiles: Record<EngineKey, EngineBilanProfile>;
  ordered: EngineBilanProfile[];
} {
  const slotEntries = report.entries.filter((e) => e.slot === slot);
  const slotTotal = Math.max(1, slotEntries.length);

  const slotHitsMap: Record<EngineKey, number> = {
    quantum: 0,
    method1: 0,
    method2: 0,
    method3: 0,
    method4: 0,
    method5: 0,
  };
  const slotDrawsWithHitMap: Record<EngineKey, number> = {
    quantum: 0,
    method1: 0,
    method2: 0,
    method3: 0,
    method4: 0,
    method5: 0,
  };

  slotEntries.forEach((entry) => {
    const perEngineThisDraw = new Set<EngineKey>();
    entry.winningMatches.forEach((wm) => {
      wm.foundBy.forEach((hit) => {
        slotHitsMap[hit.methodId]++;
        perEngineThisDraw.add(hit.methodId);
      });
    });
    perEngineThisDraw.forEach((k) => {
      slotDrawsWithHitMap[k]++;
    });
  });

  const maxGlobalHits = Math.max(
    1,
    ...report.methodSummaries.map((m) => m.totalWinningNumbersFound)
  );
  const maxSlotHits = Math.max(1, ...Object.values(slotHitsMap));

  const profiles = {} as Record<EngineKey, EngineBilanProfile>;

  ALL_ENGINE_KEYS.forEach((key) => {
    const summary = report.methodSummaries.find((m) => m.id === key);
    const gHits = summary?.totalWinningNumbersFound || 0;
    const gDrawsWith = summary?.drawsWithAtLeast1Winner || 0;
    const gEval = summary?.drawsEvaluated || Math.max(1, report.evaluatedCount);
    const gTwoSure = summary?.drawsWithAtLeast2Winners || 0;
    const gExact = summary?.exactOrderCount || 0;

    const sHits = slotHitsMap[key];
    const sDrawsWith = slotDrawsWithHitMap[key];
    const sHitRate = Number(((sDrawsWith / slotTotal) * 100).toFixed(1));

    // Combined empirical trust weight learned strictly from the Bilan Succès
    const globalNorm = gHits / maxGlobalHits;
    const slotNorm = sHits / maxSlotHits;
    const twoSureBonus = (gTwoSure / Math.max(1, gEval)) * 0.8;
    const exactBonus = (gExact / Math.max(1, gHits)) * 0.25;
    const trustWeight = Number(
      (0.65 + globalNorm * 0.55 + slotNorm * 0.75 + twoSureBonus + exactBonus).toFixed(3)
    );

    profiles[key] = {
      id: key,
      name: ENGINE_LABELS[key].name,
      shortName: ENGINE_LABELS[key].shortName,
      globalHits: gHits,
      globalDrawsWithHit: gDrawsWith,
      globalDrawsEvaluated: gEval,
      globalTwoSure: gTwoSure,
      globalExactOrder: gExact,
      slotHits: sHits,
      slotDrawsWithHit: sDrawsWith,
      slotDrawsEvaluated: slotEntries.length,
      slotHitRatePct: sHitRate,
      trustWeight,
    };
  });

  const ordered = Object.values(profiles).sort(
    (a, b) =>
      b.slotHits - a.slotHits ||
      b.globalHits - a.globalHits ||
      b.trustWeight - a.trustWeight
  );

  return { profiles, ordered };
}

/**
 * Generates exact numbers to play for a specific slot & date based on the
 * 1+ month Bilan Succès empirical track record + immutable daily predictions + Quantum state.
 */
export function buildPlayerRecommendationFromBilan(
  draws: Draw[],
  periodDays: number,
  targetDate: string,
  slot: DrawSlot,
  slotTime: string,
  gameName: string
): SlotPlayRecommendation {
  const report = computeSuccessReport(draws, periodDays);
  const { profiles, ordered: slotEngineRanking } = computeSlotEngineProfiles(report, slot);

  // Measure which specific numbers [1..90] were actually predicted with success in the Bilan
  const bilanGlobalSuccessByNum = new Map<number, number>();
  const bilanSlotSuccessByNum = new Map<number, number>();

  report.entries.forEach((entry) => {
    entry.winningMatches.forEach((wm) => {
      bilanGlobalSuccessByNum.set(
        wm.num,
        (bilanGlobalSuccessByNum.get(wm.num) || 0) + 1
      );
      if (entry.slot === slot) {
        bilanSlotSuccessByNum.set(
          wm.num,
          (bilanSlotSuccessByNum.get(wm.num) || 0) + 1
        );
      }
    });
  });

  const topValidatedNumbersInBilan = Array.from(bilanGlobalSuccessByNum.entries())
    .map(([num, times]) => ({
      num,
      timesSuccessfullyPredicted: times,
      slotTimes: bilanSlotSuccessByNum.get(num) || 0,
    }))
    .sort(
      (a, b) =>
        b.slotTimes - a.slotTimes ||
        b.timesSuccessfullyPredicted - a.timesSuccessfullyPredicted ||
        a.num - b.num
    )
    .slice(0, 8);

  // Use immutable daily locked prediction (strictly causal: J-1)
  const locked = getOrLockDailyPrediction(draws, targetDate, slot, slotTime, gameName);
  const priorDraws = getStrictlyPriorDraws(draws, targetDate).slice(0, 700);
  const qState = computeQuantumState(priorDraws, slot, targetDate, gameName);
  const pairMap = buildPairCoOccurrenceMap(
    priorDraws.filter((d) => d.slot === slot).slice(0, 200)
  );

  const lockedPicksByEngine: Record<EngineKey, number[]> = {
    quantum: locked.quantumTop5,
    method1: locked.method1,
    method2: locked.method2,
    method3: locked.method3,
    method4: locked.method4,
    method5: locked.method5,
  };

  // Aggregate Bilan-weighted score for every candidate number
  const candidateMap = new Map<
    number,
    {
      rawScore: number;
      endorsingEngines: RecommendedNumberDetail['endorsingEngines'];
    }
  >();

  ALL_ENGINE_KEYS.forEach((engineKey) => {
    const pickList = lockedPicksByEngine[engineKey] || [];
    const profile = profiles[engineKey];
    pickList.forEach((num, idx) => {
      const posFactor = Math.max(0.55, 1.0 - idx * 0.1);
      const entry = candidateMap.get(num) || {
        rawScore: 0,
        endorsingEngines: [],
      };
      entry.rawScore += profile.trustWeight * posFactor * 18;
      entry.endorsingEngines.push({
        id: engineKey,
        shortName: profile.shortName,
        predictedPos: idx + 1,
        engineSlotHitRatePct: profile.slotHitRatePct,
        engineGlobalHits: profile.globalHits,
      });
      candidateMap.set(num, entry);
    });
  });

  // Also check top 3 pure Quantum candidates in case they complement convergence
  qState.topQuantumCandidates.slice(0, 3).forEach((qc) => {
    if (!candidateMap.has(qc.num)) {
      candidateMap.set(qc.num, {
        rawScore: qc.quboField * 12,
        endorsingEngines: [],
      });
    }
  });

  const maxBilanSuccessCount = Math.max(
    1,
    ...Array.from(bilanGlobalSuccessByNum.values())
  );

  const scoredCandidates: Omit<RecommendedNumberDetail, 'rank'>[] = [];
  candidateMap.forEach((data, num) => {
    const bilanHits = bilanGlobalSuccessByNum.get(num) || 0;
    const bilanSlotHits = bilanSlotSuccessByNum.get(num) || 0;
    const qAmp = qState.amplitudes[num] || 0;
    const hPhase = qState.harmonicResonance[num] || 0;
    const mTunnel = qState.machineTunneling[num] || 0;

    // Multi-engine convergence bonus (non-linear boost when multiple Bilan-proven engines agree)
    const count = data.endorsingEngines.length;
    const convergenceBonus = count >= 2 ? Math.pow(count, 1.45) * 9.5 : 0;

    // Proven Bilan resonance bonus
    const bilanResonanceBonus =
      (bilanHits / maxBilanSuccessCount) * 14 + bilanSlotHits * 4.5;

    // Quantum alignment bonus
    const quantumBonus = qAmp * 16 + hPhase * 6 + mTunnel * 6;

    const decisionScore = Number(
      (data.rawScore + convergenceBonus + bilanResonanceBonus + quantumBonus).toFixed(2)
    );

    // Sort endorsing engines by trustWeight descending
    const sortedEngines = [...data.endorsingEngines].sort(
      (a, b) => profiles[b.id].trustWeight - profiles[a.id].trustWeight
    );

    const engineNames = sortedEngines.map((e) => e.shortName).slice(0, 3).join(', ');
    const reasonParts: string[] = [];
    if (sortedEngines.length > 0) {
      reasonParts.push(
        `Validé par ${sortedEngines.length} moteur${sortedEngines.length > 1 ? 's' : ''} (${engineNames})`
      );
    }
    if (bilanHits > 0) {
      reasonParts.push(
        `${bilanHits} succès réel${bilanHits > 1 ? 's' : ''} dans le bilan (${bilanSlotHits} sur ce créneau)`
      );
    }
    if (mTunnel >= 0.45) {
      reasonParts.push('fort signal de transition Machine→Gagnant');
    } else if (hPhase >= 0.65) {
      reasonParts.push('phase harmonique proche du retour');
    }

    scoredCandidates.push({
      num,
      decisionScore,
      confidencePct: 0, // normalized below
      endorsingEngines: sortedEngines,
      bilanSuccessfulPredictionsCount: bilanHits,
      bilanSlotSuccessCount: bilanSlotHits,
      quantumAmplitude: Number((qAmp * 100).toFixed(1)),
      harmonicPhase: Number((hPhase * 100).toFixed(0)),
      machineTunneling: Number((mTunnel * 100).toFixed(0)),
      reason: reasonParts.join(' · ') || 'Signal combinatoire quantique',
    });
  });

  scoredCandidates.sort((a, b) => b.decisionScore - a.decisionScore || a.num - b.num);
  const topScore = Math.max(1, scoredCandidates[0]?.decisionScore || 1);

  const rankedCandidates: RecommendedNumberDetail[] = scoredCandidates
    .slice(0, 8)
    .map((item, idx) => {
      const ratio = item.decisionScore / topScore;
      const conf = Math.min(96, Math.max(54, Math.round(58 + ratio * 36)));
      return {
        ...item,
        rank: idx + 1,
        confidencePct: conf,
      };
    });

  // 1. Exact Banker (1N)
  const banker1N = rankedCandidates[0];

  // 2. Exact Two-Sure Pair (2N) optimizing Bilan Decision Score + Historical Pair Co-occurrence
  const topPoolForPair = rankedCandidates.slice(0, 7);
  let bestPair: [number, number] = [
    rankedCandidates[0]?.num || 14,
    rankedCandidates[1]?.num || 28,
  ];
  let bestPairCoOcc = 0;
  let bestPairObjective = -Infinity;

  for (let i = 0; i < topPoolForPair.length; i++) {
    for (let j = i + 1; j < topPoolForPair.length; j++) {
      const a = topPoolForPair[i];
      const b = topPoolForPair[j];
      const key = a.num < b.num ? `${a.num}-${b.num}` : `${b.num}-${a.num}`;
      const coOcc = pairMap.get(key) || 0;
      // Bonus if the #1 Banker is part of the Two-Sure or if both numbers are endorsed by the top slot engine
      const includesBankerBonus = a.rank === 1 || b.rank === 1 ? 12 : 0;
      const objective =
        a.decisionScore + b.decisionScore + coOcc * 4.5 + includesBankerBonus;
      if (objective > bestPairObjective) {
        bestPairObjective = objective;
        bestPair = [a.num, b.num];
        bestPairCoOcc = coOcc;
      }
    }
  }

  const pairItems = bestPair.map((n) => rankedCandidates.find((r) => r.num === n));
  const combinedConfidencePct = Math.min(
    94,
    Math.round(
      (((pairItems[0]?.confidencePct || 75) + (pairItems[1]?.confidencePct || 72)) / 2)
    )
  );

  const twoSureRationale = `Duo [${bestPair[0]} - ${bestPair[1]}] retenu pour maximiser le Two-Sure (≥ 2 gagnants) : ${bestPairCoOcc} co-occurrence${bestPairCoOcc > 1 ? 's' : ''} directe${bestPairCoOcc > 1 ? 's' : ''} sur la tranche ${slotTime} et pondération prioritaire sur ${slotEngineRanking[0]?.shortName}.`;

  // 3. Trio (3N) & Quinte (5N)
  const trioSet = new Set<number>(bestPair);
  for (const cand of rankedCandidates) {
    if (trioSet.size >= 3) break;
    trioSet.add(cand.num);
  }
  const trio3N = Array.from(trioSet);

  const quinteSet = new Set<number>(trio3N);
  for (const cand of rankedCandidates) {
    if (quinteSet.size >= 5) break;
    quinteSet.add(cand.num);
  }
  const quinte5N = Array.from(quinteSet);

  const topGlobalEngine =
    Object.values(profiles).sort((a, b) => b.globalHits - a.globalHits)[0] ||
    slotEngineRanking[0];
  const topSlotEngine = slotEngineRanking[0];

  // Clear French analytical bullets summarizing why the Bilan recommends these exact numbers
  const strategicAdvice: string[] = [
    `Sur les ${periodDays} derniers jours (${report.evaluatedCount} tirages officiels du ${report.dateRange.from} au ${report.dateRange.to}), ${topGlobalEngine.name} domine le bilan global avec ${topGlobalEngine.globalHits} numéros gagnants trouvés (${topGlobalEngine.globalTwoSure} Two-Sure).`,
    `Spécifiquement sur la tranche ${slotTime} (${gameName}), ${topSlotEngine.name} obtient le meilleur rendement réel avec ${topSlotEngine.slotHits} gagnants trouvés sur ${topSlotEngine.slotDrawsEvaluated} tirages (${topSlotEngine.slotHitRatePct}% de réussite ≥ 1 numéro).`,
    `En pondérant les prédictions figées du ${targetDate} par la fiabilité réelle du bilan et l'état quantique QUBO, le N°${banker1N.num} s'impose comme Banker prioritaire (${banker1N.confidencePct}% de convergence), couplé au Two-Sure [${bestPair[0]} - ${bestPair[1]}].`,
  ];

  return {
    slot,
    slotTime,
    gameName,
    cutoffDate: locked.cutoffDate,
    banker1N,
    twoSure2N: {
      numbers: bestPair,
      coOccurrenceCount: bestPairCoOcc,
      combinedConfidencePct,
      rationale: twoSureRationale,
    },
    trio3N,
    quinte5N,
    rankedCandidates,
    slotEngineRanking,
    topGlobalEngine,
    topSlotEngine,
    topValidatedNumbersInBilan,
    strategicAdvice,
    reportMeta: {
      from: report.dateRange.from,
      to: report.dateRange.to,
      distinctDays: report.distinctDaysCount,
      evaluatedCount: report.evaluatedCount,
      totalUniqueWinnersFound: report.totalUniqueWinnersFound,
    },
  };
}

/**
 * Generates the quick summary sheet of exact plays across all 4 slots of the day.
 */
export function buildDailyFullPlaySheet(
  draws: Draw[],
  periodDays: number,
  targetDate: string
): DailyFullPlaySheetItem[] {
  return SLOTS_CONFIG.map((slotDef) => {
    const officialForDate = draws.find(
      (d) => d.drawDate === targetDate && d.slot === slotDef.slot
    );
    const gameName = officialForDate?.drawName || slotDef.name;
    const rec = buildPlayerRecommendationFromBilan(
      draws,
      periodDays,
      targetDate,
      slotDef.slot,
      slotDef.time,
      gameName
    );
    return {
      slot: slotDef.slot,
      slotTime: slotDef.time,
      gameName,
      banker: rec.banker1N.num,
      twoSure: rec.twoSure2N.numbers,
      quinte: rec.quinte5N,
      leaderEngineShort: rec.topSlotEngine.shortName,
      confidencePct: rec.banker1N.confidencePct,
    };
  });
}
