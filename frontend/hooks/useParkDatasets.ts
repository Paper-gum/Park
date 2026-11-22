import { useEffect, useMemo, useState } from 'react';
import { koreaDate } from '../domain/calendar';
import type { TransferParkingDataset } from '../domain/transferParking';
import { parkApi } from '../services/apiClient';
import type { EventScheduleDataset, HistoryDataset, OfficialEvent } from '../services/apiClient';
import { ParkingCongestionModel } from '../services/parkingModel';

export interface ParkDatasetsState {
  readonly history: HistoryDataset | null;
  readonly historyError: boolean;
  readonly schedule: EventScheduleDataset | null;
  readonly scheduleError: boolean;
  readonly transferParking: TransferParkingDataset | null;
  readonly upcomingEvents: readonly OfficialEvent[];
  readonly model: ParkingCongestionModel | null;
}

export function useParkDatasets(): ParkDatasetsState {
  const [history, setHistory] = useState<HistoryDataset | null>(null);
  const [historyError, setHistoryError] = useState(false);
  const [schedule, setSchedule] = useState<EventScheduleDataset | null>(null);
  const [scheduleError, setScheduleError] = useState(false);
  const [transferParking, setTransferParking] = useState<TransferParkingDataset | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    parkApi
      .fetchHistoryDataset(controller.signal)
      .then(data => {
        if (!controller.signal.aborted) setHistory(data);
      })
      .catch(() => {
        if (!controller.signal.aborted) setHistoryError(true);
      });

    parkApi
      .fetchEventSchedule(controller.signal)
      .then(data => {
        if (!controller.signal.aborted) setSchedule(data);
      })
      .catch(() => {
        if (!controller.signal.aborted) setScheduleError(true);
      });

    parkApi
      .fetchTransferParking(controller.signal)
      .then(data => {
        if (!controller.signal.aborted) setTransferParking(data);
      })
      .catch(() => {
        // Optional cross-agency dataset; keep core planner functional if unavailable
      });

    return () => controller.abort();
  }, []);

  const today = koreaDate();
  const upcomingEvents = useMemo(
    () =>
      (schedule?.events ?? [])
        .filter(event => event.endDate >= today)
        .sort((a, b) => a.startDate.localeCompare(b.startDate)),
    [schedule, today],
  );

  const model = useMemo(() => (history ? new ParkingCongestionModel(history.rows) : null), [history]);

  return { history, historyError, schedule, scheduleError, transferParking, upcomingEvents, model };
}
