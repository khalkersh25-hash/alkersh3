
export interface WorkerEntry {
  id: string; // Unique ID for React key prop
  name: string;
  hours: number;
  received: number;
  note: string;
}

export interface DayData {
  rate: number;
  rows: WorkerEntry[];
}

export interface Database {
  [dateKey: string]: DayData;
}

export interface Settings {
  defaultRate?: number;
}

export interface CleanSuggestion {
  primary_name: string;
  duplicates: string[];
}

export interface StatementRow extends WorkerEntry {
    date: string;
    wage: number;
    due: number;
}
