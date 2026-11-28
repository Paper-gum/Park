export interface FieldValidationRow {
  readonly hour: number;
  readonly hourLabel: string;
  readonly phase: string;
  readonly liveAvgCars: number;
  readonly liveRatioPct: number;
  readonly predictedParkCars: number;
  readonly predictedRatioPct: number;
  readonly samples: number;
}

export interface FieldValidationSnapshot {
  readonly date: string;
  readonly eventTitle: string;
  readonly sampleWindow: string;
  readonly totalSamples: number;
  readonly latestSample: {
    readonly time: string;
    readonly liveCars: number;
    readonly liveRatioPct?: number;
  };
  readonly rows: readonly FieldValidationRow[];
  readonly trendSummary: string;
  readonly levelSummary: string;
  readonly exitSummary: string;
}

export const DYNAMIC_DUO_FIELD_VALIDATION: FieldValidationSnapshot = Object.freeze({
  date: '2026-11-28',
  eventTitle: '2026 다이나믹 듀오 단독 콘서트 (올림픽홀 · 당일 3개 공연 합산)',
  sampleWindow: '10:29~23:10 (총 76건) (14~19시 미수집)',
  totalSamples: 76,
  latestSample: Object.freeze({
    time: '23:10',
    liveCars: 1042,
    liveRatioPct: 47,
  }),
  rows: Object.freeze([
    Object.freeze({ hour: 10, hourLabel: '10시대', phase: '오전', liveAvgCars: 1890, liveRatioPct: 86, predictedParkCars: 1676, predictedRatioPct: 60, samples: 7 }),
    Object.freeze({ hour: 11, hourLabel: '11시대', phase: '오전', liveAvgCars: 1873, liveRatioPct: 85, predictedParkCars: 1723, predictedRatioPct: 62, samples: 12 }),
    Object.freeze({ hour: 12, hourLabel: '12시대', phase: '낮', liveAvgCars: 1802, liveRatioPct: 82, predictedParkCars: 1706, predictedRatioPct: 61, samples: 12 }),
    Object.freeze({ hour: 13, hourLabel: '13시대', phase: '낮', liveAvgCars: 1826, liveRatioPct: 83, predictedParkCars: 1865, predictedRatioPct: 67, samples: 12 }),
    Object.freeze({ hour: 20, hourLabel: '20시대', phase: '출차', liveAvgCars: 2458, liveRatioPct: 112, predictedParkCars: 1522, predictedRatioPct: 54, samples: 6 }),
    Object.freeze({ hour: 21, hourLabel: '21시대', phase: '출차', liveAvgCars: 1564, liveRatioPct: 71, predictedParkCars: 512, predictedRatioPct: 18, samples: 12 }),
    Object.freeze({ hour: 22, hourLabel: '22시대', phase: '출차', liveAvgCars: 1065, liveRatioPct: 48, predictedParkCars: 421, predictedRatioPct: 15, samples: 12 }),
    Object.freeze({ hour: 23, hourLabel: '23시대', phase: '출차', liveAvgCars: 1042, liveRatioPct: 47, predictedParkCars: 372, predictedRatioPct: 13, samples: 3 }),
  ]),
  trendSummary:
    '10~13시 3구간 중 2구간 방향 일치(11→12시 감소·12→13시 반등; 10→11시는 실측 1,890→1,873 vs 예측 1,676→1,723으로 반대)',
  levelSummary:
    '분모가 달라(3개문 2,200면 vs 전체 2,800면) 단순 차감 없이 병행 표기 · 10~13시 실측 82~86%가 전체 예측(60~67%)을 웃돌아 과소예측(합산 16,200명 입력 반영 · 재현율 58.1% 한계와 동일 방향, 당일 실시간 병행 표기 필요 사례 · 최고 20:34 2,627대(기준 면수 초과))',
  exitSummary:
    '출차 구간(방향 일치·규모 과소예측): 20시대 2,458대(6회 평균·기준 면수 초과) → 23시대 1,042대(3회 평균·47%, -1,416대) vs 예측 19시 1,949 → 20시 1,522 → 21시 512대 (11월 표본 6일 한계·3공연 출차 지연 추정)',
});
