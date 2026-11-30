import React, { useState, useMemo } from 'react';
import { Draw, DrawSlot } from '../types/lottery';
import { resolveExpectedGameName, SLOTS_CONFIG } from '../data/seedDraws';
import {
  buildDailyFullPlaySheet,
  buildPlayerRecommendationFromBilan,
} from '../utils/playerRecommendationEngine';
import { LotteryBall } from './LotteryBall';
import { CreateTicketModal } from './CreateTicketModal';
import {
  Crosshair,
  Calendar,
  Clock,
  Ticket,
  TrendingUp,
  Award,
  CheckCircle2,
  ArrowRight,
  Lock,
  Layers,
} from 'lucide-react';

interface PlayerAdviceViewProps {
  draws: Draw[];
  onNavigateToBilan?: () => void;
  onNavigateToTickets?: () => void;
}

const PERIOD_CHOICES = [
  { days: 30, label: 'Bilan 1 mois (30j)' },
  { days: 60, label: 'Bilan 2 mois (60j)' },
  { days: 90, label: 'Bilan 3 mois (90j)' },
];

export const PlayerAdviceView: React.FC<PlayerAdviceViewProps> = ({
  draws,
  onNavigateToBilan,
  onNavigateToTickets,
}) => {
  const [selectedDate, setSelectedDate] = useState<string>(() => {
    return new Date().toISOString().split('T')[0];
  });
  const [selectedSlot, setSelectedSlot] = useState<DrawSlot>('morning');
  const [periodDays, setPeriodDays] = useState<number>(30);
  const [ticketSavedToast, setTicketSavedToast] = useState<string | null>(null);

  const [ticketModal, setTicketModal] = useState<{
    isOpen: boolean;
    numbers: number[];
    sourceMethod: string;
    slot: DrawSlot;
    slotTime: string;
    gameName: string;
  } | null>(null);

  const slotDef = useMemo(() => {
    return SLOTS_CONFIG.find((s) => s.slot === selectedSlot) || SLOTS_CONFIG[0];
  }, [selectedSlot]);

  const officialDrawForSelection = useMemo(() => {
    return draws.find(
      (d) =>
        d.drawDate === selectedDate &&
        (d.slot === selectedSlot || d.drawTime.startsWith(slotDef.time.slice(0, 2)))
    );
  }, [draws, selectedDate, selectedSlot, slotDef.time]);

  const targetGameName = useMemo(() => {
    return resolveExpectedGameName(
      selectedDate,
      selectedSlot,
      officialDrawForSelection?.drawName
    );
  }, [selectedDate, selectedSlot, officialDrawForSelection]);

  const recommendation = useMemo(() => {
    return buildPlayerRecommendationFromBilan(
      draws,
      periodDays,
      selectedDate,
      selectedSlot,
      slotDef.time,
      targetGameName
    );
  }, [draws, periodDays, selectedDate, selectedSlot, slotDef.time, targetGameName]);

  const fullPlaySheet = useMemo(() => {
    return buildDailyFullPlaySheet(draws, periodDays, selectedDate);
  }, [draws, periodDays, selectedDate]);

  const officialSet = useMemo(() => {
    return new Set(officialDrawForSelection?.numbers || []);
  }, [officialDrawForSelection]);

  const openTicketModal = (
    numbers: number[],
    label: string,
    slot: DrawSlot = selectedSlot,
    slotTime: string = slotDef.time,
    gameName: string = targetGameName
  ) => {
    setTicketModal({
      isOpen: true,
      numbers,
      sourceMethod: label,
      slot,
      slotTime,
      gameName,
    });
  };

  const handleTicketCreated = () => {
    setTicketSavedToast('Ticket enregistré dans Mes Tickets.');
    setTimeout(() => setTicketSavedToast(null), 3500);
  };

  return (
    <div className="space-y-6 w-full max-w-full overflow-x-hidden min-w-0">
      {/* Control Header */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 sm:p-6 space-y-5">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div className="space-y-1.5">
            <h2 className="text-lg sm:text-xl font-heading font-bold text-slate-900 tracking-tight">
              Décision Joueur · Numéros Précis à Jouer (Analyse du Bilan)
            </h2>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span className="inline-flex items-center gap-1 font-medium text-slate-700">
                <Lock className="w-3.5 h-3.5 text-[#0F3E2E]" />
                <span>Prédiction figée pour le {selectedDate} (Base arrêtée au {recommendation.cutoffDate})</span>
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                Calibré sur {recommendation.reportMeta.evaluatedCount} tirages ({recommendation.reportMeta.distinctDays} jours)
              </span>
              {onNavigateToBilan && (
                <>
                  <span aria-hidden="true">·</span>
                  <button
                    onClick={onNavigateToBilan}
                    className="text-[#0F3E2E] font-semibold hover:underline inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                  >
                    <span>Consulter le Bilan Succès</span>
                    <ArrowRight className="w-3 h-3" />
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Period Analysis Scale Selector */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <span className="text-xs font-medium text-slate-500 whitespace-nowrap">Base d’analyse :</span>
            <div className="inline-flex flex-wrap rounded-lg border border-slate-200 bg-slate-100/80 p-1 gap-0.5">
              {PERIOD_CHOICES.map((p) => (
                <button
                  key={p.days}
                  onClick={() => setPeriodDays(p.days)}
                  className={`px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    periodDays === p.days
                      ? 'bg-white text-[#0F3E2E] font-bold shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Date & Slot Selectors */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-1.5">
            {SLOTS_CONFIG.map((s) => {
              const active = s.slot === selectedSlot;
              return (
                <button
                  key={s.slot}
                  onClick={() => setSelectedSlot(s.slot)}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs rounded-lg border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-[#0F3E2E] text-white border-[#0F3E2E] font-bold'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50 font-medium'
                  }`}
                >
                  <Clock className={`w-3.5 h-3.5 ${active ? 'text-[#FE932C]' : 'text-slate-400'}`} />
                  <span>{s.time} · {s.name.split('/')[0].trim()}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Calendar className="w-4 h-4 text-slate-400" />
            <label htmlFor="advice-date" className="text-xs font-medium text-slate-600 whitespace-nowrap">
              Date du jeu :
            </label>
            <input
              id="advice-date"
              type="date"
              value={selectedDate}
              onChange={(e) => e.target.value && setSelectedDate(e.target.value)}
              className="h-9 px-3 text-xs font-mono border border-slate-300 rounded-md bg-white text-slate-900 focus:outline-hidden focus:border-[#0F3E2E]"
            />
          </div>
        </div>
      </div>

      {ticketSavedToast && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-lg px-4 py-2.5 text-xs text-emerald-900 flex items-center justify-between gap-3">
          <span className="flex items-center gap-2 font-medium">
            <CheckCircle2 className="w-4 h-4 text-emerald-700" />
            <span>{ticketSavedToast}</span>
          </span>
          {onNavigateToTickets && (
            <button
              onClick={onNavigateToTickets}
              className="font-bold text-[#0F3E2E] hover:underline cursor-pointer whitespace-nowrap"
            >
              Ouvrir Mes Tickets →
            </button>
          )}
        </div>
      )}

      {/* Official Verification Strip if this date/slot already ran */}
      {officialDrawForSelection && (
        <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-slate-700">
            <span className="font-heading font-bold text-slate-900">
              Contrôle sur tirage officiel déjà clos ({officialDrawForSelection.drawName} · {officialDrawForSelection.drawDate}) :
            </span>{' '}
            <span className="tabular-nums">
              {recommendation.quinte5N.filter((n) => officialSet.has(n)).length} numéro(s) trouvé(s) dans le Quinté recommandé.
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {officialDrawForSelection.numbers.map((n) => (
              <LotteryBall
                key={n}
                number={n}
                size="sm"
                variant={recommendation.quinte5N.includes(n) ? 'consensus' : 'default'}
              />
            ))}
          </div>
        </div>
      )}

      {/* Primary Focal Card: Exact Numbers to Play */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 sm:p-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div>
            <h3 className="font-heading font-bold text-base sm:text-lg text-slate-900 flex items-center gap-2">
              <Crosshair className="w-5 h-5 text-[#0F3E2E]" />
              <span>
                Numéros Précis à Jouer · {targetGameName} ({slotDef.time})
              </span>
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Sélection issue de la pondération réelle des méthodes gagnantes du bilan sur {periodDays} jours et de l’affûtage quantique QUBO.
            </p>
          </div>
          <span className="text-xs font-mono text-emerald-800 font-semibold whitespace-nowrap tabular-nums">
            Leader créneau : {recommendation.topSlotEngine.shortName} ({recommendation.topSlotEngine.slotHitRatePct}%)
          </span>
        </div>

        {/* 3 Exact Play Formats: Banker (1N), Two-Sure (2N), Quinté (5N) */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {/* 1. Banker 1N */}
          <div className="p-5 rounded-lg bg-emerald-50/50 border border-emerald-200/80 flex flex-col justify-between space-y-4">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-heading font-bold text-[#0F3E2E] uppercase tracking-wide">
                  1. Banker Précis (1N · Base)
                </span>
                <span className="font-mono text-xs font-bold text-[#0F3E2E] tabular-nums">
                  {recommendation.banker1N.confidencePct}% indice
                </span>
              </div>

              <div className="flex items-center gap-4">
                <LotteryBall
                  number={recommendation.banker1N.num}
                  size="lg"
                  variant={officialSet.has(recommendation.banker1N.num) ? 'consensus' : 'emerald'}
                />
                <div className="min-w-0 space-y-1">
                  <div className="font-heading font-extrabold text-xl text-slate-900 font-mono tabular-nums">
                    N° {recommendation.banker1N.num}
                  </div>
                  <div className="text-xs text-slate-600 leading-snug">
                    {recommendation.banker1N.reason}
                  </div>
                </div>
              </div>
            </div>

            <button
              onClick={() =>
                openTicketModal(
                  [recommendation.banker1N.num],
                  `Conseil Bilan · Banker 1N (${periodDays}j)`
                )
              }
              className="w-full py-2.5 px-4 bg-[#0F3E2E] hover:bg-[#0A291E] text-white text-xs font-bold rounded-md transition-colors flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
            >
              <Ticket className="w-3.5 h-3.5 text-[#FE932C]" />
              <span>Jouer ce Banker (1N)</span>
            </button>
          </div>

          {/* 2. Two-Sure 2N */}
          <div className="p-5 rounded-lg bg-amber-50/40 border border-amber-200/80 flex flex-col justify-between space-y-4">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-heading font-bold text-amber-900 uppercase tracking-wide">
                  2. Two-Sure Précis (2N)
                </span>
                <span className="font-mono text-xs font-bold text-amber-800 tabular-nums">
                  {recommendation.twoSure2N.combinedConfidencePct}% indice
                </span>
              </div>

              <div className="flex items-center gap-3">
                {recommendation.twoSure2N.numbers.map((num) => (
                  <LotteryBall
                    key={num}
                    number={num}
                    size="lg"
                    variant={officialSet.has(num) ? 'consensus' : 'hot'}
                  />
                ))}
                <div className="font-heading font-extrabold text-lg text-slate-900 font-mono tabular-nums pl-1">
                  {recommendation.twoSure2N.numbers.join(' - ')}
                </div>
              </div>

              <p className="text-xs text-slate-600 leading-snug">
                {recommendation.twoSure2N.rationale}
              </p>
            </div>

            <button
              onClick={() =>
                openTicketModal(
                  recommendation.twoSure2N.numbers,
                  `Conseil Bilan · Two-Sure 2N (${periodDays}j)`
                )
              }
              className="w-full py-2.5 px-4 bg-[#FE932C] hover:bg-[#e68020] text-slate-950 text-xs font-extrabold rounded-md transition-colors flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
            >
              <Ticket className="w-3.5 h-3.5" />
              <span>Jouer ce Two-Sure (2N)</span>
            </button>
          </div>

          {/* 3. Trio 3N & Quinté 5N */}
          <div className="p-5 rounded-lg bg-slate-50/80 border border-slate-200 flex flex-col justify-between space-y-4">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-heading font-bold text-slate-800 uppercase tracking-wide">
                  3. Sélection Élargie (3N &amp; 5N)
                </span>
                <span className="font-mono text-[11px] text-slate-500">
                  Permutation / Couverture
                </span>
              </div>

              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-700 whitespace-nowrap">
                    Trio 3N :
                  </span>
                  <div className="flex items-center gap-1.5">
                    {recommendation.trio3N.map((num) => (
                      <LotteryBall
                        key={num}
                        number={num}
                        size="sm"
                        variant={officialSet.has(num) ? 'consensus' : 'emerald'}
                      />
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200/70">
                  <span className="text-xs font-semibold text-slate-700 whitespace-nowrap">
                    Quinté 5N :
                  </span>
                  <div className="flex items-center gap-1.5">
                    {recommendation.quinte5N.map((num) => (
                      <LotteryBall
                        key={num}
                        number={num}
                        size="sm"
                        variant={officialSet.has(num) ? 'consensus' : 'default'}
                      />
                    ))}
                  </div>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() =>
                  openTicketModal(
                    recommendation.trio3N,
                    `Conseil Bilan · Trio 3N (${periodDays}j)`
                  )
                }
                className="py-2.5 px-3 bg-white hover:bg-slate-100 text-slate-900 border border-slate-300 text-xs font-bold rounded-md transition-colors cursor-pointer whitespace-nowrap"
              >
                Jouer Trio (3N)
              </button>
              <button
                onClick={() =>
                  openTicketModal(
                    recommendation.quinte5N,
                    `Conseil Bilan · Quinté 5N (${periodDays}j)`
                  )
                }
                className="py-2.5 px-3 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-md transition-colors cursor-pointer whitespace-nowrap"
              >
                Jouer Quinté (5N)
              </button>
            </div>
          </div>
        </div>

        {/* Strategic Analysis Bullets */}
        <div className="pt-4 border-t border-slate-100 space-y-2">
          <div className="text-xs font-heading font-bold text-slate-800 flex items-center gap-1.5">
            <TrendingUp className="w-4 h-4 text-[#0F3E2E]" />
            <span>Synthèse Analytique Extraite du Bilan ({periodDays} derniers jours)</span>
          </div>
          <ul className="space-y-1.5 text-xs text-slate-600 leading-relaxed">
            {recommendation.strategicAdvice.map((line, i) => (
              <li key={i} className="flex items-start gap-2">
                <span className="font-mono font-bold text-[#0F3E2E] mt-0.5">{i + 1}.</span>
                <span>{line}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* Candidate Scoring Table & Slot Engine Reliability */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Ranked Candidates Table (7 cols) */}
        <div className="xl:col-span-7 bg-white border border-slate-200 rounded-lg p-5 sm:p-6 space-y-4">
          <div className="border-b border-slate-100 pb-3">
            <h3 className="font-heading font-bold text-base text-slate-900 flex items-center gap-2">
              <Layers className="w-4 h-4 text-[#0F3E2E]" />
              <span>Classement des Numéros Retenus &amp; Preuves du Bilan</span>
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Justification chiffrée de chaque numéro candidat selon le taux de réussite réel de ses méthodes dans le bilan.
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 font-heading font-semibold">
                  <th className="py-2 pr-2">Rang</th>
                  <th className="py-2 px-2">Numéro</th>
                  <th className="py-2 px-2 text-right">Indice</th>
                  <th className="py-2 px-2 text-right">Succès Bilan</th>
                  <th className="py-2 pl-3">Méthodes Validantes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {recommendation.rankedCandidates.map((cand) => (
                  <tr key={cand.num} className="hover:bg-slate-50/70">
                    <td className="py-2.5 pr-2 font-mono font-bold text-slate-500 tabular-nums">
                      #{cand.rank}
                    </td>
                    <td className="py-2.5 px-2">
                      <LotteryBall
                        number={cand.num}
                        size="sm"
                        variant={
                          cand.rank === 1
                            ? 'emerald'
                            : cand.rank <= 3
                            ? 'hot'
                            : 'default'
                        }
                      />
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono font-bold text-slate-900 tabular-nums">
                      {cand.confidencePct}%
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono tabular-nums text-emerald-800 font-semibold">
                      {cand.bilanSuccessfulPredictionsCount}×
                      <span className="text-slate-400 font-normal">
                        {' '}({cand.bilanSlotSuccessCount} ici)
                      </span>
                    </td>
                    <td className="py-2.5 pl-3 text-slate-700">
                      {cand.endorsingEngines.length > 0 ? (
                        <div className="flex flex-wrap gap-x-2.5 gap-y-0.5">
                          {cand.endorsingEngines.map((e) => (
                            <span key={e.id} className="whitespace-nowrap text-[11px]">
                              <strong className="text-slate-900">{e.shortName}</strong>{' '}
                              <span className="font-mono text-slate-500">P{e.predictedPos}</span>
                            </span>
                          ))}
                        </div>
                      ) : (
                        <span className="text-slate-500">État Quantique QUBO</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Slot Method Reliability & Top Proven Winners (5 cols) */}
        <div className="xl:col-span-5 bg-white border border-slate-200 rounded-lg p-5 sm:p-6 space-y-5">
          <div className="border-b border-slate-100 pb-3">
            <h3 className="font-heading font-bold text-base text-slate-900 flex items-center gap-2">
              <Award className="w-4 h-4 text-[#0F3E2E]" />
              <span>Fiabilité par Méthode ({slotDef.time})</span>
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Poids décisionnel attribué à chaque moteur selon ses victoires réelles sur les {periodDays} derniers jours.
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 font-heading font-semibold">
                  <th className="py-2 pr-2">Moteur</th>
                  <th className="py-2 px-2 text-right">Gagnants ({slotDef.time})</th>
                  <th className="py-2 px-2 text-right">Taux ≥1</th>
                  <th className="py-2 pl-2 text-right">Poids</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {recommendation.slotEngineRanking.map((eng) => (
                  <tr key={eng.id}>
                    <td className="py-2 pr-2 font-medium text-slate-800">
                      {eng.shortName}
                    </td>
                    <td className="py-2 px-2 text-right font-mono tabular-nums font-bold text-[#0F3E2E]">
                      {eng.slotHits}
                    </td>
                    <td className="py-2 px-2 text-right font-mono tabular-nums text-slate-700">
                      {eng.slotHitRatePct}%
                    </td>
                    <td className="py-2 pl-2 text-right font-mono tabular-nums text-slate-900 font-semibold">
                      ×{eng.trustWeight.toFixed(2)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="pt-3 border-t border-slate-100 space-y-2">
            <div className="text-xs font-heading font-semibold text-slate-800">
              Numéros les plus souvent validés gagnants dans le Bilan ({periodDays}j)
            </div>
            <div className="flex flex-wrap items-center gap-3">
              {recommendation.topValidatedNumbersInBilan.slice(0, 6).map((item) => (
                <div key={item.num} className="inline-flex items-center gap-1.5 text-xs">
                  <LotteryBall number={item.num} size="sm" variant="default" />
                  <span className="font-mono text-[11px] text-slate-600 tabular-nums">
                    {item.timesSuccessfullyPredicted}×
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Full Day Play Sheet Across All 4 Time Slots */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 sm:p-6 space-y-4">
        <div className="border-b border-slate-100 pb-3">
          <h3 className="font-heading font-bold text-base text-slate-900">
            Feuille de Route Complète de la Journée ({selectedDate})
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Numéros précis à jouer sur chacun des 4 grands créneaux horaires Lonaci, verrouillés pour la journée.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500 font-heading font-semibold">
                <th className="py-2.5 pr-4">Créneau &amp; Jeu</th>
                <th className="py-2.5 px-3">Banker (1N)</th>
                <th className="py-2.5 px-3">Two-Sure (2N)</th>
                <th className="py-2.5 px-3">Quinté (5N)</th>
                <th className="py-2.5 px-3">Méthode Leader</th>
                <th className="py-2.5 pl-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {fullPlaySheet.map((row) => (
                <tr
                  key={row.slot}
                  className={row.slot === selectedSlot ? 'bg-emerald-50/35' : 'hover:bg-slate-50/60'}
                >
                  <td className="py-3 pr-4">
                    <div className="font-heading font-bold text-slate-900">{row.gameName}</div>
                    <div className="text-[11px] font-mono text-slate-500 tabular-nums">
                      {row.slotTime} · Indice {row.confidencePct}%
                    </div>
                  </td>
                  <td className="py-3 px-3">
                    <LotteryBall number={row.banker} size="sm" variant="emerald" />
                  </td>
                  <td className="py-3 px-3">
                    <div className="flex items-center gap-1.5">
                      {row.twoSure.map((n) => (
                        <LotteryBall key={n} number={n} size="sm" variant="hot" />
                      ))}
                    </div>
                  </td>
                  <td className="py-3 px-3 font-mono font-semibold text-slate-800 tabular-nums whitespace-nowrap">
                    {row.quinte.join(' - ')}
                  </td>
                  <td className="py-3 px-3 text-slate-700 font-medium whitespace-nowrap">
                    {row.leaderEngineShort}
                  </td>
                  <td className="py-3 pl-3 text-right">
                    <button
                      onClick={() =>
                        openTicketModal(
                          row.twoSure,
                          `Feuille Bilan · ${row.slotTime}`,
                          row.slot,
                          row.slotTime,
                          row.gameName
                        )
                      }
                      className="px-3 py-1.5 text-xs font-semibold text-[#0F3E2E] bg-emerald-50 hover:bg-emerald-100 rounded border border-emerald-200 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      Jouer Two-Sure
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create Ticket Modal */}
      {ticketModal && (
        <CreateTicketModal
          key={`${ticketModal.slot}-${ticketModal.numbers.join('-')}-${ticketModal.sourceMethod}`}
          isOpen={ticketModal.isOpen}
          onClose={() => setTicketModal(null)}
          initialNumbers={ticketModal.numbers}
          initialSlot={ticketModal.slot}
          initialSlotTime={ticketModal.slotTime}
          initialGameName={ticketModal.gameName}
          initialDate={selectedDate}
          sourceMethodName={ticketModal.sourceMethod}
          onTicketCreated={handleTicketCreated}
        />
      )}
    </div>
  );
};
