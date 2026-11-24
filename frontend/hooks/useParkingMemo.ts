import { useEffect, useMemo, useState } from 'react';
import { formatDateTimeShort, parseKoreaDateTime, toKoreaDateTimeInput } from '../domain/calendar';
import { GATES, PARKING_ZONES } from '../domain/constants';
import { calculateParkingFee } from '../domain/parkingFee';
import type { VehicleType } from '../domain/parkingFee';
import { parkingMemoStore } from '../services/storage';
import type { SavedParkingMemo } from '../services/storage';

export type DurationPreset = 'now' | '2' | '3' | '4' | '6' | 'custom';

export interface MemoPrefill {
  readonly lotName: string;
  readonly entry: string;
  readonly exit: string;
  readonly notes: string;
  readonly token: number;
}

export const ZONE_PICKER_OPTIONS = Object.freeze(
  PARKING_ZONES.map(zone => ({
    id: zone.id,
    label: `${GATES[zone.gateIndex].name} · ${zone.title}`,
    gate: GATES[zone.gateIndex].name,
  })),
);

export function useParkingMemo(prefill: MemoPrefill | null = null) {
  const [savedMemo, setSavedMemo] = useState<SavedParkingMemo | null>(() => parkingMemoStore.read());
  const [now, setNow] = useState(Date.now);
  const [lotName, setLotName] = useState(() => savedMemo?.lotName || ZONE_PICKER_OPTIONS[1].label);
  const [spotNotes, setSpotNotes] = useState(() => savedMemo?.notes || '');
  const [entry, setEntry] = useState(() => savedMemo?.entry ?? toKoreaDateTimeInput(Date.now()));
  const [vehicle, setVehicle] = useState<VehicleType>(() => savedMemo?.vehicle ?? 'small');
  const [discount, setDiscount] = useState(() => Boolean(savedMemo?.discount));
  const [durationPreset, setDurationPreset] = useState<DurationPreset>('now');
  const [customExit, setCustomExit] = useState(() => toKoreaDateTimeInput(Date.now() + 3 * 3_600_000));
  const [feedback, setFeedback] = useState('');

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 5_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!prefill) return;
    if (prefill.lotName) setLotName(prefill.lotName);
    if (prefill.notes) setSpotNotes(prefill.notes);
    if (prefill.entry) setEntry(prefill.entry);
    if (prefill.exit) {
      setCustomExit(prefill.exit);
      setDurationPreset('custom');
    }
    setFeedback('예측 일정의 입·출차 시각을 요금 계산기에 반영했어요.');
  }, [prefill]);

  const entryTs = entry ? parseKoreaDateTime(entry) : NaN;
  const hasValidEntry = Number.isFinite(entryTs);

  function selectVehicle(nextVehicle: VehicleType) {
    setVehicle(nextVehicle);
    if (savedMemo) {
      const updated: SavedParkingMemo = { ...savedMemo, vehicle: nextVehicle };
      setSavedMemo(updated);
      parkingMemoStore.save(updated);
    }
  }

  function selectDiscount(nextDiscount: boolean) {
    setDiscount(nextDiscount);
    if (savedMemo) {
      const updated: SavedParkingMemo = { ...savedMemo, discount: nextDiscount };
      setSavedMemo(updated);
      parkingMemoStore.save(updated);
    }
  }

  function updateEntry(nextEntry: string) {
    const currentTime = Date.now();
    setNow(currentTime);
    setEntry(nextEntry);
    const nextTs = parseKoreaDateTime(nextEntry);
    if (Number.isFinite(nextTs)) {
      if (nextTs > currentTime && durationPreset === 'now') {
        setDurationPreset('3');
      }
      const exitTs = parseKoreaDateTime(customExit);
      if (!Number.isFinite(exitTs) || exitTs <= nextTs) {
        setCustomExit(toKoreaDateTimeInput(nextTs + 3 * 3_600_000));
      }
    }
  }

  function applyEntryOffset(minutesAgo: number) {
    updateEntry(toKoreaDateTimeInput(Date.now() - minutesAgo * 60_000));
  }

  function selectDurationPreset(preset: DurationPreset) {
    if (preset === 'now') setNow(Date.now());
    setDurationPreset(preset);
    if (preset === 'custom' && hasValidEntry) {
      setCustomExit(toKoreaDateTimeInput(entryTs + 3 * 3_600_000));
    }
  }

  function saveMemo(): void {
    const currentTime = Date.now();
    const timestamp = parseKoreaDateTime(entry);
    if (!lotName.trim() || !Number.isFinite(timestamp) || timestamp > currentTime + 60_000) {
      setFeedback('실제 주차 위치 저장은 현재 시각 이전의 입차 시각만 가능합니다. (미래 시각은 위에서 요금 미리 계산 가능)');
      return;
    }
    const next: SavedParkingMemo = {
      lotName: lotName.trim(),
      notes: spotNotes.trim(),
      entry,
      vehicle,
      discount,
    };
    if (parkingMemoStore.save(next)) {
      setSavedMemo(next);
      setNow(currentTime);
      setFeedback('이 브라우저에 내 주차 위치를 저장했어요.');
    } else {
      setFeedback('브라우저 저장소에 접근할 수 없습니다.');
    }
  }

  function clearMemo(): void {
    if (parkingMemoStore.clear()) {
      setSavedMemo(null);
      setSpotNotes('');
      setFeedback('저장한 주차 위치를 삭제했어요.');
    } else {
      setFeedback('브라우저 저장소에서 위치를 삭제할 수 없습니다.');
    }
  }

  const calculation = useMemo(() => {
    if (!hasValidEntry) {
      return {
        exitCaption: '입차 시각을 선택해 주세요',
        breakdown: null,
      };
    }

    let exitTs = now;
    let exitCaption = '현재 시각 기준';
    if (durationPreset === 'now') {
      if (entryTs > now) {
        return { exitCaption: '미래 입차 시각 · 이용 시간 선택', breakdown: null };
      } else {
        exitTs = now;
        exitCaption = '현재 시각 기준';
      }
    } else if (durationPreset === 'custom') {
      const parsed = parseKoreaDateTime(customExit);
      if (Number.isFinite(parsed) && parsed > entryTs) {
        exitTs = parsed;
        exitCaption = `${formatDateTimeShort(parsed)} 출차 예정`;
      } else {
        return { exitCaption: '출차 시각을 입차 이후로 선택', breakdown: null };
      }
    } else {
      const hrs = Number(durationPreset);
      exitTs = entryTs + hrs * 3_600_000;
      exitCaption = `입차 +${hrs}시간 (${formatDateTimeShort(exitTs)} 출차)`;
    }

    return {
      exitCaption,
      breakdown: calculateParkingFee({ entryTs, exitTs, vehicle, halfDiscount: discount }),
    };
  }, [hasValidEntry, entryTs, now, durationPreset, customExit, vehicle, discount]);

  return {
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
    exitCaption: calculation.exitCaption,
    breakdown: calculation.breakdown,
  };
}
