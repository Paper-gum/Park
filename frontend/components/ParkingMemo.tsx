import React from 'react';
import { ArrowLeft, Bookmark, Car, Clock, ExternalLink, Receipt, Trash2 } from 'lucide-react';
import { formatDuration, formatNumber } from '../domain/calendar';
import { GATES, SOURCES } from '../domain/constants';
import { FEE_POLICIES } from '../domain/parkingFee';
import { useParkingMemo, ZONE_PICKER_OPTIONS } from '../hooks/useParkingMemo';
import type { DurationPreset, MemoPrefill } from '../hooks/useParkingMemo';

const DURATION_PRESETS: readonly [DurationPreset, string][] = [
  ['now', '현재 기준'],
  ['2', '+2시간'],
  ['3', '+3시간'],
  ['4', '+4시간'],
  ['6', '+6시간'],
  ['custom', '출차 시각 지정'],
];

const ENTRY_OFFSETS: readonly [number, string][] = [
  [0, '지금 입차'],
  [30, '30분 전'],
  [60, '1시간 전'],
  [120, '2시간 전'],
];

export function ParkingMemo({
  prefill = null,
  onBackHome,
}: {
  readonly prefill?: MemoPrefill | null;
  readonly onBackHome?: () => void;
}) {
  const {
    savedMemo,
    lotName,
    setLotName,
    spotNotes,
    setSpotNotes,
    entry,
    updateEntry,
    applyEntryOffset,
    vehicle,
    selectVehicle,
    discount,
    selectDiscount,
    durationPreset,
    selectDurationPreset,
    customExit,
    setCustomExit,
    feedback,
    saveMemo,
    clearMemo,
    exitCaption,
    breakdown,
  } = useParkingMemo(prefill);

  const isPresetZone = ZONE_PICKER_OPTIONS.some(opt => opt.label === lotName);
  const policy = FEE_POLICIES[vehicle];

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    saveMemo();
  }

  return (
    <section className="memo-page">
      <div className="page-heading">
        <div>
          {onBackHome && (
            <button type="button" className="back-home-btn" onClick={onBackHome}>
              <ArrowLeft size={14} aria-hidden="true" /> 길잡이 · 지도로 돌아가기
            </button>
          )}
          <h1>내 주차 메모 &amp; 요금 계산</h1>
          <p className="page-sub">차량 종류·할인·출차 예정 시간을 눌러 예상 요금을 바로 계산하고, 내 주차 위치도 저장해 두세요.</p>
        </div>
      </div>

      <div className="memo-grid">
        <div className="panel memo-ticket">
          <div className="between">
            <span className="ticket-label"><Receipt size={15} aria-hidden="true" /> 주차 요금 계산기</span>
            {savedMemo && (
              <button type="button" className="icon-button" onClick={clearMemo} aria-label="저장한 주차 위치 삭제">
                <Trash2 size={16} />
              </button>
            )}
          </div>

          <div className="calc-controls">
            <div className="calc-top-pair">
              <div className="control-group">
                <span className="control-label"><Car size={14} aria-hidden="true" /> 차량 구분</span>
                <div className="segment-group" role="group" aria-label="차량 구분 선택">
                  <button type="button" aria-pressed={vehicle === 'small'} onClick={() => selectVehicle('small')}>소형차</button>
                  <button type="button" aria-pressed={vehicle === 'large'} onClick={() => selectVehicle('large')}>대형차</button>
                </div>
              </div>

              <div className="control-group">
                <span className="control-label">요금 감면</span>
                <div className="segment-group" role="group" aria-label="요금 감면 선택">
                  <button type="button" aria-pressed={!discount} onClick={() => selectDiscount(false)}>일반 요금</button>
                  <button type="button" aria-pressed={discount} onClick={() => selectDiscount(true)}>50% 감면</button>
                </div>
              </div>
            </div>

            <div className="control-group">
              <span className="control-label"><Clock size={14} aria-hidden="true" /> 계산 기준 시점 (눌러서 선택)</span>
              <div className="duration-pills" role="group" aria-label="이용 시간 선택">
                {DURATION_PRESETS.map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    className="dur-pill"
                    aria-pressed={durationPreset === key}
                    onClick={() => selectDurationPreset(key)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {durationPreset === 'custom' && (
              <label className="custom-exit-field">
                출차 예정 시각 (한국 시간)
                <input
                  type="datetime-local"
                  value={customExit}
                  min={entry}
                  onChange={e => setCustomExit(e.target.value)}
                />
              </label>
            )}
          </div>

          <div className="fee-hero fee-ticket">
            <div className="fee-ticket-bar">
              <span>{policy.label}{discount ? ' · 50% 감면' : ''}</span>
              <strong>{breakdown ? formatDuration(breakdown.durationMs) : '0분'} 이용</strong>
            </div>
            <div className="fee-ticket-body">
              <span className="fee-ticket-caption">{exitCaption}</span>
              <div className="fee-amount-row">
                <strong className="fee">{breakdown ? `${formatNumber(breakdown.fee)}원` : '—'}</strong>
                {discount && breakdown && breakdown.rawFee > 0 && <span className="fee-strike">정가 {formatNumber(breakdown.rawFee)}원</span>}
              </div>
              {breakdown?.isFreeGrace && (
                <p className="fee-hint">
                  입차 후 10분 이내는 무료입니다. 위에서 <strong>+2시간 / +3시간 / +4시간</strong>을 눌러 예상 요금을 미리 확인해 보세요.
                </p>
              )}
            </div>
          </div>

          {savedMemo ? (
            <div className="saved-summary-box">
              <span className="saved-badge">저장된 내 차 위치</span>
              <strong>{savedMemo.lotName}</strong>
              <p>{savedMemo.notes || '상세 메모 없음'}</p>
            </div>
          ) : (
            <p className="muted">아래(또는 오른쪽)에서 주차 구역을 저장하면 이 기기 브라우저에만 저장되며 서버로 전송되지 않습니다.</p>
          )}

          <div className="fee-footer">
            <p className="muted">{policy.description} · 첫 10분 무료</p>
            <p className="muted">50% 감면 대상: 경차 · 저공해 · 다자녀(2자녀 이상) · 장애인 · 국가유공자</p>
            <a href={SOURCES.fees} target="_blank" rel="noreferrer">공식 요금 기준 확인 <ExternalLink size={13} /></a>
          </div>
        </div>

        <form className="panel settings" onSubmit={handleSubmit}>
          <h2>내 주차 위치 기록</h2>
          <label>주차한 구역
            <select
              value={isPresetZone ? lotName : '__custom__'}
              onChange={e => {
                if (e.target.value !== '__custom__') setLotName(e.target.value);
              }}
            >
              {GATES.map(gate => (
                <optgroup key={gate.name} label={`${gate.name} (${gate.areas})`}>
                  {ZONE_PICKER_OPTIONS.filter(opt => opt.gate === gate.name).map(opt => (
                    <option key={opt.id} value={opt.label}>{opt.label}</option>
                  ))}
                </optgroup>
              ))}
              {!isPresetZone && <option value="__custom__">{lotName}</option>}
            </select>
          </label>
          <label>상세 위치 메모 (선택)
            <input placeholder="예: 지하 1층 B-14 기둥 앞" value={spotNotes} onChange={e => setSpotNotes(e.target.value)} maxLength={160} />
          </label>
          <label>입차 시각 (한국 시간)
            <input type="datetime-local" value={entry} onChange={e => updateEntry(e.target.value)} required />
          </label>
          <div className="quick-entry-row" role="group" aria-label="입차 시각 빠른 입력">
            {ENTRY_OFFSETS.map(([mins, label]) => (
              <button key={mins} type="button" className="quick-time-btn" onClick={() => applyEntryOffset(mins)}>
                {label}
              </button>
            ))}
          </div>
          <div className="actions">
            <button type="submit" className="primary full-mobile"><Bookmark size={16} /> 이 브라우저에 위치 저장</button>
          </div>
          {feedback && <p className="feedback-text" role="status">{feedback}</p>}
        </form>
      </div>
    </section>
  );
}
