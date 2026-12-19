import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect } from 'expo-router';
import { onValue, ref } from 'firebase/database';
import { useCallback, useEffect, useRef, useState } from 'react';
import { WebView } from 'react-native-webview';
import { realtimeDB } from '../config/firebaseConfig';
import { isPrivateMode } from '../config/privacyConfig';
import {
  eventTimestampMs,
  getEventLocation,
  isMpuImpactEvent,
  isSosEvent,
  type EventLocation,
} from '../utils/helmetEventUtils';

type MapLocation = EventLocation & { timestamp: number };

export function useExploreMap() {
  const [isDark, setIsDark] = useState(false);
  const [activeHelmetId, setActiveHelmetId] = useState<string | null>(null);
  const [activeHelmetName, setActiveHelmetName] = useState('Nón bảo hiểm');
  const [location, setLocation] = useState<MapLocation>(() =>
    isPrivateMode
      ? { lat: 0, lng: 0, timestamp: 0, isLastKnown: false }
      : { lat: 10.8231, lng: 106.6297, timestamp: 0, isLastKnown: false },
  );
  const webViewRef = useRef<WebView>(null);

  useFocusEffect(
    useCallback(() => {
      AsyncStorage.getItem('helmetId').then(setActiveHelmetId);
      AsyncStorage.getItem('helmetName').then((name) => {
        if (name) setActiveHelmetName(name);
      });
      AsyncStorage.getItem('appSettings').then((saved) => {
        if (saved) {
          try {
            setIsDark(JSON.parse(saved).darkMode === true);
          } catch {}
        }
      });
    }, []),
  );

  useEffect(() => {
    if (!activeHelmetId) return;
    setLocation(isPrivateMode
      ? { lat: 0, lng: 0, timestamp: 0, isLastKnown: false }
      : { lat: 10.8231, lng: 106.6297, timestamp: 0, isLastKnown: false },
    );

    const locationRef = isPrivateMode
      ? ref(realtimeDB, `Events/${activeHelmetId}`)
      : ref(realtimeDB, `Devices/${activeHelmetId}/telemetry`);

    const unsubscribe = onValue(locationRef, (snapshot) => {
      const data = snapshot.val();
      if (!data || typeof data !== 'object') {
        if (isPrivateMode) setLocation({ lat: 0, lng: 0, timestamp: 0, isLastKnown: false });
        return;
      }

      let newLocation: MapLocation | null = null;
      if (isPrivateMode) {
        const relevantEvents = Object.values(data as Record<string, Record<string, any>>)
          .filter((event) => event && typeof event === 'object' && (isSosEvent(event) || isMpuImpactEvent(event)))
          .map((event) => ({
            coordinates: getEventLocation(event),
            timestamp: eventTimestampMs(event),
          }))
          .filter((entry) => entry.coordinates !== null)
          .sort((first, second) => second.timestamp - first.timestamp);

        const latestEvent = relevantEvents[0];
        if (latestEvent?.coordinates) {
          newLocation = {
            ...latestEvent.coordinates,
            timestamp: latestEvent.timestamp || latestEvent.coordinates.capturedAtMs || Date.now(),
          };
        }
      } else {
        const coordinates = getEventLocation(data);
        if (coordinates) {
          const rawTimestamp = Number(data.last_update ?? data.updated_at ?? Date.now());
          newLocation = {
            ...coordinates,
            timestamp: rawTimestamp > 0 && rawTimestamp < 1_000_000_000_000
              ? rawTimestamp * 1000
              : rawTimestamp,
          };
        }
      }

      if (!newLocation) {
        if (isPrivateMode) setLocation({ lat: 0, lng: 0, timestamp: 0, isLastKnown: false });
        return;
      }
      setLocation(newLocation);

      webViewRef.current?.injectJavaScript(`
        if (window.updateLocation) {
          window.updateLocation(${newLocation.lat}, ${newLocation.lng});
        }
        true;
      `);
    });

    return unsubscribe;
  }, [activeHelmetId]);

  return { isDark, activeHelmetId, activeHelmetName, location, webViewRef };
}
