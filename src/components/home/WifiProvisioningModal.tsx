import { Ionicons } from '@expo/vector-icons';
import {
  ESPDevice,
  ESPProvisionManager,
  ESPSecurity,
  ESPTransport,
  type ESPWifiList,
} from '@orbital-systems/react-native-esp-idf-provisioning';
import React, { useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  PermissionsAndroid,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';

const PROVISIONING_DEVICE_PREFIX = 'node_helmet';

type Theme = {
  card: string;
  text: string;
  subText: string;
  border: string;
};

type Props = {
  visible: boolean;
  theme: Theme;
  onClose: () => void;
};

function errorText(error: unknown) {
  return error instanceof Error ? error.message : 'Không thể thực hiện cấu hình Wi-Fi.';
}

export default function WifiProvisioningModal({ visible, theme, onClose }: Props) {
  const deviceRef = useRef<ESPDevice | null>(null);
  const [security, setSecurity] = useState<ESPSecurity>(ESPSecurity.secure2);
  const [devices, setDevices] = useState<ESPDevice[]>([]);
  const [connectedDevice, setConnectedDevice] = useState<ESPDevice | null>(null);
  const [wifiNetworks, setWifiNetworks] = useState<ESPWifiList[]>([]);
  const [username, setUsername] = useState('');
  const [proofOfPossession, setProofOfPossession] = useState('');
  const [ssid, setSsid] = useState('');
  const [password, setPassword] = useState('');
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [isSearching, setIsSearching] = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);
  const [isScanningWifi, setIsScanningWifi] = useState(false);
  const [isProvisioning, setIsProvisioning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);

  const resetAndClose = () => {
    ESPProvisionManager.stopESPDevicesSearch();
    deviceRef.current?.disconnect();
    deviceRef.current = null;
    setDevices([]);
    setConnectedDevice(null);
    setWifiNetworks([]);
    setUsername('');
    setProofOfPossession('');
    setSsid('');
    setPassword('');
    setError(null);
    setStatus(null);
    onClose();
  };

  const searchForNode = async () => {
    setIsSearching(true);
    setError(null);
    setStatus('Đang tìm node_helmet qua BLE provisioning…');
    setDevices([]);
    try {
      if (Platform.OS === 'android') {
        const granted = Platform.Version >= 31
          ? await PermissionsAndroid.requestMultiple([
              PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN,
              PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT,
            ]).then((results) =>
              results[PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN] === PermissionsAndroid.RESULTS.GRANTED &&
              results[PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT] === PermissionsAndroid.RESULTS.GRANTED,
            )
          : await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION) ===
            PermissionsAndroid.RESULTS.GRANTED;
        if (!granted) {
          throw new Error('Cần cấp quyền Bluetooth/Thiết bị ở gần để tìm node_helmet.');
        }
      }

      const found = await ESPProvisionManager.searchESPDevices(
        PROVISIONING_DEVICE_PREFIX,
        ESPTransport.ble,
        security,
      );
      setDevices(found);
      setStatus(found.length ? `Tìm thấy ${found.length} node.` : null);
      if (!found.length) {
        setError('Chưa thấy node_helmet. Hãy bật chế độ provisioning BLE trên node rồi quét lại.');
      }
    } catch (searchError) {
      setError(errorText(searchError));
      setStatus(null);
    } finally {
      setIsSearching(false);
    }
  };

  const scanWifiNetworks = async (device: ESPDevice) => {
    setIsScanningWifi(true);
    try {
      const networks = await device.scanWifiList();
      setWifiNetworks(networks.sort((first, second) => second.rssi - first.rssi));
      if (!networks.length) {
        setStatus('Không tìm thấy Wi-Fi. Bạn vẫn có thể nhập SSID thủ công.');
      } else {
        setStatus(`Tìm thấy ${networks.length} mạng Wi-Fi quanh node.`);
      }
    } catch {
      setWifiNetworks([]);
      setStatus('Không đọc được danh sách Wi-Fi; bạn vẫn có thể nhập SSID thủ công.');
    } finally {
      setIsScanningWifi(false);
    }
  };

  const connectToNode = async (device: ESPDevice) => {
    const pop = proofOfPossession.trim();
    const provisioningUsername = username.trim();
    if (!pop) {
      setError('Nhập mã xác thực provisioning (PoP) do firmware cung cấp trước khi kết nối.');
      return;
    }
    if (security === ESPSecurity.secure2 && !provisioningUsername) {
      setError('Security V2 yêu cầu nhập Username đã cấu hình trong firmware.');
      return;
    }

    setIsConnecting(true);
    setError(null);
    setStatus(`Đang kết nối bảo mật với ${device.name}…`);
    try {
      await device.connect(pop, null, security === ESPSecurity.secure2 ? provisioningUsername : null);
      deviceRef.current = device;
      setConnectedDevice(device);
      await scanWifiNetworks(device);
    } catch (connectionError) {
      device.disconnect();
      setError(errorText(connectionError));
      setStatus(null);
    } finally {
      setIsConnecting(false);
    }
  };

  const provisionNode = async () => {
    const activeDevice = deviceRef.current;
    const networkName = ssid.trim();
    if (!activeDevice) {
      setError('Hãy kết nối node trước.');
      return;
    }
    if (!networkName) {
      setError('Nhập hoặc chọn SSID Wi-Fi cần cấu hình.');
      return;
    }

    setIsProvisioning(true);
    setError(null);
    setStatus(`Đang gửi cấu hình Wi-Fi “${networkName}” tới node…`);
    try {
      const result = await activeDevice.provision(networkName, password);
      if (result.status !== 'success') {
        throw new Error(`Node chưa xác nhận kết nối Wi-Fi (trạng thái: ${result.status}).`);
      }
      activeDevice.disconnect();
      deviceRef.current = null;
      setConnectedDevice(null);
      setDevices([]);
      setWifiNetworks([]);
      setUsername('');
      setProofOfPossession('');
      setPassword('');
      setStatus('Cấu hình thành công. Firmware đã nhận thông tin Wi-Fi; provisioning BLE có thể tự dừng sau khi node kết nối mạng.');
    } catch (provisionError) {
      setError(errorText(provisionError));
      setStatus(null);
    } finally {
      setIsProvisioning(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={resetAndClose}>
      <KeyboardAvoidingView
        style={styles.overlay}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={[styles.sheet, { backgroundColor: theme.card }]}>
          <View style={styles.header}>
            <View style={styles.titleGroup}>
              <View style={styles.iconBubble}>
                <Ionicons name="wifi" size={20} color="#007AFF" />
              </View>
              <View style={styles.titleCopy}>
                <Text style={[styles.title, { color: theme.text }]}>Cấu hình Wi-Fi node_helmet</Text>
                <Text style={[styles.subtitle, { color: theme.subText }]}>Provisioning BLE bảo mật • không lưu mật khẩu trong app</Text>
              </View>
            </View>
            <TouchableOpacity onPress={resetAndClose} accessibilityLabel="Đóng cấu hình Wi-Fi">
              <Ionicons name="close" size={24} color={theme.subText} />
            </TouchableOpacity>
          </View>

          <ScrollView
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.content}
          >
            {security === ESPSecurity.secure2 ? (
              <>
                <Text style={[styles.sectionLabel, { color: theme.subText }]}>USERNAME SECURITY V2</Text>
                <TextInput
                  value={username}
                  onChangeText={setUsername}
                  style={[styles.input, { color: theme.text, borderColor: theme.border }]}
                  placeholder="Username do firmware cấu hình"
                  placeholderTextColor={theme.subText}
                  autoCapitalize="none"
                  autoCorrect={false}
                  editable={!connectedDevice && !isConnecting && !isProvisioning}
                  returnKeyType="next"
                />
              </>
            ) : null}
            <Text style={[styles.sectionLabel, { color: theme.subText }]}>MÃ XÁC THỰC NODE (PoP)</Text>
            <TextInput
              value={proofOfPossession}
              onChangeText={setProofOfPossession}
              style={[styles.input, { color: theme.text, borderColor: theme.border }]}
              placeholder="Nhập PoP từ firmware/nhãn node"
              placeholderTextColor={theme.subText}
              autoCapitalize="none"
              autoCorrect={false}
              editable={!connectedDevice && !isConnecting && !isProvisioning}
              secureTextEntry
              returnKeyType="done"
            />

            <View style={styles.securityRow}>
              <Text style={[styles.securityLabel, { color: theme.subText }]}>Bảo mật ESP-IDF</Text>
              <View style={[styles.securitySwitch, { borderColor: theme.border }]}>
                <TouchableOpacity
                  style={[styles.securityChoice, security === ESPSecurity.secure && styles.securityChoiceActive]}
                  onPress={() => { setSecurity(ESPSecurity.secure); setDevices([]); }}
                  disabled={!!connectedDevice || isSearching}
                >
                  <Text style={[styles.securityChoiceText, { color: security === ESPSecurity.secure ? '#FFFFFF' : theme.subText }]}>V1</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.securityChoice, security === ESPSecurity.secure2 && styles.securityChoiceActive]}
                  onPress={() => { setSecurity(ESPSecurity.secure2); setDevices([]); }}
                  disabled={!!connectedDevice || isSearching}
                >
                  <Text style={[styles.securityChoiceText, { color: security === ESPSecurity.secure2 ? '#FFFFFF' : theme.subText }]}>V2</Text>
                </TouchableOpacity>
              </View>
            </View>
            <Text style={[styles.helper, { color: theme.subText }]}>Chọn đúng phiên bản firmware: WIFI_PROV_SECURITY_1 chỉ cần PoP; WIFI_PROV_SECURITY_2 cần Username và PoP trùng cấu hình firmware. ESP32 cần mạng Wi-Fi 2,4 GHz.</Text>

            {!connectedDevice ? (
              <>
                {devices.map((device) => (
                  <TouchableOpacity
                    key={device.name}
                    style={[styles.deviceRow, { borderColor: theme.border }]}
                    onPress={() => void connectToNode(device)}
                    disabled={isConnecting}
                  >
                    <Ionicons name="hardware-chip-outline" size={20} color="#007AFF" />
                    <Text style={[styles.deviceName, { color: theme.text }]}>{device.name}</Text>
                    {isConnecting ? <ActivityIndicator color="#007AFF" /> : <Ionicons name="chevron-forward" size={18} color={theme.subText} />}
                  </TouchableOpacity>
                ))}
                <TouchableOpacity
                  style={styles.primaryButton}
                  onPress={() => void searchForNode()}
                  disabled={isSearching || isConnecting}
                >
                  {isSearching ? <ActivityIndicator color="#FFFFFF" /> : <Ionicons name="bluetooth" size={18} color="#FFFFFF" />}
                  <Text style={styles.primaryButtonText}>{isSearching ? 'Đang quét…' : 'Tìm node_helmet'}</Text>
                </TouchableOpacity>
              </>
            ) : (
              <>
                <View style={styles.connectedBadge}>
                  <Ionicons name="checkmark-circle" size={18} color="#2E9D57" />
                  <Text style={styles.connectedText}>Đã kết nối {connectedDevice.name}</Text>
                </View>

                <View style={styles.networkHeader}>
                  <Text style={[styles.sectionLabel, { color: theme.subText }]}>SSID WI-FI</Text>
                  <TouchableOpacity onPress={() => void scanWifiNetworks(connectedDevice)} disabled={isScanningWifi}>
                    {isScanningWifi ? <ActivityIndicator size="small" color="#007AFF" /> : <Ionicons name="refresh" size={19} color="#007AFF" />}
                  </TouchableOpacity>
                </View>
                {wifiNetworks.slice(0, 8).map((network, index) => (
                  <TouchableOpacity
                    key={`${network.ssid}-${network.bssid || index}`}
                    style={[styles.networkRow, { borderColor: theme.border }, ssid === network.ssid && styles.networkRowSelected]}
                    onPress={() => setSsid(network.ssid)}
                  >
                    <Ionicons name="wifi-outline" size={17} color={ssid === network.ssid ? '#007AFF' : theme.subText} />
                    <Text style={[styles.networkName, { color: theme.text }]} numberOfLines={1}>{network.ssid || '(SSID ẩn)'}</Text>
                    <Text style={[styles.rssi, { color: theme.subText }]}>{network.rssi} dBm</Text>
                  </TouchableOpacity>
                ))}
                <TextInput
                  value={ssid}
                  onChangeText={setSsid}
                  style={[styles.input, { color: theme.text, borderColor: theme.border }]}
                  placeholder="SSID hoặc tên Hotspot"
                  placeholderTextColor={theme.subText}
                  autoCapitalize="none"
                  autoCorrect={false}
                  editable={!isProvisioning}
                />
                <Text style={[styles.sectionLabel, { color: theme.subText, marginTop: 12 }]}>MẬT KHẨU WI-FI</Text>
                <View style={[styles.passwordInputWrap, { borderColor: theme.border }]}>
                  <TextInput
                    value={password}
                    onChangeText={setPassword}
                    style={[styles.passwordInput, { color: theme.text }]}
                    placeholder="Mật khẩu Wi-Fi/Hotspot"
                    placeholderTextColor={theme.subText}
                    autoCapitalize="none"
                    autoCorrect={false}
                    secureTextEntry={!passwordVisible}
                    editable={!isProvisioning}
                  />
                  <TouchableOpacity onPress={() => setPasswordVisible((current) => !current)} accessibilityLabel={passwordVisible ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}>
                    <Ionicons name={passwordVisible ? 'eye-off-outline' : 'eye-outline'} size={20} color={theme.subText} />
                  </TouchableOpacity>
                </View>
                <TouchableOpacity
                  style={[styles.primaryButton, isProvisioning && styles.disabledButton]}
                  onPress={() => void provisionNode()}
                  disabled={isProvisioning}
                >
                  {isProvisioning ? <ActivityIndicator color="#FFFFFF" /> : <Ionicons name="cloud-upload-outline" size={18} color="#FFFFFF" />}
                  <Text style={styles.primaryButtonText}>{isProvisioning ? 'Đang cấu hình…' : 'Lưu Wi-Fi vào node'}</Text>
                </TouchableOpacity>
              </>
            )}

            {status ? <Text style={[styles.statusText, { color: theme.subText }]}>{status}</Text> : null}
            {error ? <Text style={styles.errorText}>{error}</Text> : null}
            <Text style={[styles.footerNote, { color: theme.subText }]}>Thông tin Wi-Fi được gửi qua phiên BLE đã mã hóa. Firmware ESP-IDF chịu trách nhiệm lưu credentials vào NVS và khởi động lại kết nối mạng. Node cần quảng bá provisioning service tên node_helmet; firmware cũng cần có cách mở lại service khi muốn đổi Wi-Fi. BLE telemetry dự phòng là service riêng do firmware quản lý.</Text>

            <TouchableOpacity style={[styles.closeButton, { borderColor: theme.border }]} onPress={resetAndClose}>
              <Text style={[styles.closeButtonText, { color: theme.subText }]}>{status?.startsWith('Cấu hình thành công') ? 'Hoàn tất' : 'Đóng'}</Text>
            </TouchableOpacity>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.5)' },
  sheet: { maxHeight: '92%', borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingTop: 18, paddingHorizontal: 18, paddingBottom: 16 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  titleGroup: { flexDirection: 'row', alignItems: 'center', flex: 1, gap: 10 },
  iconBubble: { width: 38, height: 38, borderRadius: 12, backgroundColor: 'rgba(0,122,255,0.12)', alignItems: 'center', justifyContent: 'center' },
  titleCopy: { flex: 1 },
  title: { fontSize: 16, fontWeight: '800' },
  subtitle: { fontSize: 11, marginTop: 3 },
  content: { paddingTop: 18, paddingBottom: 14 },
  sectionLabel: { fontSize: 11, fontWeight: '800', letterSpacing: 0.6, marginBottom: 7 },
  input: { borderWidth: 1, borderRadius: 11, paddingHorizontal: 12, paddingVertical: 11, fontSize: 14, marginBottom: 8 },
  securityRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 2 },
  securityLabel: { fontSize: 12, fontWeight: '600' },
  securitySwitch: { flexDirection: 'row', borderWidth: 1, borderRadius: 8, padding: 2 },
  securityChoice: { minWidth: 40, alignItems: 'center', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 6 },
  securityChoiceActive: { backgroundColor: '#007AFF' },
  securityChoiceText: { fontSize: 11, fontWeight: '800' },
  helper: { fontSize: 11, lineHeight: 16, marginTop: 6, marginBottom: 12 },
  primaryButton: { minHeight: 46, borderRadius: 11, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: '#007AFF', marginTop: 8 },
  primaryButtonText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  disabledButton: { opacity: 0.65 },
  deviceRow: { flexDirection: 'row', alignItems: 'center', gap: 9, minHeight: 44, paddingHorizontal: 11, borderWidth: 1, borderRadius: 10, marginBottom: 7 },
  deviceName: { flex: 1, fontSize: 13, fontWeight: '700' },
  connectedBadge: { flexDirection: 'row', alignItems: 'center', gap: 7, backgroundColor: 'rgba(46,157,87,0.1)', borderRadius: 9, padding: 10, marginBottom: 14 },
  connectedText: { color: '#2E9D57', fontSize: 12, fontWeight: '700' },
  networkHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 },
  networkRow: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 38, paddingHorizontal: 9, borderWidth: 1, borderRadius: 9, marginBottom: 5 },
  networkRowSelected: { borderColor: '#007AFF', backgroundColor: 'rgba(0,122,255,0.08)' },
  networkName: { flex: 1, fontSize: 12, fontWeight: '600' },
  rssi: { fontSize: 10 },
  passwordInputWrap: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: 11, paddingHorizontal: 12, marginTop: 1 },
  passwordInput: { flex: 1, paddingVertical: 11, fontSize: 14 },
  statusText: { marginTop: 10, fontSize: 12, lineHeight: 18 },
  errorText: { marginTop: 9, color: '#D32F2F', fontSize: 12, lineHeight: 17 },
  footerNote: { marginTop: 14, fontSize: 10.5, lineHeight: 16 },
  closeButton: { minHeight: 42, borderWidth: 1, borderRadius: 10, alignItems: 'center', justifyContent: 'center', marginTop: 14 },
  closeButtonText: { fontSize: 13, fontWeight: '700' },
});
