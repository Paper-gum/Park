export const SOURCES = Object.freeze({
  competition: 'https://www.ksponco.or.kr/board.es?act=view&bid=0001&list_no=85684&mid=a50301000000',
  live: 'https://www.ksponco.or.kr/pubData/64?mid=a10106000000',
  parkingCapacity: 'https://www.ksponco.or.kr/online/main/parking.do',
  history: 'https://www.data.go.kr/data/15164822/openapi.do',
  events: 'https://www.ksponco.or.kr/olympicpark/eventInfo/eventInfoListText?mid=a20301010200',
  parking: 'https://www.ksponco.or.kr/olympicpark/parkingInfo?mid=a20111000000',
  parkHours: 'https://www.ksponco.or.kr/olympicpark/menu.es?mid=a20101000000',
  map: 'https://www.ksponco.or.kr/olympicpark/map?mid=a20102000000',
  fees: 'https://www.ksponco.or.kr/olympicpark/board.es?act=view&bid=0045&list_no=84077&mid=a20601000000',
  weather: 'https://open-meteo.com/en/docs',
  seoulParking: 'https://www.sisul.or.kr/open_content/parking/',
  seoulParkingData: 'https://www.data.go.kr/',
});

export const API_ENDPOINTS = Object.freeze({
  liveParking: 'https://www.ksponco.or.kr/online/main/parkingorsApi.do?apiKey=PARKING21803504',
  weatherForecast:
    'https://api.open-meteo.com/v1/forecast?latitude=37.52&longitude=127.12&hourly=temperature_2m,precipitation&timezone=Asia%2FSeoul&forecast_days=16',
});

// Operator live API covers 동2문·남2문·북2문 (2,200 spaces); official park-wide total is ~2,800 spaces (p98=2,766 in 2025).
export const CAPACITY = Object.freeze({
  liveThreeGates: 2_200,
  parkTotal: 2_800,
});

export const eventLink = (id: string) =>
  `https://www.ksponco.or.kr/olympicpark/eventInfo/eventInfoView.es?mid=a20301010200&evtSeq=${id}`;

export const dataFileUrl = (name: string) => `${import.meta.env.BASE_URL}data/${name}`;

export const naverMapSearchUrl = (query: string) =>
  `https://map.naver.com/p/search/${encodeURIComponent(query)}`;

export const kakaoMapSearchUrl = (query: string) =>
  `https://map.kakao.com/?q=${encodeURIComponent(query)}`;

export interface VenueInfo {
  readonly name: string;
  readonly area: string;
  readonly zoneId: string;
  readonly walk: string;
  readonly gate: string;
  readonly gateIndex: number;
  readonly alternate: string;
  readonly typicalAudience: number;
}

export const VENUES: readonly VenueInfo[] = Object.freeze([
  { name: 'KSPO DOME', area: 'P5', zoneId: 'P5', walk: '약 1분', gate: '북2문', gateIndex: 0, alternate: '동2문 진입 → P1B·P2·P3 구역 이용', typicalAudience: 12000 },
  { name: '올림픽홀', area: 'P2·올림픽홀 지하', zoneId: 'P2', walk: '약 1~2분', gate: '동2문', gateIndex: 1, alternate: '남2문 진입 → P1A·P6·P7 구역 이용', typicalAudience: 3000 },
  { name: '우리금융아트홀', area: 'P7', zoneId: 'P7', walk: '약 1~2분', gate: '남2문', gateIndex: 2, alternate: '동2문·북2문 진입 → 현장 안내에 따라 이동', typicalAudience: 1200 },
  { name: '티켓링크 라이브 아레나', area: 'P6', zoneId: 'P6', walk: '약 1~2분', gate: '남2문', gateIndex: 2, alternate: '동2문 진입 → P2·P3 구역 이용', typicalAudience: 5000 },
  { name: 'K-아트홀', area: 'P1A·P1B', zoneId: 'P1A', walk: '약 3~4분', gate: '남2문·동2문', gateIndex: 2, alternate: '북2문 진입 → 현장 안내에 따라 이동', typicalAudience: 420 },
  { name: '올림픽수영장', area: 'P4', zoneId: 'P4', walk: '약 1분', gate: '북2문', gateIndex: 0, alternate: '동2문·남2문 진입 → 현장 안내에 따라 이동', typicalAudience: 1500 },
  { name: '올림픽테니스경기장', area: 'P11', zoneId: 'P11', walk: '약 1~2분', gate: '동2문', gateIndex: 1, alternate: '동2문 진입 → P2·P3 구역 이용', typicalAudience: 10000 },
]);

export function matchVenue(name: string): VenueInfo | undefined {
  return (
    VENUES.find(venue => name.includes(venue.name)) ||
    VENUES.find(venue => name.includes('핸드볼') && venue.zoneId === 'P6')
  );
}

export interface GateInfo {
  readonly name: string;
  readonly areas: string;
  readonly nearby: string;
  readonly defaultVenue: string;
  readonly defaultZoneId: string;
  readonly inLiveSum: boolean;
  readonly tone: string;
  readonly x: number;
  readonly y: number;
}

export const GATES: readonly GateInfo[] = Object.freeze([
  { name: '북2문', areas: 'P4 · P5', nearby: '올림픽수영장 · KSPO DOME', defaultVenue: 'KSPO DOME', defaultZoneId: 'P5', inLiveSum: true, tone: '#2563eb', x: 50, y: 10 },
  { name: '동2문', areas: 'P1B · P2 · P3 · P11', nearby: '올림픽홀 · KSPO DOME · 테니스경기장', defaultVenue: '올림픽홀', defaultZoneId: 'P2', inLiveSum: true, tone: '#0f766e', x: 91, y: 56 },
  { name: '남2문', areas: 'P1A · P6 · P7', nearby: '우리금융아트홀 · 티켓링크 라이브 아레나 · K-아트홀', defaultVenue: '우리금융아트홀', defaultZoneId: 'P7', inLiveSum: true, tone: '#d97706', x: 64, y: 89 },
  { name: '남3문', areas: '소마 지상·지하', nearby: '소마미술관 · 조각공원', defaultVenue: '우리금융아트홀', defaultZoneId: 'SOMA', inLiveSum: false, tone: '#9333ea', x: 39, y: 89 },
  { name: '남4문', areas: '그린존', nearby: '평화의 광장 · 세계평화의문 · 전기차 충전', defaultVenue: 'K-아트홀', defaultZoneId: 'GREEN', inLiveSum: false, tone: '#16a34a', x: 19, y: 81 },
]);

export interface ParkingZone {
  readonly id: string;
  readonly code: string;
  readonly title: string;
  readonly gateIndex: number;
  readonly type: string;
  readonly nearby: string;
  readonly walkNote: string;
  readonly tip: string;
  readonly backup: string;
  readonly plannerVenue: string;
  readonly isGeneralVisit?: boolean;
  readonly x: number;
  readonly y: number;
}

export const PARKING_ZONES: readonly ParkingZone[] = Object.freeze([
  {
    id: 'P4', code: 'P4', title: 'P4 주차장 (수영장 앞)', gateIndex: 0, type: '지상 주차장',
    nearby: '올림픽수영장 · 88호수 · KSPO DOME', walkNote: '수영장 도보 약 1분 · KSPO DOME 도보 약 3분',
    tip: '북2문 진입 직후 가장 먼저 닿는 구역으로 수영장·KSPO DOME 북측 접근이 편합니다.',
    backup: '만차 시 P5 또는 동2문 방면 P2·P3 이용', plannerVenue: '올림픽수영장', x: 502, y: 118,
  },
  {
    id: 'P5', code: 'P5', title: 'P5 주차장 (KSPO DOME 앞)', gateIndex: 0, type: '지상 주차장',
    nearby: 'KSPO DOME · 벨로드롬', walkNote: 'KSPO DOME 도보 약 1분',
    tip: '대형 콘서트 시 가장 먼저 만차가 되는 핵심 구역입니다. 공연 2~3시간 전 입차를 권장합니다.',
    backup: '만차 시 동2문 진입 → P1B·P2·P3 구역 분산 주차', plannerVenue: 'KSPO DOME', x: 672, y: 234,
  },
  {
    id: 'P3', code: 'P3', title: 'P3 주차장 (동측 연결)', gateIndex: 1, type: '지상 주차장',
    nearby: 'KSPO DOME · 티켓링크 라이브 아레나 · 테니스경기장', walkNote: 'KSPO DOME 도보 약 3~4분',
    tip: 'P5가 붐빌 때 동2문으로 들어와 분산 주차하기 좋은 완충 구역입니다.',
    backup: '만차 시 P2(올림픽홀 지하) 또는 P1B 이용', plannerVenue: 'KSPO DOME', x: 734, y: 274,
  },
  {
    id: 'P11', code: 'P11', title: 'P11 주차장 (테니스경기장)', gateIndex: 1, type: '지상 주차장',
    nearby: '올림픽테니스경기장 · 올림픽홀', walkNote: '테니스경기장 도보 약 1~2분',
    tip: '동2문 동측 외곽에 있어 테니스 대회·행사 방문객 동선에 최적화되어 있습니다.',
    backup: '만차 시 P2·P3 구역 이용', plannerVenue: '올림픽테니스경기장', x: 794, y: 288,
  },
  {
    id: 'P2', code: 'P2', title: 'P2 주차장 (올림픽홀 지하)', gateIndex: 1, type: '지하·지상 주차장',
    nearby: '올림픽홀 · K-아트홀 · 우리금융아트홀', walkNote: '올림픽홀 도보 약 1~2분',
    tip: '비 오는 날이나 한여름·한겨울에 지하 주차로 이동하기 편리합니다.',
    backup: '만차 시 남2문 P1A·P6·P7 구역 이용', plannerVenue: '올림픽홀', x: 740, y: 392,
  },
  {
    id: 'P1B', code: 'P1B', title: 'P1B 주차장 (동2문 대형)', gateIndex: 1, type: '지상 대형 주차장',
    nearby: '올림픽홀 · K-아트홀 · 88잔디마당', walkNote: '올림픽홀 도보 약 3분 · K-아트홀 도보 약 3분',
    tip: '동2문 방면에서 진입할 때 수용 여유가 있는 대형 구역입니다.',
    backup: '만차 시 남2문 P1A 구역 이용', plannerVenue: '올림픽홀', x: 702, y: 486,
  },
  {
    id: 'P6', code: 'P6', title: 'P6 주차장 (라이브 아레나 앞)', gateIndex: 2, type: '지상 주차장',
    nearby: '티켓링크 라이브 아레나(핸드볼경기장) · KSPO DOME', walkNote: '라이브 아레나 도보 약 1~2분',
    tip: '핸드볼경기장(티켓링크 라이브 아레나) 공연 시 최단 거리 주차 구역입니다.',
    backup: '만차 시 P1A 또는 동2문 P2·P3 이용', plannerVenue: '티켓링크 라이브 아레나', x: 646, y: 374,
  },
  {
    id: 'P7', code: 'P7', title: 'P7 주차장 (우리금융아트홀 앞)', gateIndex: 2, type: '지상 주차장',
    nearby: '우리금융아트홀 · 88잔디마당', walkNote: '우리금융아트홀 도보 약 1~2분',
    tip: '남2문에서 진입해 우리금융아트홀로 바로 이동할 수 있습니다.',
    backup: '만차 시 남2문 P1A 또는 동2문 P2 이용', plannerVenue: '우리금융아트홀', x: 566, y: 454,
  },
  {
    id: 'P1A', code: 'P1A', title: 'P1A 주차장 (남2문 대형)', gateIndex: 2, type: '지상·실내 대형 주차장',
    nearby: 'K-아트홀 · 우리금융아트홀 · 평화의 광장', walkNote: 'K-아트홀 도보 약 3~4분',
    tip: '남2문 진입 시 가장 넉넉한 대형 구역으로 공연장 앞 소형 구역 만차 시 대안으로 좋습니다.',
    backup: '만차 시 동2문 P1B·P2 방면 이용', plannerVenue: 'K-아트홀', x: 616, y: 534,
  },
  {
    id: 'SOMA', code: '소마', title: '남3문 소마미술관 주차장', gateIndex: 3, type: '지상·지하 주차장',
    nearby: '소마미술관 · 조각공원 · 들꽃마루', walkNote: '소마미술관 도보 약 1~2분',
    tip: '공연장 밀집 구역과 분리되어 있어 미술관·공원 산책 방문객에게 비교적 한적합니다.',
    backup: '만차 시 남4문 그린존 또는 남2문 P1A 이용', plannerVenue: '우리금융아트홀', isGeneralVisit: true, x: 344, y: 552,
  },
  {
    id: 'GREEN', code: '그린존', title: '남4문 그린존 주차장 (지도앱 P8 표기)', gateIndex: 4, type: '지상 주차장 · 전기차 충전',
    nearby: '평화의 광장 · 세계평화의문 · 몽촌해자', walkNote: '평화의 광장 도보 약 2분',
    tip: '평화의 광장·전기차 충전 이용 시 편합니다. 일부 지도 앱에 P8로 표시되지만 공원 공식 요금(소형 10분당 600원·일 최대 20,000원)이 동일하게 적용됩니다.',
    backup: '만차 시 남3문 소마미술관 주차장 이용', plannerVenue: 'K-아트홀', isGeneralVisit: true, x: 204, y: 500,
  },
]);

export const MAP_QUICK_DESTINATIONS = Object.freeze([
  { label: 'KSPO DOME', zoneId: 'P5' },
  { label: '올림픽홀', zoneId: 'P2' },
  { label: '우리금융아트홀', zoneId: 'P7' },
  { label: '라이브 아레나', zoneId: 'P6' },
  { label: 'K-아트홀', zoneId: 'P1A' },
  { label: '올림픽수영장', zoneId: 'P4' },
  { label: '테니스경기장', zoneId: 'P11' },
  { label: '소마미술관', zoneId: 'SOMA' },
  { label: '평화의 광장', zoneId: 'GREEN' },
]);

export function findParkingZone(zoneId: string): ParkingZone {
  return PARKING_ZONES.find(zone => zone.id === zoneId) ?? PARKING_ZONES[1];
}
