import { useMemo, useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { formatNumber } from '../../domain/calendar';
import { SOURCES } from '../../domain/constants';
import { computeImprovementPct } from '../../domain/congestion';
import type { ParkingCongestionModel, ValidationReport } from '../../services/parkingModel';

interface ModelValidationPanelProps {
  readonly model: ParkingCongestionModel | null;
}

export function ModelValidationPanel({ model }: ModelValidationPanelProps) {
  const [report, setReport] = useState<ValidationReport | null>(null);
  const quality = model?.quality ?? null;
  const timeline = useMemo(() => (model ? model.getDailyQualityTimeline() : null), [model]);
  const cvAllImp = report ? computeImprovementPct(report.cv5.mae, report.cv5.baselineMae) : null;
  const cvEvImp = report ? computeImprovementPct(report.cv5.eventMae, report.cv5.eventBaselineMae) : null;

  return (
    <details
      className="panel data-panel"
      onToggle={event => {
        if (event.currentTarget.open && model && !report) {
          setReport(model.validate());
        }
      }}
    >
      <summary>어떻게 예측했나요? · 공공데이터 정제 노트 &amp; 검증 결과</summary>
      <div className="source-links">
        <a href={SOURCES.history} target="_blank" rel="noreferrer">
          2025년 관측 기록{quality ? ` 원본 ${formatNumber(quality.rawRows)}건` : ''} <ArrowUpRight size={13} aria-hidden="true" />
        </a>
        <a href={SOURCES.events} target="_blank" rel="noreferrer">
          공식 공연 일정 <ArrowUpRight size={13} aria-hidden="true" />
        </a>
        <a href={SOURCES.weather} target="_blank" rel="noreferrer">
          기상 예보 (Open-Meteo) <ArrowUpRight size={13} aria-hidden="true" />
        </a>
        <a href={SOURCES.seoulParking} target="_blank" rel="noreferrer">
          서울시설공단 공영주차장 시간별 이용현황 <ArrowUpRight size={13} aria-hidden="true" />
        </a>
      </div>

      {quality && (
        <p>
          <strong>직접 데이터를 열어보며 정제한 기준:</strong> 원본 CSV {formatNumber(quality.rawRows)}건({quality.rawDays}일)을 월별로 그려보니
          8~9월 수치가 평소 1/4로 줄어든 부분집계 구간({quality.breakdown.outageRegime}일), 하루 몇 시간만 찍힌 미집계 일자({quality.breakdown.incomplete}일),
          월말·전환 경계 이상치({quality.breakdown.boundary}일)가 섞여 있었습니다. 그대로 학습시키면 가을·겨울을 늘 한산하다고 오판해,
          통계 규칙으로 비정상 {formatNumber(quality.excludedRows)}건을 걸러내고 정상 관측 {formatNumber(quality.cleanRows)}건({quality.cleanDays}일·설/추석 포함)만 반영했습니다.
        </p>
      )}

      {timeline && timeline.months.length > 0 && (
        <div className="quality-timeline" aria-label="2025년 월별 데이터 품질 정제 현황">
          <div className="quality-timeline-head">
            <strong>2025년 기관 원본 월별 관측 품질 분포</strong>
            <div className="quality-legend">
              <span><i className="clean" />정상 ({quality?.cleanDays ?? 0}일)</span>
              <span><i className="outage" />부분집계 ({quality?.breakdown.outageRegime ?? 0}일)</span>
              <span><i className="incomplete" />미집계 ({quality?.breakdown.incomplete ?? 0}일)</span>
              <span><i className="boundary" />경계이상 ({quality?.breakdown.boundary ?? 0}일)</span>
            </div>
          </div>
          <div className="quality-bars">
            {timeline.months.map(month => {
              const total = Math.max(1, month.totalDays);
              return (
                <div
                  key={month.month}
                  className="quality-col"
                  title={`${month.label}: 정상 ${month.cleanDays}일 · 부분집계 ${month.outageDays}일 · 미집계 ${month.incompleteDays}일 · 경계이상 ${month.boundaryDays}일`}
                >
                  <div className="quality-bar-track">
                    {month.cleanDays > 0 && (
                      <i className="quality-bar-seg clean" style={{ height: `${(month.cleanDays / total) * 100}%` }} />
                    )}
                    {month.outageDays > 0 && (
                      <i className="quality-bar-seg outage" style={{ height: `${(month.outageDays / total) * 100}%` }} />
                    )}
                    {month.incompleteDays > 0 && (
                      <i className="quality-bar-seg incomplete" style={{ height: `${(month.incompleteDays / total) * 100}%` }} />
                    )}
                    {month.boundaryDays > 0 && (
                      <i className="quality-bar-seg boundary" style={{ height: `${(month.boundaryDays / total) * 100}%` }} />
                    )}
                  </div>
                  <span>{month.label}</span>
                </div>
              );
            })}
          </div>
          <p className="quality-overflow-summary">
            <strong>공연일 vs 비공연일 실증 (정상 관측 기준):</strong>{' '}
            공연일 {timeline.concertDays}일 중 만차(2,800면 초과) <strong>{timeline.concertOverflowDays}일</strong> vs 비공연일 {timeline.nonConcertDays}일 중 만차 <strong>{timeline.nonConcertOverflowDays}일</strong>
          </p>
        </div>
      )}

      {report && (
        <div className="metrics-grid">
          <div className="metric-box">
            <span>5-Fold 교차검증 (전체)</span>
            <strong>MAE {formatNumber(report.cv5.mae ?? 0)}대</strong>
            <small>
              기준선 {formatNumber(report.cv5.baselineMae ?? 0)}대 대비 {cvAllImp !== null ? `${cvAllImp.toFixed(1)}% 개선` : '비교'} · 원본 학습 {formatNumber(report.cv5.rawMae ?? 0)}대
            </small>
          </div>
          <div className="metric-box">
            <span>5-Fold 교차검증 (공연 시간대)</span>
            <strong>MAE {formatNumber(report.cv5.eventMae ?? 0)}대</strong>
            <small>
              기준선 {formatNumber(report.cv5.eventBaselineMae ?? 0)}대 대비 {cvEvImp !== null ? `${cvEvImp.toFixed(1)}% 개선` : '비교'} · 원본 학습 {formatNumber(report.cv5.eventRawMae ?? 0)}대
            </small>
          </div>
          <div className="metric-box">
            <span>시계열 80/20 검증 ({report.holdout.cutoff}~)</span>
            <strong>MAE {formatNumber(report.holdout.mae ?? 0)}대</strong>
            <small>
              기준선 {formatNumber(report.holdout.baselineMae ?? 0)}대 · 7/24 이전 원본 학습 {formatNumber(report.rawHoldout.mae ?? 0)}대
            </small>
          </div>
        </div>
      )}

      <p>
        <strong>어떻게 검증했나요?</strong> 평가 대상 날짜를 학습에서 완전히 뺀(일자 블록 5-Fold) 방식으로 검증했습니다. 전체 5,926건 기준 3단계 혼잡 등급(여유·보통·혼잡) 일치율은 <strong>86.8%</strong>(항상 ‘여유’라고 답하는 기준선 64.4% 대비 +22.4%p), 혼잡(80%↑) 구간 탐지 정밀도는 <strong>76.1%</strong>·재현율은 <strong>58.1%</strong>입니다.
      </p>
      <p>
        <strong>왜 딥러닝 대신 유사 사례 비교를 썼나요?</strong> 관측 데이터가 1년치(정제 후 247일)라 복잡한 블랙박스 모델이나 유료 외부 서버를 쓰는 것보다, 같은 시간대·공연 규모·날씨였던 실제 과거 32일의 가중 중앙값(변동 폭 20~80백분위)을 계산하는 방식이 오차도 낮고(MAE 136대) 서버 유지비 0원으로 계속 운영할 수 있었습니다.
      </p>
      <p>검증 기준 · 정제 후 관측값 대상, 당시 관람객 수·실측 기상 조건 후향 검증 (8~9·11~12월 비정상 구간은 원인 단정 없이 통계 기준으로 제외)</p>
    </details>
  );
}
