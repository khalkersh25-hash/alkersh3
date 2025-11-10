import { KEY_DB, KEY_SETTINGS, KEY_WORKERS } from '../constants';
import { Database, DayData, Settings, WorkerEntry } from '../types';

// Helper to handle potential JSON parsing errors
const safeJsonParse = <T,>(item: string | null, fallback: T): T => {
  if (item === null) return fallback;
  try {
    return JSON.parse(item) as T;
  } catch (error) {
    console.error("Failed to parse JSON from localStorage", error);
    return fallback;
  }
};

export const storageService = {
  readDb(): Database {
    return safeJsonParse<Database>(localStorage.getItem(KEY_DB), {});
  },

  writeDb(db: Database) {
    // Before writing, remove the temporary 'id' from worker entries
    // FIX: Use 'any' to avoid type conflict when removing 'id' property.
    const dbToStore: any = {};
    for (const key in db) {
        if (Object.prototype.hasOwnProperty.call(db, key)) {
            const dayData = db[key];
            dbToStore[key] = {
                ...dayData,
                rows: dayData.rows.map(({ id, ...rest }) => rest),
            };
        }
    }
    localStorage.setItem(KEY_DB, JSON.stringify(dbToStore));
  },

  readSettings(): Settings {
    return safeJsonParse<Settings>(localStorage.getItem(KEY_SETTINGS), {});
  },

  writeSettings(settings: Settings) {
    localStorage.setItem(KEY_SETTINGS, JSON.stringify(settings));
  },

  readWorkers(): string[] {
    return safeJsonParse<string[]>(localStorage.getItem(KEY_WORKERS), []);
  },

  writeWorkers(workers: string[]) {
    const uniqueWorkers = Array.from(new Set(workers.filter(Boolean)));
    localStorage.setItem(KEY_WORKERS, JSON.stringify(uniqueWorkers));
  },
};
