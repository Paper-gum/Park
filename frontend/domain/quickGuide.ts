import { isKoreaHoliday, isWeekendDay, formatNumber } from './calendar.ts';
import { CAPACITY, findParkingZone, GATES, matchVenue, type GateInfo, type ParkingZone } from './constants.ts';
import {
  buildArrivalPlan,
  buildDeparturePlan,
  classifyCongestion,
  evaluateDelayedDepartureFee,
  findPeakPoint,
  remainingSpots,
  type CongestionStatus,
  type HourlyChartPoint,
  type ShortTermTrend,
} from './congestion.ts';
import {
  estimateOlympicParkSmallFee,
  recommendTransferLots,
  type TransferCorridor,
  type TransferLotRecommendation,
  type TransferParkingDataset,
} from './transferParking.ts';

export type QuickWhenMode = 'now' | 'upcoming';

const MONGCHON_ZONE_IDS = new Set(['P1A', 'P7', 'SOMA', 'GREEN']);

export interface QuickDecisionInput {
  readonly mode: QuickWhenMode;
  readonly zoneId: string;
  readonly corridor: TransferCorridor;
  readonly stayHours?: number;
  readonly passengers?: number;
  readonly includeSubwayFare?: boolean;
  // 'now' mode inputs
  readonly liveCars: number | null;
  readonly liveStatus?: 'loading' | 'live' | 'error';
  readonly shortTermTrend: ShortTermTrend | null;
  readonly currentHour: number;
  readonly today: string;
  readonly hasTodayEvent?: boolean;
  // 'upcoming' mode inputs
  readonly visitDate: string;
  readonly hasEvent: boolean;
  readonly startHour: number;
  readonly endHour: number;
  readonly chart: readonly HourlyChartPoint[];
  // transfer dataset
  readonly transferDataset: TransferParkingDataset | null;
}

export interface ArrivalChoiceComparison {
  readonly oneHourBefore: {
    readonly time: string;
    readonly cars: number;
    readonly available: number;
    readonly badge: CongestionStatus;
    readonly stayHours: number;
    readonly parkingFee: number;
  };
  readonly threeHoursBefore: {
    readonly time: string;
    readonly cars: number;
    readonly available: number;
    readonly badge: CongestionStatus;
    readonly stayHours: number;
    readonly parkingFee: number;
    readonly fewerCarsVsOneHour: number;
    readonly moreSpotsVsOneHour: number;
    readonly extraFeeVsOneHour: number;
    readonly alreadyCappedAtExit: boolean;
  };
  readonly transfer: {
    readonly lotName: string;
    readonly capacity: number;
    readonly routeLabel: string;
    readonly flowLabel: string;
    readonly discountCondition: string;
    readonly transitDiscountApplied: boolean;
    readonly parkingFee: number;
    readonly subwayFare: number;
    readonly totalCost: number;
    readonly totalSavingsVsPark: number;
    readonly passengers: number;
  } | null;
}

export interface QuickDecisionSummary {
  readonly zone: ParkingZone;
  readonly gate: GateInfo;
  readonly statusBadge: CongestionStatus | null;
  readonly availableSpots: number | null;
  readonly threeGateLiveSpots: number | null;
  readonly isSeparateLiveZone: boolean;
  readonly spotContextLabel: string;
  readonly capacityNote: string;
  readonly isCrowded: boolean;
  readonly verdictHeadline: string;
  readonly verdictSub: string;
  readonly parkRoute: {
    readonly primaryTitle: string;
    readonly walkNote: string;
    readonly backupNote: string;
    readonly highlightBackup: boolean;
    readonly navQuery: string;
  };
  readonly topTransfer: TransferLotRecommendation | null;
  readonly choiceComparison: ArrivalChoiceComparison | null;
  readonly feeSummary: {
    readonly stayHours: number;
    readonly smallRegularFee: number;
    readonly smallDiscountFee: number;
    readonly delayedExitFreeTip: string | null;
  };
}

function buildNavQueryForZone(zone: ParkingZone, gate: GateInfo): string {
  if (zone.id === 'SOMA') return '소마미술관 주차장';
  if (zone.id === 'GREEN') return '올림픽공원 남4문 주차장';
  return `올림픽공원 ${gate.name} 주차장`;
}

export function buildQuickDecision(input: QuickDecisionInput): QuickDecisionSummary {
  const zone = findParkingZone(input.zoneId);
  const gate = GATES[zone.gateIndex];
  const stayHours = Math.max(2, Math.min(8, Math.round(input.stayHours ?? 4)));
  const preferMongchon = MONGCHON_ZONE_IDS.has(zone.id);

  let statusBadge: CongestionStatus | null = null;
  let availableSpots: number | null = null;
  const threeGateLiveSpots =
    input.liveCars !== null ? remainingSpots(input.liveCars, CAPACITY.liveThreeGates) : null;
  const isSeparateLiveZone = input.mode === 'now' && !gate.inLiveSum;
  let spotContextLabel = '지금 남은 자리';
  let capacityNote = `실시간 동2·남2·북2문 ${formatNumber(CAPACITY.liveThreeGates)}면 기준 (공원 전체 ${formatNumber(CAPACITY.parkTotal)}면 중)`;
  let verdictSub = '';
  let delayedExitFreeTip: string | null = null;
  let targetHourForTransfer = input.currentHour;
  let targetDateForTransfer = input.today;

  const isTodayHolidayOrWeekend = isKoreaHoliday(input.today) || isWeekendDay(input.today);

  if (input.mode === 'now') {
    if (isSeparateLiveZone) {
      spotContextLabel = `${gate.name} · ${zone.code} 실시간 현황`;
      capacityNote =
        threeGateLiveSpots !== null
          ? `참고: 동2·남2·북2문 합계는 지금 ${formatNumber(threeGateLiveSpots)}자리 남음`
          : '동2·남2·북2문 합계와 별도로 운영되는 주차장';
      verdictSub =
        zone.id === 'SOMA'
          ? '공식 실시간 API는 동2·남2·북2문(2,200면)만 합산해요. 남3문 소마미술관 지상·지하 주차장은 별도 운영되며, 유료 관람객(5천원↑)은 1시간 할인이 가능해요.'
          : '공식 실시간 API는 동2·남2·북2문(2,200면)만 합산해요. 남4문 그린존(지도앱 P8)은 별도 운영되며 요금은 공원 공통(소형 10분당 600원)이에요.';
    } else {
      if (input.liveCars !== null) {
        availableSpots = threeGateLiveSpots;
        statusBadge = classifyCongestion(input.liveCars, CAPACITY.liveThreeGates);
      }
      const isWeekdayOfficeBusy =
        !isTodayHolidayOrWeekend &&
        !input.hasTodayEvent &&
        input.currentHour >= 9 &&
        input.currentHour <= 16 &&
        (statusBadge?.ratio ?? 0) >= 80;

      if (isWeekdayOfficeBusy) {
        const trendTail = input.shortTermTrend ? ` (${input.shortTermTrend.summary})` : '';
        verdictSub = `오늘 예정된 대형 공연은 없어요. 평일 낮(09~16시)엔 입주기관·주5일 월주차(P1A·P2)·체육시설 차량으로 원래 2,000대 안팎이 차며 16~18시 퇴근길에 크게 빠집니다.${trendTail}`;
      } else if (input.liveCars === null && input.liveStatus === 'error') {
        verdictSub =
          '실시간 주차 서버 연결이 지연되고 있어요. 아래 구역별 진입문·예측 그래프·주변 환승 대안은 바로 확인하실 수 있습니다.';
      } else {
        verdictSub = input.shortTermTrend
          ? input.shortTermTrend.summary
          : '실시간 주차 API(20초 주기) 집계 기준이에요.';
      }
    }
  } else {
    targetDateForTransfer = input.visitDate;
    capacityNote = `공원 전체 ${formatNumber(CAPACITY.parkTotal)}면 기준 (실시간 API는 3개문 2,200면)`;
    const validWindow = input.startHour < input.endHour;
    const arrivalPlan =
      input.hasEvent && validWindow ? buildArrivalPlan(input.chart, input.visitDate, input.startHour, 0) : { options: [], best: null };
    const departurePlan =
      input.hasEvent && validWindow ? buildDeparturePlan(input.chart, input.endHour) : { options: [], best: null };
    const visitPeak =
      input.hasEvent && validWindow
        ? findPeakPoint(input.chart, { startHour: Math.max(0, input.startHour - 3), endHour: Math.min(23, input.endHour + 2) })
        : findPeakPoint(input.chart);

    if (input.hasEvent && arrivalPlan.best) {
      availableSpots = arrivalPlan.best.available;
      statusBadge = classifyCongestion(arrivalPlan.best.cars, CAPACITY.parkTotal);
      spotContextLabel = `추천 도착(${arrivalPlan.best.time}) 예상 남은 자리`;
      targetHourForTransfer = Number(arrivalPlan.best.time.slice(0, 2));
      const peakText =
        visitPeak && visitPeak.available !== null
          ? ` · 최대 혼잡(${visitPeak.time}) 약 ${formatNumber(visitPeak.available)}자리 남음`
          : '';
      verdictSub = `공연 ${arrivalPlan.best.offset}시간 전(${arrivalPlan.best.time}) 입차 추천${peakText}`;
    } else if (visitPeak && visitPeak.cars !== null && visitPeak.available !== null) {
      availableSpots = visitPeak.available;
      statusBadge = classifyCongestion(visitPeak.cars, CAPACITY.parkTotal);
      spotContextLabel = `피크 시간(${visitPeak.time}) 예상 남은 자리`;
      targetHourForTransfer = visitPeak.hour;
      verdictSub = `선택한 날짜 중 가장 붐비는 ${visitPeak.time} 기준 추정치예요.`;
    } else {
      spotContextLabel = '예상 남은 자리';
      verdictSub = '과거 관측 데이터를 불러오면 시간대별 예상 여유를 계산해요.';
    }

    if (
      input.hasEvent &&
      arrivalPlan.best &&
      departurePlan.options.length >= 2 &&
      departurePlan.best &&
      departurePlan.best.offset > 0
    ) {
      const feeImpact = evaluateDelayedDepartureFee({
        date: input.visitDate,
        entryTime: arrivalPlan.best.time,
        immediateOption: departurePlan.options[0],
        delayedOption: departurePlan.best,
        vehicle: 'small',
        halfDiscount: false,
      });
      if (feeImpact?.alreadyCapped) {
        delayedExitFreeTip = `${feeImpact.entryTime} 입차 시 일 최대요금(20,000원) 도달 → 종료 후 쉬다 ${feeImpact.delayedTime}에 나가도 추가 주차비 0원`;
      }
    }
  }

  // In 'upcoming' mode, also check if the concert peak itself hits >= 80% even if 3h-early arrival is moderate
  const peakPointInUpcoming =
    input.mode === 'upcoming' && input.hasEvent
      ? findPeakPoint(input.chart, { startHour: Math.max(0, input.startHour - 2), endHour: Math.min(23, input.endHour + 1) })
      : null;
  const peakStatus =
    peakPointInUpcoming && peakPointInUpcoming.cars !== null
      ? classifyCongestion(peakPointInUpcoming.cars, CAPACITY.parkTotal)
      : null;

  const effectiveRatio = isSeparateLiveZone ? 0 : Math.max(statusBadge?.ratio ?? 0, peakStatus?.ratio ?? 0);
  const isCrowded = !isSeparateLiveZone && effectiveRatio >= 80;

  let verdictHeadline: string;
  if (isSeparateLiveZone) {
    verdictHeadline =
      zone.id === 'SOMA'
        ? '남3문(소마미술관)은 3개문 합계에 포함되지 않는 별도 구역이에요 — 공연장 쪽보다 한적해요'
        : '남4문(그린존·P8)은 3개문 합계에 포함되지 않는 별도 구역이에요 — 평화의 광장 접근에 편해요';
  } else if (!statusBadge) {
    verdictHeadline = `${gate.name} 진입 → ${zone.code} 구역(${zone.walkNote.split(' · ')[0]}) 경로를 확인하세요`;
  } else if (isCrowded) {
    if (zone.isGeneralVisit) {
      verdictHeadline = `공원 주요 출입문은 붐비지만(${effectiveRatio}%), ${gate.name}·${zone.code} 구역은 공연장과 떨어져 비교적 여유 있어요`;
    } else if (input.mode === 'upcoming' && statusBadge.ratio < 80 && peakStatus && peakStatus.ratio >= 80) {
      verdictHeadline = `공연 직전엔 혼잡(${peakStatus.ratio}%)해져요 — 일찍 ${gate.name}(${zone.code})으로 오거나 환승 주차를 추천해요`;
    } else {
      verdictHeadline = `${gate.name} · ${zone.code} 구역이 매우 혼잡해요(${effectiveRatio}%) — 우회 진입문이나 환승 주차를 권해요`;
    }
  } else {
    verdictHeadline = `${gate.name}으로 진입해 ${zone.code} 주차장(${zone.walkNote.split(' · ')[0]})에 바로 대시는 걸 추천해요`;
  }

  const passengers = Math.max(1, Math.min(4, Math.round(input.passengers ?? 1)));
  const includeSubwayFare = input.includeSubwayFare ?? true;
  const venueMatch = matchVenue(zone.plannerVenue);
  const backupNote = venueMatch && !zone.isGeneralVisit ? venueMatch.alternate : zone.backup;

  const isWeekendOrHoliday = isKoreaHoliday(targetDateForTransfer) || isWeekendDay(targetDateForTransfer);
  const transferRecs = input.transferDataset
    ? recommendTransferLots({
        dataset: input.transferDataset,
        isWeekendOrHoliday,
        targetHour: targetHourForTransfer,
        visitMinutes: stayHours * 60,
        applyTransitDiscount: true,
        preferMongchon,
        corridor: input.corridor,
        includeSubwayFare,
        passengers,
      })
    : [];

  const smallRegularFee = estimateOlympicParkSmallFee(stayHours * 60);
  const smallDiscountFee = Math.round(smallRegularFee * 0.5);
  const topTransfer = transferRecs[0] ?? null;

  let choiceComparison: ArrivalChoiceComparison | null = null;
  if (input.mode === 'upcoming' && input.hasEvent && input.startHour < input.endHour && input.chart.length > 0) {
    const arrivalPlan = buildArrivalPlan(input.chart, input.visitDate, input.startHour, 0);
    const oneHourOpt =
      arrivalPlan.options.find(item => item.offset === 1) ??
      arrivalPlan.options[arrivalPlan.options.length - 1] ??
      null;
    const threeHourOpt =
      arrivalPlan.options.find(item => item.offset === 3) ??
      arrivalPlan.options[0] ??
      null;

    if (oneHourOpt && threeHourOpt) {
      const oneHourStayHours = Math.max(1, input.endHour - (input.startHour - oneHourOpt.offset));
      const threeHourStayHours = Math.max(1, input.endHour - (input.startHour - threeHourOpt.offset));
      const oneHourFee = estimateOlympicParkSmallFee(oneHourStayHours * 60);
      const threeHourFee = estimateOlympicParkSmallFee(threeHourStayHours * 60);
      const departurePlan = buildDeparturePlan(input.chart, input.endHour);
      const exitFeeImpact =
        departurePlan.options.length >= 2 && departurePlan.best && departurePlan.best.offset > 0
          ? evaluateDelayedDepartureFee({
              date: input.visitDate,
              entryTime: threeHourOpt.time,
              immediateOption: departurePlan.options[0],
              delayedOption: departurePlan.best,
              vehicle: 'small',
              halfDiscount: false,
            })
          : null;

      choiceComparison = {
        oneHourBefore: {
          time: oneHourOpt.time,
          cars: oneHourOpt.cars,
          available: oneHourOpt.available,
          badge: classifyCongestion(oneHourOpt.cars, CAPACITY.parkTotal),
          stayHours: oneHourStayHours,
          parkingFee: oneHourFee,
        },
        threeHoursBefore: {
          time: threeHourOpt.time,
          cars: threeHourOpt.cars,
          available: threeHourOpt.available,
          badge: classifyCongestion(threeHourOpt.cars, CAPACITY.parkTotal),
          stayHours: threeHourStayHours,
          parkingFee: threeHourFee,
          fewerCarsVsOneHour: Math.max(0, oneHourOpt.cars - threeHourOpt.cars),
          moreSpotsVsOneHour: Math.max(0, threeHourOpt.available - oneHourOpt.available),
          extraFeeVsOneHour: Math.max(0, threeHourFee - oneHourFee),
          alreadyCappedAtExit: Boolean(exitFeeImpact?.alreadyCapped) || threeHourFee >= 20_000,
        },
        transfer: topTransfer
          ? {
              lotName: topTransfer.lot.name,
              capacity: topTransfer.lot.capacity,
              routeLabel: `${topTransfer.route.station} ${topTransfer.route.stops}정거장 (${topTransfer.route.rideMinutes}분)`,
              flowLabel: topTransfer.flow.label,
              discountCondition: topTransfer.meta.transitDiscountEligible
                ? '하차 30분 내 동일 교통카드 환승 50% 할인'
                : '1급지 공영주차장(환승할인 제외)',
              transitDiscountApplied: topTransfer.fee.discountApplied,
              parkingFee: topTransfer.fee.finalFee,
              subwayFare: topTransfer.subwayFare,
              totalCost: topTransfer.totalCost,
              totalSavingsVsPark: topTransfer.totalSavingsVsPark,
              passengers: topTransfer.passengers,
            }
          : null,
      };
    }
  }

  return {
    zone,
    gate,
    statusBadge,
    availableSpots,
    threeGateLiveSpots,
    isSeparateLiveZone,
    spotContextLabel,
    capacityNote,
    isCrowded,
    verdictHeadline,
    verdictSub,
    parkRoute: {
      primaryTitle: `${gate.name} 진입 → ${zone.code}`,
      walkNote: zone.walkNote,
      backupNote,
      highlightBackup: isCrowded && !zone.isGeneralVisit,
      navQuery: buildNavQueryForZone(zone, gate),
    },
    topTransfer,
    choiceComparison,
    feeSummary: {
      stayHours,
      smallRegularFee,
      smallDiscountFee,
      delayedExitFreeTip,
    },
  };
}
