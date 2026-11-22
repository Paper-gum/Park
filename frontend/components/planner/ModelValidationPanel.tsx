import { useState } from 'react';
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
      <summary>데이터 출처 · 품질 정제 및 예측 모델 검증 결과</summary>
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
          <strong>데이터 품질 정제:</strong> 원본 {formatNumber(quality.rawRows)}건({quality.rawDays}일) 중
          미집계 일자({quality.breakdown.incomplete}일), 장기 부분집계 구간({quality.breakdown.outageRegime}일),
          월말·전환 경계 이상치({quality.breakdown.boundary}일) 총 {formatNumber(quality.excludedRows)}건을 자동 제외하고
          정상 관측 {formatNumber(quality.cleanRows)}건({quality.cleanDays}일)으로 학습했습니다.
        </p>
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

      <p>검증 조건 · 정제 후 관측값, 당시 관람객 수와 실측 날씨</p>
      <p>예측 방법 · 유사 사례 최대 32건의 가중 중앙값, 가중 20~80백분위</p>
    </details>
  );
}
