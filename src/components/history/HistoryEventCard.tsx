import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import type { HistoryEvent } from '../../types/history';
import { getEventColor } from '../../utils/eventHelpers';
import { isPrivateMode } from '../../config/privacyConfig';

type Props = {
  event: HistoryEvent;
  currentHelmetId: string;
  theme: { card: string; text: string; subText: string };
  onOpenMap: (latitude: number, longitude: number) => void;
};

export default function HistoryEventCard({ event, currentHelmetId, theme, onOpenMap }: Props) {
  const isDanger = event.severity === 'danger' || event.severity === 'critical';
  const accentColor = getEventColor(event.type, event.severity);
  const hasPrivateSafeMetric = event.impact_force || event.sensor || event.message;
  const hasLocation = Number.isFinite(event.lat) && Number.isFinite(event.lng);
  const timestamp = event.timestamp
    ? new Date(event.timestamp).toLocaleString('vi-VN')
    : 'Chưa có thời gian';
  const locationCapturedAt = event.location_captured_at_ms
    ? new Date(event.location_captured_at_ms).toLocaleString('vi-VN')
    : null;

  return (
    <View style={[styles.card, { backgroundColor: theme.card, borderLeftColor: accentColor }]}>
      <View style={styles.personRow}>
        <View style={[styles.colorDot, { backgroundColor: accentColor }]} />
        <Text style={[styles.personName, { color: theme.subText }]}>
          {event.helmet_id === currentHelmetId
            ? `Đang chọn (${event.helmet_id})`
            : event.helmet_id}
        </Text>
      </View>

      <View style={styles.cardHeader}>
        <Ionicons name={isDanger ? 'alert-circle' : 'warning'} size={22} color={accentColor} />
        <Text style={[styles.statusText, { color: accentColor }]}>
          {event.type || 'Sự cố an toàn'}
        </Text>
      </View>

      {(isPrivateMode ? hasPrivateSafeMetric : event.impact_force || event.value || event.sensor || event.message) && (
        <View style={styles.metricRow}>
          {event.message && <Badge text={event.message} />}
          {!isPrivateMode && event.value != null && <Badge text={`Nồng độ: ${event.value}`} />}
          {event.impact_force != null && <Badge text={`Lực va đập: ${event.impact_force}`} />}
          {event.sensor && <Badge text={`Cảm biến: ${event.sensor}`} sensor />}
        </View>
      )}

      <View style={styles.timeRow}>
        <Ionicons name="time-outline" size={15} color={theme.subText} />
        <Text style={[styles.timeText, { color: theme.subText }]}>{timestamp}</Text>
      </View>

      {hasLocation && (
        <View style={styles.locationRow}>
          <Ionicons name="location-outline" size={18} color="#1683F8" />
          <View style={styles.locationTextContainer}>
            <Text style={styles.locationLabel}>
              {event.location_is_last_known ? 'Vị trí GPS gần nhất' : 'Tọa độ sự kiện'}
            </Text>
            <Text style={[styles.locationCoordinates, { color: theme.text }]}>
              {event.lat!.toFixed(6)}, {event.lng!.toFixed(6)}
            </Text>
            {event.location_is_last_known && locationCapturedAt && (
              <Text style={[styles.locationTime, { color: theme.subText }]}>Ghi nhận vị trí: {locationCapturedAt}</Text>
            )}
          </View>
          <TouchableOpacity
            style={styles.locationMapButton}
            onPress={() => onOpenMap(event.lat!, event.lng!)}
            accessibilityRole="button"
            accessibilityLabel="Mở tọa độ sự kiện trên Google Maps"
            activeOpacity={0.75}
          >
            <Ionicons name="map-outline" size={20} color="#1683F8" />
          </TouchableOpacity>
        </View>
      )}
    </View>
  );
}

function Badge({ text, sensor = false }: { text: string; sensor?: boolean }) {
  return (
    <View style={sensor ? styles.badgeSensorBox : styles.badgeDangerBox}>
      <Text style={sensor ? styles.badgeSensorText : styles.badgeDangerText}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    padding: 16,
    borderRadius: 14,
    marginBottom: 14,
    borderLeftWidth: 5,
    elevation: 2,
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
  },
  personRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 8 },
  colorDot: { width: 10, height: 10, borderRadius: 5, marginRight: 8 },
  personName: { fontWeight: '700', fontSize: 14 },
  cardHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 10 },
  statusText: { flex: 1, fontSize: 16, fontWeight: 'bold', marginLeft: 8 },
  metricRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12, alignItems: 'center' },
  badgeDangerBox: { backgroundColor: '#FFEAEA', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8 },
  badgeDangerText: { color: '#D32F2F', fontSize: 13, fontWeight: '700' },
  badgeSensorBox: { backgroundColor: '#F0F0F0', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8 },
  badgeSensorText: { color: '#333333', fontSize: 13, fontWeight: '600' },
  timeRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginBottom: 12 },
  timeText: { fontSize: 13, fontWeight: '500' },
  locationRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 7, paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#707070' },
  locationTextContainer: { flex: 1 },
  locationLabel: { color: '#1683F8', fontSize: 12, fontWeight: '700' },
  locationCoordinates: { fontSize: 14, fontWeight: '600', marginTop: 3 },
  locationTime: { fontSize: 11, marginTop: 3 },
  locationMapButton: { width: 36, height: 36, borderRadius: 10, backgroundColor: 'rgba(22, 131, 248, 0.12)', alignItems: 'center', justifyContent: 'center', marginTop: 1 },
});
