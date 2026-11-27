import React, { useState, useMemo } from 'react';
import { Draw, MethodId } from '../types/lottery';
import {
  computeSuccessReport,
  getAllLockedSnapshots,
} from '../utils/dailyPredictionLedger';
import { LotteryBall } from './LotteryBall';
import {
  Award,
  CheckCircle2,
  Lock,
  Search,
  Target,
  TrendingUp,
  ArrowRight,
  SlidersHorizontal,
  Calendar,
} from 'lucide-react';

interface SuccessReportViewProps {
  draws: Draw[];
  onNavigateToPredictions?: () => void;
  onNavigateToAdvice?: () => void;
}

const PERIOD_OPTIONS: { days: number; label: string }[] = [
  { days: 30, label: '1 mois (30j)' },
  { days: 60, label: '2 mois (60j)' },
  { days: 90, label: '3 mois (90j)' },
  { days: 180, label: '6 mois (180j)' },
];

export const SuccessReportView: React.FC<SuccessReportViewProps> = ({
  draws,
  onNavigateToPredictions,
  onNavigateToAdvice,
}) => {
  const [periodDays, setPeriodDays] = useState<number>(30);
  const [monthFilter, setMonthFilter] = useState<string>('all');
  const [gameFilter, setGameFilter] = useState<string>('all');
  const [methodFilter, setMethodFilter] = useState<'all' | MethodId | 'quantum'>('all');
  const [hitFilter, setHitFilter] = useState<'hits1' | 'hits2' | 'all'>('hits1');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [visibleLimit, setVisibleLimit] = useState<number>(40);

  const report = useMemo(() => {
    return computeSuccessReport(draws, periodDays);
  }, [draws, periodDays]);

  const lockedSnapshots = useMemo(() => {
    return getAllLockedSnapshots();
  }, [draws]);

  const reconciledSnapshots = useMemo(() => {
    return lockedSnapshots.slice(0, 8).map((snap) => {
      const official = draws.find(
        (d) => d.drawDate === snap.targetDate && d.slot === snap.slot
      );
      return {
        snap,
        official,
      };
    });
  }, [lockedSnapshots, draws]);

  const handlePeriodChange = (days: number) => {
    setPeriodDays(days);
    setMonthFilter('all');
    setVisibleLimit(40);
  };

  // Filter entries for the detailed attribution ledger (Game + Winning Numbers + Finding Methods)
  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toUpperCase();

    return report.entries.filter((entry) => {
      if (monthFilter !== 'all' && !entry.drawDate.startsWith(monthFilter)) {
        return false;
      }

      if (gameFilter !== 'all' && entry.drawName.trim().toUpperCase() !== gameFilter) {
        return false;
      }

      const matchesForMethod =
        methodFilter === 'all'
          ? entry.winningMatches
          : entry.winningMatches.filter((wm) =>
              wm.foundBy.some((hit) => hit.methodId === methodFilter)
            );

      const hitCountForFilter = matchesForMethod.length;

      if (hitFilter === 'hits1' && hitCountForFilter < 1) return false;
      if (hitFilter === 'hits2' && hitCountForFilter < 2) return false;

      if (q) {
        const asNum = parseInt(q, 10);
        const matchesNum =
          !isNaN(asNum) &&
          asNum >= 1 &&
          asNum <= 90 &&
          (entry.officialNumbers.includes(asNum) ||
            entry.winningMatches.some((wm) => wm.num === asNum));
        const matchesText =
          entry.drawDate.includes(q) ||
          entry.drawName.toUpperCase().includes(q) ||
          entry.winningMatches.some((wm) =>
            wm.foundBy.some((f) => f.shortName.toUpperCase().includes(q))
          );

        if (!matchesNum && !matchesText) return false;
      }

      return true;
    });
  }, [report.entries, monthFilter, gameFilter, methodFilter, hitFilter, searchQuery]);

  const visibleEntries = useMemo(() => {
    return filteredEntries.slice(0, visibleLimit);
  }, [filteredEntries, visibleLimit]);

  const hitRateAtLeast1 =
    report.evaluatedCount > 0
      ? ((report.drawsWithAtLeast1Success / report.evaluatedCount) * 100).toFixed(1)
      : '0.0';

  return (
    <div className="space-y-6 w-full max-w-full overflow-x-hidden min-w-0">
      {/* Header & Scale Selector (1 Month+) */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 sm:p-6 space-y-5">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div className="space-y-1.5">
            <h2 className="text-lg sm:text-xl font-heading font-bold text-slate-900 tracking-tight">
              Bilan des Succès · Jeux, Numéros Prédits &amp; Méthodes (Échelle 1 Mois+)
            </h2>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span className="inline-flex items-center gap-1 font-medium text-slate-700">
                <Calendar className="w-3.5 h-3.5 text-[#0F3E2E]" />
                <span className="font-mono tabular-nums">
                  Du {report.dateRange.from} au {report.dateRange.to}
                </span>
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{report.distinctDaysCount} jours</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{report.evaluatedCount} tirages vérifiés</span>
              <span aria-hidden="true">·</span>
              <span>Prédictions figées par journée (optimisation reportée à J+1)</span>
            </div>
          </div>

          {/* Scale Selector: 1 month, 2 months, 3 months, 6 months */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <span className="text-xs font-medium text-slate-500 whitespace-nowrap">Échelle du bilan :</span>
            <div className="inline-flex flex-wrap rounded-lg border border-slate-200 bg-slate-100/80 p-1 gap-0.5">
              {PERIOD_OPTIONS.map((opt) => (
                <button
                  key={opt.days}
                  onClick={() => handlePeriodChange(opt.days)}
                  className={`px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    periodDays === opt.days
                      ? 'bg-white text-[#0F3E2E] font-bold shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            {onNavigateToAdvice && (
              <button
                onClick={onNavigateToAdvice}
                className="px-3.5 py-2 bg-[#0F3E2E] hover:bg-[#0A291E] text-white text-xs font-bold rounded-lg transition-colors inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
              >
                <span>Numéros précis à jouer</span>
                <ArrowRight className="w-3.5 h-3.5 text-[#FE932C]" />
              </button>
            )}
          </div>
        </div>

        {/* 4-Column KPI Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="p-4 rounded-lg bg-slate-50/80 space-y-1">
            <div className="text-xs text-slate-500 font-medium">Numéros gagnants trouvés</div>
            <div className="text-2xl font-heading font-bold text-[#0F3E2E] tabular-nums font-mono">
              {report.totalUniqueWinnersFound}
            </div>
            <div className="text-[11px] text-slate-500 tabular-nums">
              {report.totalMethodHits} détections cumulées toutes méthodes
            </div>
          </div>

          <div className="p-4 rounded-lg bg-slate-50/80 space-y-1">
            <div className="text-xs text-slate-500 font-medium">Tirages avec succès (≥ 1)</div>
            <div className="text-2xl font-heading font-bold text-slate-900 tabular-nums font-mono">
              {report.drawsWithAtLeast1Success} / {report.evaluatedCount}
            </div>
            <div className="text-[11px] text-emerald-700 font-medium tabular-nums">
              {hitRateAtLeast1}% des tirages · {report.drawsWithAtLeast2Success} tirages à ≥ 2 gagnants
            </div>
          </div>

          <div className="p-4 rounded-lg bg-slate-50/80 space-y-1">
            <div className="text-xs text-slate-500 font-medium">Méthode Leader sur la période</div>
            <div className="text-base font-heading font-bold text-slate-900 truncate" title={report.bestMethod.name}>
              {report.bestMethod.shortName}
            </div>
            <div className="text-[11px] text-slate-600 tabular-nums font-mono">
              {report.bestMethod.totalWinningNumbersFound} gagnants exacts · {report.bestMethod.drawsWithAtLeast2Winners} Two-Sure+
            </div>
          </div>

          <div className="p-4 rounded-lg bg-slate-50/80 space-y-1">
            <div className="text-xs text-slate-500 font-medium">Couverture &amp; Verrouillages</div>
            <div className="text-2xl font-heading font-bold text-slate-900 tabular-nums font-mono">
              {report.distinctDaysCount} j
            </div>
            <div className="text-[11px] text-slate-500 tabular-nums">
              {lockedSnapshots.length} créneau(x) figé(s) · {report.availableGames.length} jeux suivis
            </div>
          </div>
        </div>

        {/* Monthly Breakdown Strip (Interactive Month Filter) */}
        {report.monthlyBreakdown.length > 0 && (
          <div className="pt-2 border-t border-slate-100 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-heading font-semibold text-slate-700">
                Récapitulatif Mensuel sur la Période (cliquez sur un mois pour filtrer le bilan)
              </span>
              {monthFilter !== 'all' && (
                <button
                  onClick={() => {
                    setMonthFilter('all');
                    setVisibleLimit(40);
                  }}
                  className="text-xs font-semibold text-[#0F3E2E] hover:underline cursor-pointer whitespace-nowrap shrink-0"
                >
                  Afficher tous les mois
                </button>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {report.monthlyBreakdown.map((mb) => {
                const isSelected = monthFilter === mb.monthKey;
                const successPct =
                  mb.drawsEvaluated > 0
                    ? ((mb.drawsWithSuccess / mb.drawsEvaluated) * 100).toFixed(0)
                    : '0';
                return (
                  <button
                    key={mb.monthKey}
                    onClick={() => {
                      setMonthFilter(isSelected ? 'all' : mb.monthKey);
                      setVisibleLimit(40);
                    }}
                    className={`text-left p-3.5 rounded-lg border transition-colors cursor-pointer space-y-1 ${
                      isSelected
                        ? 'bg-emerald-50/70 border-[#0F3E2E] ring-1 ring-[#0F3E2E]/20'
                        : 'bg-white border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-heading font-bold text-xs text-slate-900">
                        {mb.monthLabel}
                      </span>
                      <span className="font-mono text-xs font-bold text-[#0F3E2E] tabular-nums">
                        {mb.uniqueWinnersFound} gagnants
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 tabular-nums">
                      {mb.drawsWithSuccess}/{mb.drawsEvaluated} tirages réussis ({successPct}%) · {mb.topMethodShortName}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Method-by-Method Attribution Summary Table */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div>
            <h3 className="font-heading font-bold text-base text-slate-900 flex items-center gap-2">
              <Award className="w-4 h-4 text-[#0F3E2E]" />
              <span>Synthèse par Méthode sur {periodDays} Jours</span>
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Nombre total de numéros gagnants officiels trouvés par chaque méthode et pondération adaptative transmise au lendemain.
            </p>
          </div>
          <span className="text-xs text-slate-500 font-mono tabular-nums whitespace-nowrap">
            {report.evaluatedCount} tirages · {report.distinctDaysCount} jours
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500 font-heading font-semibold">
                <th className="py-2.5 pr-4">Méthode / Moteur</th>
                <th className="py-2.5 px-3 text-right">Gagnants Trouvés</th>
                <th className="py-2.5 px-3 text-right">Tirages ≥ 1</th>
                <th className="py-2.5 px-3 text-right">Two-Sure (≥ 2)</th>
                <th className="py-2.5 px-3 text-right">Ordre Exact</th>
                <th className="py-2.5 px-3 text-right">Poids J+1</th>
                <th className="py-2.5 pl-4">Derniers Numéros Gagnants Prédits</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {report.methodSummaries.map((ms) => {
                const isQuantum = ms.id === 'quantum';
                const isBest = ms.id === report.bestMethod.id;
                return (
                  <tr
                    key={ms.id}
                    className={`hover:bg-slate-50/80 transition-colors ${
                      isQuantum ? 'bg-emerald-50/30' : ''
                    }`}
                  >
                    <td className="py-3 pr-4">
                      <div className="font-heading font-semibold text-slate-900">
                        {ms.name}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {ms.shortName}
                        {isBest && ' · Leader Individuel'}
                        {isQuantum && ' · Couplage QUBO'}
                      </div>
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums font-bold text-[#0F3E2E] text-sm">
                      {ms.totalWinningNumbersFound}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">
                      {ms.drawsWithAtLeast1Winner} / {ms.drawsEvaluated}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">
                      {ms.drawsWithAtLeast2Winners}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-amber-700 font-semibold">
                      {ms.exactOrderCount}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-800 font-semibold">
                      ×{ms.adaptiveWeightForTomorrow.toFixed(2)}
                    </td>
                    <td className="py-3 pl-4">
                      {ms.recentWinningNumbers.length > 0 ? (
                        <div className="flex flex-wrap items-center gap-1.5">
                          {ms.recentWinningNumbers.slice(0, 5).map((hit, hIdx) => (
                            <div
                              key={`${hit.drawDate}-${hit.num}-${hIdx}`}
                              className="inline-flex items-center gap-1 pr-2 text-[11px] font-mono text-slate-700"
                              title={`${hit.drawName} (${hit.drawDate}) · Prédit P${hit.predictedPos} → Sorti P${hit.realPos}`}
                            >
                              <LotteryBall
                                number={hit.num}
                                size="sm"
                                variant={hit.isExactOrder ? 'consensus' : 'emerald'}
                              />
                              <span className="text-[10px] text-slate-500">
                                {hit.drawName.slice(0, 6)} · {hit.drawDate.slice(5)}
                              </span>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <span className="text-slate-400">Aucun sur la période</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Live Daily Frozen Snapshots Section */}
      {reconciledSnapshots.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-lg p-5 sm:p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h3 className="font-heading font-bold text-base text-slate-900 flex items-center gap-2">
                <Lock className="w-4 h-4 text-[#0F3E2E]" />
                <span>Prédictions Journalières Verrouillées (Registre Fixe)</span>
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Prédictions figées pour leur journée respective ; aucun tirage du jour même ne modifie ces chiffres.
              </p>
            </div>
            {onNavigateToPredictions && (
              <button
                onClick={onNavigateToPredictions}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F3E2E] hover:text-[#0A291E] cursor-pointer whitespace-nowrap shrink-0"
              >
                <span>Voir l'Espace Prédictions</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="divide-y divide-slate-100">
            {reconciledSnapshots.map(({ snap, official }) => {
              const officialSet = new Set(official?.numbers || []);
              const methodRows: { label: string; nums: number[] }[] = [
                { label: 'Quantique', nums: snap.quantumTop5 },
                { label: 'M1 Fréq', nums: snap.method1 },
                { label: 'M2 Chance', nums: snap.method2 },
                { label: 'M3 Rétro', nums: snap.method3 },
                { label: 'M4 Matrices', nums: snap.method4 },
                { label: 'M5 Web', nums: snap.method5 },
              ];

              return (
                <div key={snap.key} className="py-3.5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex flex-wrap items-center gap-2 text-slate-600">
                      <span className="font-heading font-bold text-slate-900">
                        {snap.gameName}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{snap.targetDate}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{snap.slotTime}</span>
                      <span aria-hidden="true">·</span>
                      <span>Base arrêtée au {snap.cutoffDate}</span>
                    </div>
                    <div className="text-xs font-medium">
                      {official ? (
                        <span className="text-emerald-700 flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Tirage officiel ({official.drawName}) : {official.numbers.join(' - ')}</span>
                        </span>
                      ) : (
                        <span className="text-amber-700">En attente du tirage officiel</span>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-xs font-mono">
                    {methodRows.map((mr) => {
                      const hits = official
                        ? mr.nums.filter((n) => officialSet.has(n))
                        : [];
                      return (
                        <div
                          key={mr.label}
                          className="flex items-center justify-between gap-2 py-1.5 px-2.5 bg-slate-50/70 rounded"
                        >
                          <span className="font-sans font-semibold text-slate-700 whitespace-nowrap">
                            {mr.label}
                          </span>
                          <div className="flex items-center gap-1">
                            {mr.nums.map((n) => {
                              const isHit = officialSet.has(n);
                              return (
                                <span
                                  key={n}
                                  className={`w-6 h-6 rounded-full inline-flex items-center justify-center text-[11px] font-bold tabular-nums ${
                                    isHit
                                      ? 'bg-[#0F3E2E] text-white'
                                      : 'bg-white text-slate-700 border border-slate-200'
                                  }`}
                                >
                                  {n}
                                </span>
                              );
                            })}
                          </div>
                          {official && (
                            <span className="text-[11px] font-bold text-emerald-700 tabular-nums">
                              {hits.length}
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Detailed Game-by-Game Attribution Table (Jeu · Numéros Prédits · Méthodes) */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 sm:p-6 space-y-5">
        <div className="flex flex-col gap-4 border-b border-slate-100 pb-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="font-heading font-bold text-base text-slate-900 flex items-center gap-2">
                <Target className="w-4 h-4 text-[#0F3E2E]" />
                <span>Bilan Détaillé : Jeu · Numéro(s) Gagnant(s) Prédits · Méthode(s)</span>
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Chaque ligne affiche le jeu concerné, les numéros gagnants officiels correctement prédits et la ou les méthodes exactes qui les ont trouvés ({filteredEntries.length} tirage{filteredEntries.length > 1 ? 's' : ''} affiché{filteredEntries.length > 1 ? 's' : ''}).
              </p>
            </div>
          </div>

          {/* Search & Multi-Filters */}
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setVisibleLimit(40);
                }}
                placeholder="Numéro, jeu ou date..."
                className="h-8 pl-8 pr-3 text-xs border border-slate-300 rounded-md bg-white text-slate-800 focus:outline-hidden focus:border-[#0F3E2E] w-44 sm:w-48"
              />
            </div>

            <select
              value={monthFilter}
              onChange={(e) => {
                setMonthFilter(e.target.value);
                setVisibleLimit(40);
              }}
              className="h-8 px-2.5 text-xs border border-slate-300 rounded-md bg-white text-slate-800 focus:outline-hidden focus:border-[#0F3E2E]"
              aria-label="Filtrer par mois"
            >
              <option value="all">Tous les mois ({report.availableMonths.length})</option>
              {report.availableMonths.map((m) => (
                <option key={m.key} value={m.key}>
                  {m.label}
                </option>
              ))}
            </select>

            <select
              value={gameFilter}
              onChange={(e) => {
                setGameFilter(e.target.value);
                setVisibleLimit(40);
              }}
              className="h-8 px-2.5 text-xs border border-slate-300 rounded-md bg-white text-slate-800 focus:outline-hidden focus:border-[#0F3E2E]"
              aria-label="Filtrer par jeu"
            >
              <option value="all">Tous les jeux ({report.availableGames.length})</option>
              {report.availableGames.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>

            <select
              value={methodFilter}
              onChange={(e) => {
                setMethodFilter(e.target.value as any);
                setVisibleLimit(40);
              }}
              className="h-8 px-2.5 text-xs border border-slate-300 rounded-md bg-white text-slate-800 focus:outline-hidden focus:border-[#0F3E2E]"
              aria-label="Filtrer par méthode"
            >
              <option value="all">Toutes les méthodes</option>
              <option value="quantum">Synthèse Quantique QUBO</option>
              <option value="method1">M1 · Fréquences &amp; Cas par Cas</option>
              <option value="method2">M2 · Facteur Chance Décimal</option>
              <option value="method3">M3 · Rétro-Ingénierie</option>
              <option value="method4">M4 · Matrices Côte d'Ivoire</option>
              <option value="method5">M5 · GhanaWeb &amp; Fréquences</option>
            </select>

            <div className="inline-flex rounded-md border border-slate-200 bg-slate-100/80 p-0.5">
              <button
                onClick={() => {
                  setHitFilter('hits1');
                  setVisibleLimit(40);
                }}
                className={`px-2.5 py-1 text-xs rounded font-medium cursor-pointer whitespace-nowrap shrink-0 ${
                  hitFilter === 'hits1'
                    ? 'bg-white text-slate-900 font-semibold shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                ≥ 1 succès
              </button>
              <button
                onClick={() => {
                  setHitFilter('hits2');
                  setVisibleLimit(40);
                }}
                className={`px-2.5 py-1 text-xs rounded font-medium cursor-pointer whitespace-nowrap shrink-0 ${
                  hitFilter === 'hits2'
                    ? 'bg-white text-slate-900 font-semibold shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                ≥ 2 (Two-Sure)
              </button>
              <button
                onClick={() => {
                  setHitFilter('all');
                  setVisibleLimit(40);
                }}
                className={`px-2.5 py-1 text-xs rounded font-medium cursor-pointer whitespace-nowrap shrink-0 ${
                  hitFilter === 'all'
                    ? 'bg-white text-slate-900 font-semibold shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Tous
              </button>
            </div>
          </div>
        </div>

        {visibleEntries.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-500 space-y-2">
            <SlidersHorizontal className="w-5 h-5 text-slate-400 mx-auto" />
            <p>Aucun tirage ne correspond à ces critères de filtrage.</p>
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {visibleEntries.map((entry) => {
              const matchedNumsSet = new Set(entry.winningMatches.map((wm) => wm.num));
              const visibleMatches =
                methodFilter === 'all'
                  ? entry.winningMatches
                  : entry.winningMatches.filter((wm) =>
                      wm.foundBy.some((f) => f.methodId === methodFilter)
                    );

              return (
                <div key={entry.drawId} className="py-4 space-y-3">
                  {/* Top Row: Game Name, Date, Time & Official Winning Balls */}
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span className="font-heading font-bold text-sm text-slate-900">
                        {entry.drawName}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums text-slate-700 font-medium">
                        {entry.drawDate}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{entry.drawTime}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        Base figée au {entry.cutoffDate}
                        {entry.isFrozenSnapshot ? ' (Verrouillé)' : ''}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="text-[11px] text-slate-500 font-medium whitespace-nowrap">
                        Tirage officiel :
                      </span>
                      <div className="flex items-center gap-1.5">
                        {entry.officialNumbers.map((num) => (
                          <LotteryBall
                            key={num}
                            number={num}
                            size="sm"
                            variant={matchedNumsSet.has(num) ? 'consensus' : 'default'}
                          />
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Winning Numbers Predicted & Methods That Found Them */}
                  {visibleMatches.length > 0 ? (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                      {visibleMatches.map((wm) => (
                        <div
                          key={wm.num}
                          className="p-3 bg-emerald-50/40 rounded-lg flex items-start gap-3"
                        >
                          <LotteryBall number={wm.num} size="md" variant="emerald" />
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-heading font-bold text-slate-900">
                                N° {wm.num} prédit (Sorti P{wm.realPos})
                              </span>
                              <span className="text-[11px] font-mono text-emerald-800 font-semibold whitespace-nowrap">
                                {wm.foundBy.length} méthode{wm.foundBy.length > 1 ? 's' : ''}
                              </span>
                            </div>
                            <div className="space-y-0.5 text-[11px] text-slate-700">
                              {wm.foundBy.map((hit) => (
                                <div
                                  key={`${hit.methodId}-${hit.predictedPos}`}
                                  className="flex items-center justify-between gap-2"
                                >
                                  <span className="font-semibold text-slate-800 truncate">
                                    {hit.shortName}
                                  </span>
                                  <span className="font-mono text-[10px] text-slate-500 whitespace-nowrap shrink-0 tabular-nums">
                                    Prédit P{hit.predictedPos}
                                    {hit.isExactOrder ? ' · Ordre Exact' : ''}
                                  </span>
                                </div>
                              ))}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="text-xs text-slate-500">
                      Aucun numéro gagnant trouvé sur ce tirage pour le filtre sélectionné.
                    </div>
                  )}

                  {/* Inter-Day Optimization Note */}
                  <div className="flex items-center gap-2 text-[11px] text-slate-500 pt-0.5">
                    <TrendingUp className="w-3.5 h-3.5 text-[#0F3E2E] shrink-0" />
                    <span>{entry.nextDayOptimizationSummary}</span>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Pagination Footer for Long Horizons */}
        {filteredEntries.length > visibleLimit && (
          <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-slate-500 tabular-nums">
              Affichage de {visibleEntries.length} sur {filteredEntries.length} tirages correspondants
            </span>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setVisibleLimit((prev) => prev + 40)}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#0F3E2E] hover:bg-[#0A291E] rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                Afficher 40 tirages suivants
              </button>
              <button
                onClick={() => setVisibleLimit(filteredEntries.length)}
                className="px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                Tout afficher ({filteredEntries.length})
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
