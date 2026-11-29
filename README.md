# 올팍 주차플랜

한국체육산업개발(주) **2026년 공공데이터 활용 경진대회** 출품작입니다. 공연 보러 갈 때마다 북2문·남2문 주차장을 돌며 겪은 불편함에서 출발해, 공공데이터포털 개방 데이터(`7,803건`)를 직접 정제하고 실시간 주차 API·주변 공영주차장 데이터를 엮어 만든 올림픽공원 주차 안내 웹·모바일 앱(PWA)입니다. **지금 남은 자리**, **방문 예정 시간의 예상 남은 자리**, **일찍 도착 / 쉬다 출차 시 추가 요금(일 상한 도달 시 0원) 비교**, **출입문·11개 구역 안내(지도앱 P8 표기 포함) 및 동승 인원별 지하철 환승 주차 비교**, **내 주차 위치 메모 & 요금 계산**을 한 화면 흐름에서 확인할 수 있습니다.

* **실배포 시연 URL**: https://park-frontend-mu.vercel.app/?tab=planner
* **제출 자료**: [`docs/files/올팍주차플랜_기획서.pdf`](docs/files/올팍주차플랜_기획서.pdf) · [`docs/files/올팍주차플랜_발표자료.pdf`](docs/files/올팍주차플랜_발표자료.pdf)

## 홈 화면에 앱 설치 (PWA)

배포 주소에 접속해 홈 화면에 추가하면 모바일에서 독립 앱처럼 실행할 수 있습니다.

- Android Chrome: 메뉴 → 홈 화면에 추가 → 설치
- iPhone Safari: 공유 → 홈 화면에 추가 → 웹 앱으로 열기 활성화 → 추가

로컬에서 확인하려면 `npm run build` 후 `npm run preview --workspace frontend`로 실행합니다. 실시간 주차 현황, 최신 공연 일정 및 기상 예보 조회에는 인터넷 연결이 필요합니다.

## 실행 및 검증

Node.js 22.12 이상이 필요합니다.

```bash
npm ci
npm run dev        # http://localhost:5173/
npm run typecheck  # strict TypeScript 검사 (frontend/tsconfig.json)
npm test           # 도메인·요금·환승·저장소·예측 모델·실측 비교·PWA 23개 단위 검증
npm run build      # 정적 빌드 산출물: frontend/dist (초기 번들 ~101 kB gzip · PWA 오프라인 지원)
```

## Vercel 및 Git 자동 배포 (CI/CD)

1. `main` 브랜치에 푸시하면 [`.github/workflows/ci.yml`](.github/workflows/ci.yml)이 자동으로 `npm ci`, `npm run typecheck`, `npm test`, `npm run build`를 검증합니다.
2. [Vercel](https://vercel.com/new)에서 이 저장소를 연결하면 [`vercel.json`](vercel.json) 설정(`outputDirectory: "frontend/dist"`)이 자동 인식되어 배포됩니다.
3. 실시간 주차 API(`parkingorsApi.do`)는 [`api/live-parking.js`](api/live-parking.js)의 20초 CDN 캐시 프록시(`s-maxage=20, stale-while-revalidate=20`)로 조회해 호출 부하와 CORS 문제를 줄였습니다.

## 프로젝트 구조

```text
├── .github/workflows/
│   ├── ci.yml                     # GitHub Actions CI (typecheck · test · build)
│   ├── refresh-events.yml         # 매일 10:00 KST 공식 공연 일정 자동 갱신
│   └── field-validation.yml       # 공연 당일 실측 집계 워크플로우 (수동 실행)
├── api/
│   └── live-parking.js            # KSPO 실시간 주차현황 20초 캐시 프록시
├── vercel.json                    # Vercel 빌드 · 보안 헤더 · API 라우팅
├── field-log/
│   └── live-2026-11-28.csv        # 2026-11-28 공연일 실시간 API 관측 기록 (76건)
├── docs/files/                    # 최종 기획서(.docx/.pdf) 및 요약 발표자료(.pptx/.pdf)
├── scripts/
│   ├── build-transfer-parking.mjs # 서울시설공단 CSV ↔ 올림픽공원 만차일 교차 집계
│   ├── build-field-validation.mjs # 현장 관측 CSV → 앱 대조 JSON 생성
│   ├── sync-data.mjs              # 공공데이터포털 과거 기록 및 3개월치 공연 일정 갱신
│   └── verify-domain.mjs          # 도메인·요금·환승·모델·실측 비교·PWA 자동 검증 (23개)
└── frontend/
    ├── domain/                    # 순수 도메인 규칙·불변 상수 (Object.freeze)
    │   ├── constants.ts           # 출처 URL, 수용 면수(2,200/2,800), 11개 구역·공연장 카탈로그
    │   ├── calendar.ts            # KST 날짜·시각 처리 및 2025~2027 KASA 월력요항 공휴일
    │   ├── parkingFee.ts          # 소형/대형·10분 무료·자정 경계·일 상한·50% 감면 요금 계산
    │   ├── transferParking.ts     # 인근 공영주차장 요금·환승할인·출차흐름·추천 순위
    │   ├── quickGuide.ts          # 맞춤 길잡이(1h/3h 전 도착·동승 인원별 환승) 결론 산출
    │   ├── fieldValidation.ts     # 2026-11-28 공연일 실측 대조 데이터
    │   └── congestion.ts          # 잔여 면수, 혼잡 등급, 도착/출차 비교 로직
    ├── services/                  # 상태·외부 I/O 캡슐화 계층
    │   ├── parkingModel.ts        # ParkingCongestionModel (통계 정제 · 32일 가중 중앙값 · 5-Fold 검증)
    │   ├── storage.ts             # localStorage 오프라인 내 차 위치 메모 저장소
    │   └── apiClient.ts           # 타임아웃·응답 검증·프록시 fallback 포함 API 클라이언트
    ├── hooks/                     # React 라이프사이클 훅 (폴링·데이터 로딩·메모·PWA)
    ├── components/                # ErrorBoundary · HeaderNav · QuickDecisionCard · ParkingMap · ParkingMemo · CongestionPlanner
    └── App.tsx                    # 최상위 화면 전환 코디네이터
```

## 연동 공공데이터 및 사용 범위

| 데이터 | 앱 내 활용 및 범위 |
| --- | --- |
| [한국체육산업개발주식회사_올림픽공원 차량입출차, 공연, 날씨정보 등 연계 데이터](https://www.data.go.kr/data/15164822/openapi.do) (57종 중 1) | 시간별 주차대수·공연·관람객·기온·강수량·휴일 원본 7,803건(358일) 중 자동 정제 기준을 통과한 **5,926건(247일)** 으로 예측 모델을 학습·검증합니다. 전체 예측·만차 판정 기준은 [기관 FAQ](https://www.ksponco.or.kr/olympicpark/customFaq/list?mid=a20701000000&page=1&search=%EC%A3%BC%EC%B0%A8)의 공원 전체 약 2,800면입니다. |
| [한국체육산업개발주식회사_올림픽공원 실시간 주차현황](https://www.ksponco.or.kr/pubData/64?mid=a10106000000) (57종 중 2) | 동2문·남2문·북2문 합계(`parking_sum`)를 20초 캐시로 조회해 [기준 수용 면수](https://www.ksponco.or.kr/online/main/parking.do) `2,200면` 대비 실시간 남은 자리와 혼잡 등급을 표시합니다. 3개 출입문 합계만 제공되므로 구역별 빈자리는 추정하지 않고 한계를 명시합니다. |
| [올림픽공원 공식 공연 일정](https://www.ksponco.or.kr/olympicpark/eventInfo/eventInfoListText?mid=a20301010200) · [주차·요금 안내](https://www.ksponco.or.kr/olympicpark/parkingInfo?mid=a20111000000) | 향후 3개월 공연 일정을 자동 갱신해 같은 날 동시 공연 관람객을 합산하고, **11개 세부 구역(P1A~P11·남3문 소마·남4문 그린존)** 과 공식 요금(소형 10분 600원·일 최대 20,000원·첫 10분 무료·50% 감면)을 반영합니다. |
| [서울시설공단 공영주차장 시간별 주차현황](https://www.sisul.or.kr/open_content/parking/) | 2025.06~2026.06(395일) 시간별 입·출차 통계를 전처리해 지하철 인근 거점(천호·수서·잠실·복정역)의 출차 흐름과 50% 환승할인(1급지 제외) 총비용을 동승 인원(1~4명)별로 비교합니다. |
| [Open-Meteo](https://open-meteo.com/en/docs) · 우주항공청(KASA) 특일 정보 | 방문 날짜의 시간별 기온·강수 예보(`자동/맑음/비` 시나리오 비교)와 2025~2027년 공휴일 정보를 반영합니다. |

데이터 갱신:
- 공연 일정 스냅샷: `npm run data:events`
- 인근 환승 주차 집계(`transfer-parking.json`): `npm run data:transfer`
- 과거 관측 기록: 루트 `.env.local`에 `KCISA_SERVICE_KEY` 설정 후 `npm run data:history` (정적 빌드 및 Git 저장소에는 키가 포함되지 않습니다.)

## 데이터 품질 정제 및 검증 결과

기관 원본(7,803건, 358일)에서 날짜 수동 지정 없이 3가지 통계 규칙(`cleanHistory`)으로 22시간 미만 기록일(44일)·8~9월 저집계 구간(61일)·월말 경계 이상치(6일) 총 **111일(1,877건)** 을 자동 제외하고 정상 관측 **5,926건(247일, 설·추석 보존)** 만 사용합니다.

- **공연일 혼잡 격차**: 공연 시간대는 비공연일 동시간대 대비 평균 **+349대** 증가, 공연일 중 관측 차량 2,800대 초과 일수 비율 **24.5%(98일 중 24일)** vs 비공연일 **1.3%(149일 중 2일)**.
- **도착·출차 분산 및 동승 인원별 환승 비교**: 시작 1시간 전 대비 **3시간 전 도착 시 평균 +250자리 여유**, 종료 직후 대비 **+1시간 평균 271대 / +2시간 평균 374대 감소**, 일 상한 도달 시 지연 출차 추가요금 0원.
- **인근 환승 주차 교차 분석 (`2025.06–` 만차 공연일 중 교차 분석 11일 `15:00–18:00`)**: 천호역(1,431면) 순유출 **-40.7대/h**, 복정역(329면) 순 **-19.6대/h**, 수서역(568면) 순 **-11.8대/h** (차량 흐름 통계이며 실제 빈자리·대기시간은 별도 관측 필요).
- **예측 정확도** (검증일을 학습에서 제외한 날짜 단위 5-Fold 교차검증):
  - 전체 시간대 **MAE 136대** (전체 2,800면 대비 4.9% · 단순 평균 183대 대비 **25.7% 감소** · 정제 전 원본 206대 대비 **34.0% 감소**, $R^2 = 0.898$)
  - 공연 시간대(929건) **MAE 326대** (단순 평균 403대 대비 **19.1% 감소** · 원본 학습 393대 대비 **17.0% 감소**)
  - 하반기 분리 검증(`2025-07-24` 이후): 전체 **MAE 207대** (기준선 225대 대비 **8.0% 감소**)
  - 3단계 혼잡 등급 일치율 **86.8%** (기준선 64.4% 대비 +22.4%p · 정밀도 **76.1%**, 재현율 **58.1%** → 3개문 실시간·조회시각 병행 표기로 보완)
- **실제 공연일 현장 대조 (`2026-11-28` 다이나믹 듀오 콘서트 · 총 76건, 낮 43건 + 출차 33건)**:
  - 낮(`10~13시`, 43건): 3개문 실측 `1,890→1,873→1,802→1,826대`(82~86%) vs 전체 예측 `1,676→1,723→1,706→1,865대`(60~67%) — 12시 소폭 감소 후 13시 반등 흐름 일치
  - 출차(`20~23시`, 33건): 20시대 `2,458대` → 21시 `1,564대` → 22시 `1,065대` → 23시 `1,042대` (`-1,416대` 감소 추세 일치, 동시 대형 공연 출차 지연으로 잔존 대수는 예측 372대보다 높아 한계로 기록)
