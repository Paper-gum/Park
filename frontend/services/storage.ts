import type { VehicleType } from '../domain/parkingFee.ts';

export interface SavedParkingMemo {
  readonly lotName: string;
  readonly notes: string;
  readonly entry: string;
  readonly vehicle: VehicleType;
  readonly discount: boolean;
}

/**
 * Encapsulated browser repository for persisted parked-car memos.
 * Isolates localStorage I/O, legacy schema normalization, and error handling.
 */
export class ParkingMemoStore {
  readonly #storageKey: string;

  constructor(storageKey = 'olympic_park_my_car') {
    this.#storageKey = storageKey;
  }

  read(): SavedParkingMemo | null {
    try {
      const raw = globalThis.localStorage?.getItem(this.#storageKey);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (typeof parsed?.lotName !== 'string' || !parsed.lotName.trim()) return null;

      // Backward-compatible merge of legacy fields (level, spotNumber, notes)
      const mergedNotes = [parsed.level, parsed.spotNumber, parsed.notes]
        .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
        .join(' · ');

      return {
        lotName: parsed.lotName.trim(),
        notes: mergedNotes,
        entry: typeof parsed.entry === 'string' ? parsed.entry : '',
        vehicle: parsed.vehicle === 'large' ? 'large' : 'small',
        discount: Boolean(parsed.discount),
      };
    } catch {
      return null;
    }
  }

  save(memo: SavedParkingMemo): boolean {
    try {
      globalThis.localStorage?.setItem(this.#storageKey, JSON.stringify(memo));
      return true;
    } catch {
      return false;
    }
  }

  clear(): boolean {
    try {
      globalThis.localStorage?.removeItem(this.#storageKey);
      return true;
    } catch {
      return false;
    }
  }
}

export const parkingMemoStore = new ParkingMemoStore();
