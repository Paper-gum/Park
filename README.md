# 올팍 주차플랜

한국체육산업개발(주) **2026년 공공데이터 활용 경진대회** 출품작입니다. 공연 보러 갈 때마다 북2문·남2문 주차장을 돌며 겪은 불편함에서 출발해, 공공데이터포털 개방 데이터(`7,803건`)를 직접 정제하고 실시간 주차 API·주변 공영주차장 데이터를 엮어 만든 올림픽공원 주차 안내 웹·모바일 앱(PWA)입니다. **지금 남은 자리**, **방문 예정 시간의 예상 남은 자리**, **일찍 도착 / 쉬다 출차 시 추가 요금(일 상한 도달 시 0원) 비교**, **출입문·11개 구역 안내(지도앱 P8 표기 포함) 및 지하철 환승 주차 비교**, **내 주차 위치 메모 & 요금 계산**을 한 화면 흐름에서 확인할 수 있습니다. (접수 마감: 2026년 12월 1일 18:00)

* **실배포 시연 URL**: https://park-frontend-mu.vercel.app/

## 홈 화면에 앱 설치

최신 빌드를 HTTPS에 배포하면 홈 화면에서 올팍 주차플랜을 독립 창으로 실행할 수 있습니다.

- Android Chrome에서 배포 주소 열기 → 메뉴 → 홈 화면에 추가 → 설치
- iPhone Safari에서 배포 주소 열기 → 공유 → 홈 화면에 추가 → 웹 앱으로 열기 활성화 → 추가

로컬에서 확인하려면 `npm run build` 후 `npm run preview --workspace frontend`로 빌드를 실행합니다. 실시간 주차 현황, 최신 공연 일정 및 날씨를 조회하려면 인터넷 연결이 필요합니다.

## 실행 및 검증

Node.js 22.12 이상이 필요합니다.

```bash
npm ci
npm run dev        # http://localhost:5173/
npm run typecheck  # strict TypeScript 검사 (frontend/tsconfig.json)
npm test           # 도메인·요금·환승·저장소·예측 모델·PWA 20개 단위 검증
npm run build      # 정적 빌드 산출물: frontend/dist (초기 번들 92.29 kB gzip · PWA 오프라인 지원)
```

개발 및 정적/Vercel 배포에 데이터 서비스 키나 외부 AI 인증이 필요하지 않습니다.

## Vercel 및 Git 자동 배포 (CI/CD)

1. 이 저장소를 GitHub(`main` 브랜치)에 푸시하면 [`.github/workflows/ci.yml`](.github/workflows/ci.yml)이 자동으로 `npm ci`, `npm run typecheck`, `npm test`, `npm run build`를 검증합니다.
2. [Vercel](https://vercel.com/new)에서 해당 GitHub 저장소를 Import하면 [`vercel.json`](vercel.json) 설정(`installCommand: "npm ci"`, `buildCommand: "npm run build"`, `outputDirectory: "frontend/dist"`)이 자동 인식되어 즉시 배포됩니다.
3. 실시간 주차 API(`parkingorsApi.do`)는 직접 호출을 우선 시도하고, 호스팅 도메인에서 CORS가 차단될 경우 `vercel.json`의 `/api/live-parking` 리라이트 프록시로 자동 fallback됩니다.

## 코드 아키텍처 (계층 분리 및 캡슐화)

```text
├── .github/workflows/
│   ├── ci.yml             # GitHub Actions CI (typecheck · test · build)
│   └── refresh-events.yml # 매일 10:00 KST 공식 공연 일정 자동 갱신
├── vercel.json              # Vercel 빌드 · 보안 헤더 · /api/live-parking 프록시
├── scripts/
│   ├── build-transfer-parking.mjs # 서울시설공단 CSV ↔ 올림픽공원 만차일 교차 집계 생성
│   ├── sync-data.mjs        # 공공데이터포털 과거 기록 및 3개월치 공식 공연 일정(AJAX) 갱신
│   └── verify-domain.mjs    # 도메인·요금·환승·저장소·예측 모델·실시간 융합·PWA 자동 검증 (20개)
├── PROPOSAL_DRAFT.md        # 2026 경진대회 참가신청서(기획서) 초안
├── SUBMISSION_REPORT.md     # 상세 검증 및 기술 보고서
└── frontend/
    ├── domain/              # 순수 도메인 규칙·불변 상수 (Object.freeze)
    │   ├── constants.ts     # 출처 URL, 수용 면수(2,200/2,800), 11개 주차 구역·공연장·출입문 카탈로그
    │   ├── calendar.ts      # KST 날짜·시각 처리 및 2025~2027 KASA 월력요항 공휴일 세트
    │   ├── parkingFee.ts    # 소형/대형·10분 무료·자정 경계·일 상한·50% 감면 순수 요금 계산기
    │   ├── transferParking.ts # 인근 공영주차장 요금·환승할인·출차흐름·추천 순위 순수 로직
    │   └── congestion.ts    # 잔여 면수, 혼잡 등급, 도착/출차 비교 및 피크 탐색 로직
    ├── services/            # 상태·외부 I/O 캡슐화 계층
    │   ├── parkingModel.ts  # ParkingCongestionModel 클래스 (#private 필드로 원천/정제/인덱스/검증 캐시 은닉)
    │   ├── storage.ts       # ParkingMemoStore 클래스 (localStorage 접근 및 레거시 스키마 정규화 캡슐화)
    │   └── apiClient.ts     # 타임아웃·응답 검증·Vercel 프록시 fallback 포함 API 클라이언트
    ├── hooks/               # React 라이프사이클 훅 (폴링·데이터 로딩·메모 상태)
    ├── components/          # ErrorBoundary · HeaderNav · ParkingMap · ParkingMemo · CongestionPlanner(lazy)
    └── App.tsx              # 최상위 화면 전환 코디네이터
```

## 연동 공공데이터 및 사용 범위

| 데이터 | 앱 내 활용 및 범위 |
| --- | --- |
| [2025년 주차·공연·날씨 연계 데이터](https://www.data.go.kr/data/15164822/openapi.do) · [문화포털 API 명세](https://www.culture.go.kr/data/openapi/openapiView.do?id=675&gubun=A) | 시간별 주차대수·공연·관람객·기온·강수량·휴일 원본 7,803건(358일) 중 정제 기준을 통과한 **5,926건(247일)** 으로 예측 모델을 학습·검증합니다. 예상 남은 자리의 기준은 [기관 FAQ](https://www.ksponco.or.kr/olympicpark/customFaq/list?mid=a20701000000&page=1&search=%EC%A3%BC%EC%B0%A8)의 공원 전체 약 2,800면입니다. |
| [실시간 주차현황](https://www.ksponco.or.kr/pubData/64?mid=a10106000000) · [기준 수용 면수](https://www.ksponco.or.kr/online/main/parking.do) | 동2문·남2문·북2문 합계(`parking_sum`)를 20초 간격으로 조회해 기준 `2,200면` 대비 실시간 남은 자리와 혼잡도 등급(여유/보통/혼잡/만차 임박)을 표시합니다. 공식 API가 3개 출입문 합계만 제공하므로 구역별 실시간 잔여 면수는 임의 추정하지 않고 API 한계를 명시합니다. |
| [올림픽공원 공연 목록](https://www.ksponco.or.kr/olympicpark/eventInfo/eventInfoListText?mid=a20301010200) | 방문일이 공식 공연 기간에 포함되면 해당 공연장의 기준 관람객 규모를 공연장당 1회 합산합니다. 목록의 날짜 범위로 판단하며 개별 회차의 시각은 별도 입력입니다. |
| [서울시설공단 공영주차장 시간별 주차현황](https://www.sisul.or.kr/open_content/parking/) | 2025.06~2026.06(395일) 시간별 입·출차 통계를 전처리(`transfer-parking.json`)해 공원 혼잡 시 지하철 1~7정거장 인근 거점(천호역 1,431면 · 수서역 568면 · 잠실역 357면 · 복정역 329면)의 입·출차 흐름과 50% 환승할인(1급지 제외) 예상 요금을 비교합니다. 실시간 잔여 면수는 미제공합니다. |
| [Open-Meteo](https://open-meteo.com/en/docs) | 방문 날짜의 시간별 기온·강수 예보를 자동 반영하며, `자동 예보 / 맑음 / 비` 3단 버튼으로 시나리오를 즉시 비교할 수 있습니다. |
| [공식 주차 안내](https://www.ksponco.or.kr/olympicpark/parkingInfo?mid=a20111000000) · [운영시간](https://www.ksponco.or.kr/olympicpark/menu.es?mid=a20101000000) · [요금 기준](https://www.ksponco.or.kr/olympicpark/board.es?act=view&bid=0045&list_no=84077&mid=a20601000000) | **11개 세부 주차 구역(P1A·P1B·P2·P3·P4·P5·P6·P7·P11·남3문 소마·남4문 그린존)** 별 진입 출입문·도보 거리·대체 구역과 정규 출차시간(동2문 24시간·북2/남2문 22:30)을 안내합니다. 내 주차 탭에서는 소형/대형, 일반/50% 감면, 이용 시간(`현재/+2/+3/+4/+6시간/출차 지정`)별 요금을 즉시 계산하고 브라우저에 저장합니다. |

데이터 갱신:
- 공연 일정 스냅샷: `npm run data:events`
- 인근 환승 주차 집계(`transfer-parking.json`): `npm run data:transfer`
- 과거 관측 기록: 루트 `.env.local`에 `KCISA_SERVICE_KEY` 설정 후 `npm run data:history` (정적 빌드 `frontend/dist` 및 Git 저장소에는 키가 포함되지 않습니다.)

## 데이터 품질 정제 및 실효성 검증 (2025년 정상 관측 5,926건 실증 분석)

기관 원본(7,803건, 358일)에서 날짜 하드코딩 없이 3가지 통계 규칙(`cleanHistory`)으로 미집계 일자(44일)·8~9월 부분집계 구간(61일)·월말/전환 경계 이상치(6일) 총 **111일(1,877건)** 을 자동 제외하고 정상 관측 **5,926건(247일)** 만 학습에 사용합니다.

- **공연일 혼잡 충격**: 공연 시간대는 비공연일 동시간대 대비 평균 **+349대** 증가, 만차(2,800면 초과) 비율은 **공연일 98일 중 24일(24.5%) vs 비공연일 149일 중 2일(1.3%)**.
- **도착·출차 분산 효과**: 시작 1시간 전 대비 **3시간 전 도착 시 평균 +250자리 여유**, 종료 직후 대비 **+1시간 평균 271대 감소 / +2시간 평균 374대 감소**.
- **인근 환승 주차 교차 분석 (`2025.06–` 만차 공연일 11일 `15:00–18:00`)**: 올림픽공원 진입 차량이 몰리는 시간대에 천호역(1,431면) 평균 입차 146.9대·출차 187.6대(**순 -40.7대/h**), 복정역(329면) 순 **-19.6대/h**, 수서역(568면) 순 **-11.8대/h**로 출차가 우세해 Park & Ride 대안으로 유효함.
- **예측 정확도** (검증일을 학습에서 제외한 일자 블록 5-Fold 기준, 당시 관람객 수·실측 날씨 후향 검증):
  - 5-Fold 일자 블록 교차검증: 전체 **MAE 136대** (기준선 183대 대비 **25.7% 개선**, $R^2 = 0.898$ · 원본 전체 학습 **206대 대비 34.0% 개선**), 공연 시간대 **MAE 326대** (기준선 403대 대비 **19.1% 개선** · 원본 학습 **393대 대비 17.0% 개선**)
  - 시계열 80/20 분리 검증(`2025-07-24` 이후): 전체 **MAE 207대** (시간대·평일/휴일 기준선 225대 · 7/24 이전 원본 학습 209대), 공연 전·중·후 시간대 **MAE 444대** (기준선 503대).
  - 3단계 혼잡 등급(여유/보통/혼잡) 일치율 **86.8%** (항상 '여유' 기준선 64.4% 대비 +22.4%p), 혼잡 구간(80%↑) 탐지 정밀도 **76.1%** · 재현율 **58.1%**

[공모전 공식 공고](https://www.ksponco.or.kr/board.es?act=view&bid=0001&list_no=85684&mid=a50301000000)
