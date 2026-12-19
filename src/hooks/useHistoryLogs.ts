import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect } from 'expo-router';
import { onValue, ref } from 'firebase/database';
import { useCallback, useState } from 'react';
import { realtimeDB } from '../config/firebaseConfig';
import { isPrivateMode } from '../config/privacyConfig';
import {
  eventTimestampMs,
  getEventLocation,
  isAlcoholEvent,
  isMpuImpactEvent,
  isSosEvent,
} from '../utils/helmetEventUtils';
import type { HistoryEvent } from '../types/history';

export function useHistoryLogs() {
  const [logs, setLogs] = useState<HistoryEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [isDark, setIsDark] = useState(false);
  const [currentHelmetId, setCurrentHelmetId] = useState('Helmet_001');

  useFocusEffect(
    useCallback(() => {
      setLoading(true);

      AsyncStorage.getItem('helmetId').then((id) => {
        if (id) setCurrentHelmetId(id);
      });

      AsyncStorage.getItem('appSettings').then((saved) => {
        if (saved) {
          try {
            setIsDark(JSON.parse(saved).darkMode === true);
          } catch {}
        }
      });

      const eventsRef = ref(realtimeDB, 'Events');
      const unsubscribe = onValue(
        eventsRef,
        (snapshot) => {
          const data = snapshot.val();
          if (data && typeof data === 'object') {
            const events: HistoryEvent[] = [];

            Object.keys(data).forEach((helmetId) => {
              const helmetEvents = data[helmetId];
              if (!helmetEvents || typeof helmetEvents !== 'object') return;

              Object.keys(helmetEvents).forEach((eventId) => {
                const rawEvent = helmetEvents[eventId];
                if (!rawEvent || typeof rawEvent !== 'object') return;

                const event: HistoryEvent & Record<string, any> = {
                  id: eventId,
                  helmet_id: helmetId,
                  ...rawEvent,
                };
                event.type = event.type ?? event.event ?? event.event_name ?? event.name ?? event.source_event;
                event.message = event.message ?? event.note;
                event.timestamp = eventTimestampMs(event);

                if (isPrivateMode) {
                  if (isAlcoholEvent(event)) return;
                  delete event.value;
                  delete event.alcohol_raw;
                  delete event.alcoholRaw;
                  delete event.alcohol_level;
                  delete event.alcohol_voltage;

                  const locationAllowed = isSosEvent(event) || isMpuImpactEvent(event);
                  const location = locationAllowed ? getEventLocation(event) : null;
                  if (location) {
                    event.lat = location.lat;
                    event.lng = location.lng;
                    event.location_is_last_known = location.isLastKnown;
                    event.location_captured_at_ms = location.capturedAtMs;
                  } else {
                    delete event.lat;
                    delete event.lng;
                  }
                } else {
                  const location = getEventLocation(event);
                  if (location) {
                    event.lat = location.lat;
                    event.lng = location.lng;
                    event.location_is_last_known = location.isLastKnown;
                    event.location_captured_at_ms = location.capturedAtMs;
                  } else {
                    delete event.lat;
                    delete event.lng;
                  }
                }

                delete event.last_known_location;
                delete event.gps;
                events.push(event);
              });
            });

            events.sort((first, second) => (second.timestamp || 0) - (first.timestamp || 0));
            setLogs(events);
          } else {
            setLogs([]);
          }
          setLoading(false);
        },
        () => {
          setLogs([]);
          setLoading(false);
        },
      );

      return () => unsubscribe();
    }, []),
  );

  return { logs, loading, isDark, currentHelmetId };
}
