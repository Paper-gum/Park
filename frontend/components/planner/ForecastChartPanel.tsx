import { useState } from 'react';
import { Area, CartesianGrid, ComposedChart, Line, ReferenceArea, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatNumber, hourLabel } from '../../domain/calendar';
import { CAPACITY } from '../../domain/constants';
import { findFastestSurgeWindow, formatRemainingSpots } from '../../domain/congestion';
import type { HourlyChartPoint } from '../../domain/congestion';

interface ForecastChartPanelProps {
  readonly chart: readonly HourlyChartPoint[];
  readonly hasData: boolean;
  readonly historyLoaded: boolean;
  readonly historyError: boolean;
  readonly date: string;
  readonly dateIsHoliday: boolean;
  readonly hasEvent: boolean;
  readonly validWindow: boolean;
  readonly arrivalHour: number;
  readonly endHour: number;
  readonly currentHour?: number | null;
}

export function ForecastChartPanel({
  chart,
  hasData,
  historyLoaded,
  historyError,
  date,
  dateIsHoliday,
  hasEvent,
  validWindow,
  arrivalHour,
  endHour,
  currentHour = null,
}: ForecastChartPanelProps) {
  const [chartMetric, setChartMetric] = useState<'available' | 'cars'>('available');
  const fastestSurge = hasData ? findFastestSurgeWindow(chart) : null;

  return (
    <section className="panel forecast" aria-labelledby="forecast-title">
      <div className="section-heading chart-head-row">
        <div>
          <h2 id="forecast-title">{chartMetric === 'available' ? '시간대별 예상 남은 자리' : '시간대별 예상 주차대수'}</h2>
          <span className="muted">
            {date}{dateIsHoliday ? ' (공휴일)' : ''} · 공원 전체 기준 ({formatNumber(CAPACITY.parkTotal)}면)
          </span>
        </div>
        <div className="metric-toggle" role="group" aria-label="그래프 표시 기준">
          <button type="button" aria-pressed={chartMetric === 'available'} onClick={() => setChartMetric('available')}>남은 자리</button>
          <button type="button" aria-pressed={chartMetric === 'cars'} onClick={() => setChartMetric('cars')}>주차 대수</button>
        </div>
      </div>

      {hasData ? (
        <>
          {fastestSurge && (
            <div className="surge-highlight-bar" role="status">
              <strong>가장 빠르게 늘어나는 1시간:</strong>{' '}
              <span>
                {fastestSurge.fromTime} → {fastestSurge.toTime} (+{formatNumber(fastestSurge.deltaCars)}대 ·{' '}
                {formatNumber(fastestSurge.fromCars)}→{formatNumber(fastestSurge.toCars)}대)
              </span>
            </div>
          )}
          <div className="chart-key">
            <span><i className={chartMetric === 'available' ? 'green' : ''} />{chartMetric === 'available' ? '선택 조건 남은 자리' : '선택 조건 주차 대수'}</span>
            <span><i />공연 없는 날 평균</span>
            <span><i />변동 폭(20~80%)</span>
            {fastestSurge && <span><i className="surge" />가장 빠른 1시간 급증</span>}
          </div>
          <div className="chart" role="img" aria-label="시간대별 예상 남은 자리 및 주차대수 차트">
            <ResponsiveContainer width="100%" height={280}>
              <ComposedChart data={[...chart]} margin={{ top: 14, right: 12, bottom: 0, left: 0 }}>
                <CartesianGrid vertical={false} stroke="#e6edf5" />
                <XAxis dataKey="time" tick={{ fill: '#5b6b82', fontSize: 11 }} tickLine={false} axisLine={false} minTickGap={18} />
                <YAxis width={46} tickFormatter={formatNumber} tick={{ fill: '#5b6b82', fontSize: 11 }} tickLine={false} axisLine={false} />
                <Tooltip
                  contentStyle={{ borderRadius: 10, borderColor: '#d7e2ee', backgroundColor: '#ffffff', color: '#0f172a', boxShadow: '0 8px 24px rgba(15,23,42,0.12)' }}
                  labelStyle={{ color: '#0f172a', fontWeight: 700, marginBottom: 4 }}
                  itemStyle={{ color: '#334155', fontSize: 12 }}
                  formatter={(value) => {
                    const unit = chartMetric === 'available' ? '자리' : '대';
                    if (value === null || value === undefined) return '자료 부족';
                    return Array.isArray(value)
                      ? `${formatNumber(Number(value[0]))}~${formatNumber(Number(value[1]))}${unit}`
                      : `${formatNumber(Number(value))}${unit}`;
                  }}
                />
                {fastestSurge && (
                  <ReferenceArea
                    x1={fastestSurge.fromTime}
                    x2={fastestSurge.toTime}
                    fill="#fed7aa"
                    fillOpacity={0.45}
                    stroke="#ea580c"
                    strokeDasharray="3 3"
                  />
                )}
                {currentHour !== null && (
                  <ReferenceLine
                    x={hourLabel(currentHour)}
                    stroke="#7c3aed"
                    strokeDasharray="3 3"
                    label={{ value: '지금', fill: '#6d28d9', fontSize: 11, fontWeight: 700, position: 'insideTopLeft' }}
                  />
                )}
                {hasEvent && validWindow && (
                  <ReferenceLine
                    x={hourLabel(arrivalHour)}
                    stroke="#ea580c"
                    strokeDasharray="4 3"
                    label={{ value: '시작', fill: '#c2410c', fontSize: 11, fontWeight: 700, position: 'insideTopRight' }}
                  />
                )}
                {hasEvent && validWindow && endHour < 24 && (
                  <ReferenceLine
                    x={hourLabel(endHour)}
                    stroke="#0f766e"
                    strokeDasharray="4 3"
                    label={{ value: '종료', fill: '#0f766e', fontSize: 11, fontWeight: 700, position: 'insideTopRight' }}
                  />
                )}
                <Area
                  type="monotone"
                  dataKey={chartMetric === 'available' ? 'availableRange' : 'range'}
                  name="변동 폭(20~80%)"
                  fill={chartMetric === 'available' ? '#ccfbf1' : '#dbeafe'}
                  fillOpacity={0.75}
                  stroke="none"
                  isAnimationActive={false}
                />
                <Line
                  type="monotone"
                  dataKey={chartMetric === 'available' ? 'baseAvailable' : 'baseline'}
                  name="공연 없는 날"
                  stroke="#94a3b8"
                  strokeDasharray="6 4"
                  strokeWidth={2}
                  dot={false}
                  isAnimationActive={false}
                />
                <Line
                  type="monotone"
                  dataKey={chartMetric === 'available' ? 'available' : 'cars'}
                  name={chartMetric === 'available' ? '예상 남은 자리' : '예상 주차 대수'}
                  stroke={chartMetric === 'available' ? '#0f766e' : '#2563eb'}
                  strokeWidth={3}
                  dot={false}
                  isAnimationActive={false}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
          <p className="scope-note">
            남은 자리는 올림픽공원 공식 전체 수용 기준({formatNumber(CAPACITY.parkTotal)}면)에서 2025년 관측 기반 예상 주차대수를 뺀 추정치입니다. (지도 실시간 집계 {formatNumber(CAPACITY.liveThreeGates)}면은 동2·남2·북2문 3개 출입문 기준)
          </p>
          <details className="hour-list">
            <summary>{chartMetric === 'available' ? '시간대별 예상 남은 자리 표로 보기' : '시간대별 예상 주차대수 표로 보기'}</summary>
            <div className="hours">
              {chart.map(item => (
                <div key={item.time}>
                  <span>{item.time}</span>
                  <strong>
                    {item.cars === null
                      ? '자료 부족'
                      : chartMetric === 'available'
                        ? formatRemainingSpots(item.cars)
                        : `${formatNumber(item.cars)}대`}
                  </strong>
                </div>
              ))}
            </div>
          </details>
        </>
      ) : (
        <div className="empty-chart">
          {historyError ? '관측 기록을 불러오지 못했습니다.' : historyLoaded ? '방문 조건을 확인해 주세요.' : '과거 관측 기록을 불러오는 중...'}
        </div>
      )}
    </section>
  );
}
