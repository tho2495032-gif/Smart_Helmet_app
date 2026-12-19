export type HistoryEvent = {
  id: string;
  helmet_id?: string;
  type?: string;
  severity?: string;
  event_name?: string;
  name?: string;
  source_event?: string;
  timestamp?: number;
  occurred_at_ms?: number;
  lat?: number;
  lng?: number;
  location_is_last_known?: boolean;
  location_captured_at_ms?: number;
  last_known_location?: {
    lat?: number;
    lng?: number;
    lon?: number;
    captured_at_ms?: number;
    valid?: boolean | number;
  };
  gps?: {
    lat?: number;
    lng?: number;
    lon?: number;
    valid?: boolean | number;
  };
  impact_force?: number | string;
  value?: number | string;
  sensor?: string;
  message?: string;
  event?: string;
  note?: string;
  alcohol_level?: number | string;
};
