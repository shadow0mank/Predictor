import { Draw, DrawSlot, MethodId } from '../types/lottery';
import { resolveExpectedGameName, SLOTS_CONFIG } from '../data/seedDraws';
import {
  computeSuccessReport,
  getOrLockDailyPrediction,
  SuccessReportOutput,
} from './dailyPredictionLedger';
import { computeQuantumState, getStrictlyPriorDraws } from './quantumCalibration';
import { buildPairCoOccurrenceMap, computeEwmaFrequencies } from './probability';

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
  slot: DrawSlot,
  slotTime: string
): {
  profiles: Record<EngineKey, EngineBilanProfile>;
  ordered: EngineBilanProfile[];
} {
  const hourPrefix = slotTime.slice(0, 2);
  const exactHourEntries = report.entries.filter(
    (e) => e.drawTime && e.drawTime.startsWith(hourPrefix)
  );
  const slotEntries =
    exactHourEntries.length >= 8
      ? exactHourEntries
      : report.entries.filter((e) => e.slot === slot);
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
  const slotTwoSureMap: Record<EngineKey, number> = {
    quantum: 0,
    method1: 0,
    method2: 0,
    method3: 0,
    method4: 0,
    method5: 0,
  };

  slotEntries.forEach((entry) => {
    const perEngineCount: Record<EngineKey, number> = {
      quantum: 0,
      method1: 0,
      method2: 0,
      method3: 0,
      method4: 0,
      method5: 0,
    };
    entry.winningMatches.forEach((wm) => {
      wm.foundBy.forEach((hit) => {
        slotHitsMap[hit.methodId]++;
        perEngineCount[hit.methodId]++;
      });
    });
    ALL_ENGINE_KEYS.forEach((k) => {
      if (perEngineCount[k] >= 1) slotDrawsWithHitMap[k]++;
      if (perEngineCount[k] >= 2) slotTwoSureMap[k]++;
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
    const sTwoSure = slotTwoSureMap[key];
    const sHitRate = Number(((sDrawsWith / slotTotal) * 100).toFixed(1));

    // Combined empirical trust weight learned strictly from the Bilan Succès (hour-first!)
    const globalNorm = gHits / maxGlobalHits;
    const slotNorm = sHits / maxSlotHits;
    const hourTwoSureBonus = (sTwoSure / slotTotal) * 1.4;
    const globalTwoSureBonus = (gTwoSure / Math.max(1, gEval)) * 0.5;
    const exactBonus = (gExact / Math.max(1, gHits)) * 0.2;
    const trustWeight = Number(
      (0.55 + globalNorm * 0.35 + slotNorm * 1.05 + hourTwoSureBonus + globalTwoSureBonus + exactBonus).toFixed(3)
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
      b.trustWeight - a.trustWeight ||
      b.globalHits - a.globalHits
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
  const resolvedGameName = resolveExpectedGameName(targetDate, slot, gameName);
  const report = computeSuccessReport(draws, periodDays);
  const { profiles, ordered: slotEngineRanking } = computeSlotEngineProfiles(report, slot, slotTime);

  // Measure which specific numbers [1..90] were actually predicted with success in the Bilan (for display context only)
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
  const locked = getOrLockDailyPrediction(draws, targetDate, slot, slotTime, resolvedGameName);
  const priorDraws = getStrictlyPriorDraws(draws, targetDate).slice(0, 700);
  const qState = computeQuantumState(priorDraws, slot, targetDate, resolvedGameName);
  const hourPrefix = slotTime.slice(0, 2);
  const exactHourDraws = priorDraws.filter((d) => d.drawTime && d.drawTime.startsWith(hourPrefix));
  const activeHourDraws =
    exactHourDraws.length >= 15 ? exactHourDraws : priorDraws.filter((d) => d.slot === slot);
  const gameDraws = priorDraws.filter(
    (d) =>
      d.drawName &&
      (d.drawName.toUpperCase().includes(resolvedGameName.toUpperCase()) ||
        resolvedGameName.toUpperCase().includes(d.drawName.toUpperCase()))
  );
  const activeGameDraws = gameDraws.length >= 8 ? gameDraws : activeHourDraws;

  const hourEwma = computeEwmaFrequencies(activeHourDraws, 42, 200);
  const gameEwma = computeEwmaFrequencies(activeGameDraws, 35, 160);
  const immediateWinSet = new Set<number>(priorDraws[0]?.numbers || []);
  const pairMap = buildPairCoOccurrenceMap(activeHourDraws.slice(0, 200));

  const lockedPicksByEngine: Record<EngineKey, number[]> = {
    quantum: locked.quantumTop5,
    method1: locked.method1,
    method2: locked.method2,
    method3: locked.method3,
    method4: locked.method4,
    method5: locked.method5,
  };

  // Aggregate Bilan-weighted score for every candidate number (NO stale past-hit lock-in bias!)
  const candidateMap = new Map<
    number,
    {
      rawScore: number;
      endorsingEngines: RecommendedNumberDetail['endorsingEngines'];
    }
  >();

  ALL_ENGINE_KEYS.forEach((engineKey) => {
    const pickList = Array.from(new Set(lockedPicksByEngine[engineKey] || []));
    const profile = profiles[engineKey];
    pickList.forEach((num, idx) => {
      const posFactor = Math.max(0.55, 1.0 - idx * 0.11);
      const entry = candidateMap.get(num) || {
        rawScore: 0,
        endorsingEngines: [],
      };
      entry.rawScore += profile.trustWeight * posFactor * 16;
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

  // Also check top 3 pure Quantum candidates
  qState.topQuantumCandidates.slice(0, 3).forEach((qc) => {
    if (!candidateMap.has(qc.num)) {
      candidateMap.set(qc.num, {
        rawScore: qc.quboField * 14,
        endorsingEngines: [],
      });
    }
  });

  const scoredCandidates: Omit<RecommendedNumberDetail, 'rank'>[] = [];
  candidateMap.forEach((data, num) => {
    const bilanHits = bilanGlobalSuccessByNum.get(num) || 0;
    const bilanSlotHits = bilanSlotSuccessByNum.get(num) || 0;
    const qAmp = qState.amplitudes[num] || 0;
    const hPhase = qState.harmonicResonance[num] || 0;
    const mTunnel = qState.machineTunneling[num] || 0;

    // Balanced multi-engine convergence (capped so 3 cloned EWMA methods can't crowd out M4/M5 breakthroughs)
    const count = data.endorsingEngines.length;
    const convergenceBonus = count >= 2 ? Math.min(26, Math.pow(count, 1.15) * 5.2) : 0;

    // Fresh causal momentum for THIS exact draw hour & game (no static past-month lock-in)
    const freshMomentBonus =
      (hourEwma[num] || 0) * 7.5 +
      (gameEwma[num] || 0) * 6.5 +
      (immediateWinSet.has(num) ? 3.5 : 0);

    // Light bonus if this number sits at rank #1 of either of the top 2 hour-leader engines
    const top2Leaders = new Set(slotEngineRanking.slice(0, 2).map((e) => e.id));
    const leaderAnchorBonus = data.endorsingEngines.some(
      (e) => e.predictedPos === 1 && top2Leaders.has(e.id)
    )
      ? 6.5
      : 0;

    // Quantum alignment bonus
    const quantumBonus = qAmp * 12 + hPhase * 3 + mTunnel * 4;

    const decisionScore = Number(
      (data.rawScore + convergenceBonus + freshMomentBonus + leaderAnchorBonus + quantumBonus).toFixed(2)
    );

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
        `${bilanHits} succès bilan (${bilanSlotHits} sur ce créneau)`
      );
    }
    if (mTunnel >= 0.45) {
      reasonParts.push('fort signal Machine→Gagnant');
    } else if (hPhase >= 0.65) {
      reasonParts.push('phase harmonique active');
    }

    scoredCandidates.push({
      num,
      decisionScore,
      confidencePct: 0,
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
    .slice(0, 10)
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

  // 2. Exact Two-Sure Pair (2N) using normalized historical co-occurrence on the top 6 candidates
  const topPoolForPair = rankedCandidates.slice(0, 6);
  let maxPoolCo = 1;
  for (let i = 0; i < topPoolForPair.length; i++) {
    for (let j = i + 1; j < topPoolForPair.length; j++) {
      const a = topPoolForPair[i].num;
      const b = topPoolForPair[j].num;
      const key = a < b ? `${a}-${b}` : `${b}-${a}`;
      const co = pairMap.get(key) || 0;
      if (co > maxPoolCo) maxPoolCo = co;
    }
  }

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
      const coNorm = coOcc / maxPoolCo;
      const includesBankerBonus = a.rank === 1 || b.rank === 1 ? 8 : 0;
      const objective =
        a.decisionScore + b.decisionScore + coNorm * 14 + includesBankerBonus;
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

  // 3. Trio (3N) & Diversity-Preserving Quinté (5N)
  const trioSet = new Set<number>(bestPair);
  for (const cand of rankedCandidates) {
    if (trioSet.size >= 3) break;
    trioSet.add(cand.num);
  }
  const trio3N = Array.from(trioSet);

  // Guarantee Quinte 5N includes Trio + #1 pick of the top hour-leader engines if not already covered
  const quinteSet = new Set<number>(trio3N);
  for (const eng of slotEngineRanking.slice(0, 3)) {
    if (quinteSet.size >= 5) break;
    const leadPick = lockedPicksByEngine[eng.id]?.[0];
    if (leadPick && leadPick >= 1 && leadPick <= 90) {
      quinteSet.add(leadPick);
    }
  }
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
      (d) =>
        d.drawDate === targetDate &&
        (d.slot === slotDef.slot || d.drawTime.startsWith(slotDef.time.slice(0, 2)))
    );
    const gameName = resolveExpectedGameName(
      targetDate,
      slotDef.slot,
      officialForDate?.drawName
    );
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
