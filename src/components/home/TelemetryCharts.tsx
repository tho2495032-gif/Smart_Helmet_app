import React from 'react';
import { Dimensions, StyleSheet, Text, View } from 'react-native';
import { LineChart } from 'react-native-chart-kit';

const chartWidth = Dimensions.get('window').width - 60;
const chartLabels = Array(30).fill('');
chartLabels[0] = '30 mẫu';
chartLabels[chartLabels.length - 1] = 'Mới nhất';

type Status = {
  alcohol_raw: number;
  alcohol_detected: boolean;
  accel_mag_g: number;
  gyro_mag_dps: number;
  fall_accident_alert: boolean;
  is_sos_pressed: boolean;
};

type Props = {
  status: Status;
  alcoholRawAvailable: boolean;
  alcoholHistory: number[];
  accelHistory: number[];
  gyroHistory: number[];
  updatedAt: number;
  isDark: boolean;
  theme: { card: string; chartBg: string; text: string; subText: string };
};

export default function TelemetryCharts({
  status,
  alcoholRawAvailable,
  alcoholHistory,
  accelHistory,
  gyroHistory,
  updatedAt,
  isDark,
  theme,
}: Props) {
  const labelColor = (opacity = 1) =>
    isDark ? `rgba(200, 200, 200, ${opacity})` : `rgba(102, 102, 102, ${opacity})`;
  const updatedAtText = updatedAt > 0
    ? `Cập nhật: ${new Date(updatedAt).toLocaleTimeString('vi-VN')}`
    : 'Chưa nhận dữ liệu';

  const chartConfig = (color: (opacity?: number) => string, decimalPlaces: number) => ({
    backgroundColor: theme.chartBg,
    backgroundGradientFrom: theme.chartBg,
    backgroundGradientTo: theme.chartBg,
    decimalPlaces,
    color,
    labelColor,
  });

  return (
    <>
      <View style={[styles.chartCard, { backgroundColor: theme.card }]}>
        <View style={styles.titleRow}>
          <Text style={[styles.chartTitle, { color: theme.text }]}>Alcohol Raw (MQ-3)</Text>
          <Text
            style={[
              styles.currentAlcohol,
              {
                color: alcoholRawAvailable
                  ? status.alcohol_detected
                    ? '#FF3B30'
                    : '#4CAF50'
                  : theme.subText,
              },
            ]}
          >
            {alcoholRawAvailable ? status.alcohol_raw : 'ẨN'}
          </Text>
        </View>
        {alcoholRawAvailable ? (
          <LineChart
            data={{ labels: chartLabels, datasets: [{ data: alcoholHistory }] }}
            width={chartWidth}
            height={150}
            withDots={false}
            chartConfig={chartConfig((opacity = 1) => `rgba(255, 59, 48, ${opacity})`, 0)}
            bezier
            style={styles.chart}
          />
        ) : (
          <Text style={[styles.chartHint, { color: theme.subText }]}>Raw cồn được ẩn trong chế độ riêng tư.</Text>
        )}
        {alcoholRawAvailable && <Text style={[styles.chartHint, { color: theme.subText }]}>Raw ADC dùng để phân loại cồn.</Text>}
      </View>

      <View style={[styles.chartCard, { backgroundColor: theme.card }]}>
        <View style={styles.metricHeaderRow}>
          <View style={styles.metricHeading}>
            <Text style={[styles.chartTitle, { color: theme.text }]}>MPU6050 - Gia tốc</Text>
            <Text style={[styles.chartUpdated, { color: theme.subText }]}>{updatedAtText}</Text>
          </View>
          <Text style={styles.accelValue}>{status.accel_mag_g.toFixed(2)} g</Text>
        </View>
        <LineChart
          data={{ labels: chartLabels, datasets: [{ data: accelHistory }] }}
          width={chartWidth}
          height={160}
          withDots={false}
          chartConfig={chartConfig((opacity = 1) => `rgba(0, 122, 255, ${opacity})`, 2)}
          bezier
          style={styles.chart}
        />
      </View>

      <View style={[styles.chartCard, { backgroundColor: theme.card }]}>
        <View style={styles.metricHeaderRow}>
          <View style={styles.metricHeading}>
            <Text style={[styles.chartTitle, { color: theme.text }]}>MPU6050 - Tốc độ góc (Gyroscope)</Text>
            <Text style={[styles.chartUpdated, { color: theme.subText }]}>{updatedAtText}</Text>
          </View>
          <Text style={styles.gyroValue}>{status.gyro_mag_dps.toFixed(1)} dps</Text>
        </View>
        <LineChart
          data={{ labels: chartLabels, datasets: [{ data: gyroHistory }] }}
          width={chartWidth}
          height={160}
          withDots={false}
          chartConfig={chartConfig((opacity = 1) => `rgba(156, 39, 176, ${opacity})`, 1)}
          bezier
          style={styles.chart}
        />
      </View>

      <View style={[styles.statusCard, { backgroundColor: theme.card, borderLeftColor: status.fall_accident_alert || status.is_sos_pressed ? '#FF3B30' : '#4CAF50' }]}>
        <Text style={[styles.statusLabel, { color: theme.subText }]}>🚨 Cảm biến va đập / MPU6050:</Text>
        <Text style={[styles.statusValue, { color: status.fall_accident_alert || status.is_sos_pressed ? '#FF3B30' : '#4CAF50' }]}>
          {status.fall_accident_alert ? 'PHÁT HIỆN TÉ NGÃ!' : status.is_sos_pressed ? 'BÁO ĐỘNG SOS!' : 'An toàn - Bình thường'}
        </Text>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  chartCard: { padding: 15, borderRadius: 15, marginBottom: 15, elevation: 3 },
  titleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  metricHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  metricHeading: { flex: 1 },
  chartTitle: { fontSize: 15, fontWeight: 'bold', marginBottom: 4 },
  chartUpdated: { fontSize: 11, marginBottom: 5 },
  currentAlcohol: { fontSize: 17, fontWeight: '900' },
  chartHint: { fontSize: 11, marginTop: 8, marginBottom: 4 },
  chart: { marginVertical: 8, borderRadius: 16, marginLeft: -10 },
  accelValue: { color: '#007AFF', fontSize: 14, fontWeight: 'bold' },
  gyroValue: { color: '#9C27B0', fontSize: 14, fontWeight: 'bold' },
  statusCard: { padding: 16, borderRadius: 14, marginBottom: 15, elevation: 3, borderLeftWidth: 5 },
  statusLabel: { fontSize: 13, marginBottom: 4 },
  statusValue: { fontSize: 17, fontWeight: 'bold' },
});
