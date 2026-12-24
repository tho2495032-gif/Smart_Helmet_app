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

const EMPTY_PRIVATE_LOCATION: MapLocation = { lat: 0, lng: 0, timestamp: 0, isLastKnown: false };
const DEFAULT_PUBLIC_LOCATION: MapLocation = { lat: 10.8231, lng: 106.6297, timestamp: 0, isLastKnown: false };

export function useExploreMap() {
  const [isDark, setIsDark] = useState(false);
  const [activeHelmetId, setActiveHelmetId] = useState<string | null>(null);
  const [activeHelmetName, setActiveHelmetName] = useState('Nón bảo hiểm');
  const [location, setLocation] = useState<MapLocation>(() =>
    isPrivateMode ? EMPTY_PRIVATE_LOCATION : DEFAULT_PUBLIC_LOCATION,
  );
  const webViewRef = useRef<WebView>(null);
  const latestLocationRef = useRef<MapLocation>(location);
  latestLocationRef.current = location;

  const syncMapLocation = useCallback(() => {
    const currentLocation = latestLocationRef.current;
    const hasValidLocation =
      (!isPrivateMode || currentLocation.timestamp > 0) &&
      Number.isFinite(currentLocation.lat) &&
      Number.isFinite(currentLocation.lng) &&
      !(currentLocation.lat === 0 && currentLocation.lng === 0);

    if (hasValidLocation) {
      webViewRef.current?.injectJavaScript(`
        if (window.updateLocation) {
          window.updateLocation(${currentLocation.lat}, ${currentLocation.lng});
        }
        true;
      `);
    } else {
      webViewRef.current?.injectJavaScript(`
        if (window.clearLocation) {
          window.clearLocation();
        }
        true;
      `);
    }
  }, []);

  useEffect(() => {
    syncMapLocation();
  }, [location, syncMapLocation]);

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
    setLocation(isPrivateMode ? EMPTY_PRIVATE_LOCATION : DEFAULT_PUBLIC_LOCATION);

    const locationRef = isPrivateMode
      ? ref(realtimeDB, `Events/${activeHelmetId}`)
      : ref(realtimeDB, `Devices/${activeHelmetId}/telemetry`);

    const unsubscribe = onValue(locationRef, (snapshot) => {
      const data = snapshot.val();
      if (!data || typeof data !== 'object') {
        if (isPrivateMode) setLocation(EMPTY_PRIVATE_LOCATION);
        return;
      }

      let newLocation: MapLocation | null = null;
      if (isPrivateMode) {
        const relevantEvents = Object.entries(data as Record<string, Record<string, any>>)
          .map(([eventId, event], index) => ({ eventId, event, index }))
          .filter(({ event }) => event && typeof event === 'object' && (isSosEvent(event) || isMpuImpactEvent(event)))
          .map(({ eventId, event, index }) => ({
            eventId,
            index,
            coordinates: getEventLocation(event),
            timestamp: eventTimestampMs(event),
          }))
          .filter((entry) => entry.coordinates !== null)
          .sort((first, second) => {
            if (second.timestamp !== first.timestamp) {
              return second.timestamp - first.timestamp;
            }
            if (second.eventId !== first.eventId) {
              return second.eventId > first.eventId ? 1 : -1;
            }
            return second.index - first.index;
          });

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
        if (isPrivateMode) setLocation(EMPTY_PRIVATE_LOCATION);
        return;
      }
      setLocation(newLocation);
    });

    return unsubscribe;
  }, [activeHelmetId]);

  return { isDark, activeHelmetId, activeHelmetName, location, webViewRef, syncMapLocation };
}
