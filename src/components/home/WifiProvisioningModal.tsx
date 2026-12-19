import { Ionicons } from '@expo/vector-icons';
import * as SecureStore from 'expo-secure-store';
import {
  ESPDevice,
  ESPProvisionManager,
  ESPSecurity,
  ESPTransport,
  type ESPWifiList,
} from '@orbital-systems/react-native-esp-idf-provisioning';
import React, { useEffect, useRef, useState } from 'react';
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
const PROVISIONING_CREDENTIALS_KEY = 'smarthelmet-node-helmet-security-v2';
const PROVISIONING_SECURITY = ESPSecurity.secure2;

type Theme = {
  card: string;
  text: string;
  subText: string;
  border: string;
};

type Props = {
  visible: boolean;
  theme: Theme;
  isFallbackBleConnected: boolean;
  onConnectFallbackBle: () => void;
  onEnableProvisioning: () => Promise<void>;
  onClose: () => void;
};

function errorText(error: unknown) {
  return error instanceof Error ? error.message : 'Không thể thực hiện cấu hình Wi-Fi.';
}

export default function WifiProvisioningModal({
  visible,
  theme,
  isFallbackBleConnected,
  onConnectFallbackBle,
  onEnableProvisioning,
  onClose,
}: Props) {
  const deviceRef = useRef<ESPDevice | null>(null);
  const [devices, setDevices] = useState<ESPDevice[]>([]);
  const [connectedDevice, setConnectedDevice] = useState<ESPDevice | null>(null);
  const [wifiNetworks, setWifiNetworks] = useState<ESPWifiList[]>([]);
  const [username, setUsername] = useState('');
  const [securityPassword, setSecurityPassword] = useState('');
  const [credentialsSaved, setCredentialsSaved] = useState(false);
  const [isLoadingCredentials, setIsLoadingCredentials] = useState(false);
  const [ssid, setSsid] = useState('');
  const [password, setPassword] = useState('');
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [isSearching, setIsSearching] = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);
  const [isStartingProvisioning, setIsStartingProvisioning] = useState(false);
  const [isScanningWifi, setIsScanningWifi] = useState(false);
  const [isProvisioning, setIsProvisioning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return undefined;
    let cancelled = false;
    setIsLoadingCredentials(true);
    setError(null);
    setCredentialsSaved(false);
    setUsername('');
    setSecurityPassword('');

    void SecureStore.getItemAsync(PROVISIONING_CREDENTIALS_KEY)
      .then((storedValue) => {
        if (cancelled || !storedValue) return;
        const saved = JSON.parse(storedValue) as { version?: number; username?: string; password?: string };
        if (saved.version !== 2 || !saved.username || !saved.password) {
          throw new Error('Dữ liệu xác thực đã lưu không hợp lệ. Hãy nhập lại mã của node.');
        }
        setUsername(saved.username);
        setSecurityPassword(saved.password);
        setCredentialsSaved(true);
        setStatus('Đã nhớ xác thực Security 2 trên điện thoại này.');
      })
      .catch((loadError: unknown) => {
        if (!cancelled) setError(errorText(loadError));
      })
      .finally(() => {
        if (!cancelled) setIsLoadingCredentials(false);
      });

    return () => { cancelled = true; };
  }, [visible]);

  const resetAndClose = () => {
    ESPProvisionManager.stopESPDevicesSearch();
    deviceRef.current?.disconnect();
    deviceRef.current = null;
    setDevices([]);
    setConnectedDevice(null);
    setWifiNetworks([]);
    setUsername('');
    setSecurityPassword('');
    setCredentialsSaved(false);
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
        PROVISIONING_SECURITY,
      );
      setDevices(found);
      setStatus(found.length ? `Tìm thấy ${found.length} node.` : null);
      if (!found.length) {
        setError('Chưa thấy node_helmet. Kiểm tra firmware đã nhận lệnh FFE1 0xF0 và bật provisioning BLE chưa.');
      }
    } catch (searchError) {
      setError(errorText(searchError));
      setStatus(null);
    } finally {
      setIsSearching(false);
    }
  };

  const requestProvisioningAndSearch = async () => {
    setError(null);
    if (!isFallbackBleConnected) {
      setStatus('Cần kết nối BLE dự phòng để gửi lệnh bật provisioning.');
      onConnectFallbackBle();
      return;
    }

    setIsStartingProvisioning(true);
    setStatus('Đang gửi lệnh bật provisioning tới node…');
    try {
      await onEnableProvisioning();
      setStatus('Đã gửi lệnh. Đang chờ node mở BLE provisioning…');
      await new Promise((resolve) => setTimeout(resolve, 1200));
      await searchForNode();
    } catch (requestError) {
      setError(errorText(requestError));
      setStatus(null);
    } finally {
      setIsStartingProvisioning(false);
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
    const provisioningUsername = username.trim();
    const provisioningPassword = securityPassword;
    if (!provisioningUsername || !provisioningPassword) {
      setError('Nhập Username và mật khẩu xác thực Security 2 do firmware cung cấp.');
      return;
    }

    setIsConnecting(true);
    setError(null);
    setStatus(`Đang kết nối bảo mật với ${device.name}…`);
    try {
      // The library's proofOfPossession argument carries the Security 2 password.
      await device.connect(provisioningPassword, null, provisioningUsername);
      try {
        await SecureStore.setItemAsync(
          PROVISIONING_CREDENTIALS_KEY,
          JSON.stringify({ version: 2, username: provisioningUsername, password: provisioningPassword }),
          { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY },
        );
        setCredentialsSaved(true);
        setStatus('Đã xác thực node và lưu mã an toàn trên điện thoại này. Lần sau chỉ cần chọn Wi-Fi.');
      } catch {
        setCredentialsSaved(false);
        setStatus('Đã kết nối node nhưng chưa lưu được mã xác thực; lần sau có thể cần nhập lại.');
      }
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
      setPassword('');
      setStatus('Cấu hình thành công. Firmware đã nhận thông tin Wi-Fi; provisioning BLE có thể tự dừng sau khi node kết nối mạng.');
    } catch (provisionError) {
      setError(errorText(provisionError));
      setStatus(null);
    } finally {
      setIsProvisioning(false);
    }
  };

  const forgetSavedCredentials = async () => {
    if (connectedDevice || isConnecting || isProvisioning) return;
    try {
      await SecureStore.deleteItemAsync(PROVISIONING_CREDENTIALS_KEY);
      setCredentialsSaved(false);
      setUsername('');
      setSecurityPassword('');
      setError(null);
      setStatus('Đã xóa mã xác thực đã lưu. Nhập lại mã nếu firmware thay đổi.');
    } catch (deleteError) {
      setError(errorText(deleteError));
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
                <Text style={[styles.subtitle, { color: theme.subText }]}>BLE Security 2 • nhớ xác thực trên điện thoại</Text>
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
            {isLoadingCredentials ? (
              <View style={styles.credentialsNotice}>
                <ActivityIndicator size="small" color="#007AFF" />
                <Text style={[styles.helper, { color: theme.subText, marginBottom: 0 }]}>Đang đọc mã xác thực đã lưu…</Text>
              </View>
            ) : credentialsSaved ? (
              <View style={[styles.credentialsNotice, { borderColor: theme.border }]}>
                <Ionicons name="lock-closed-outline" size={18} color="#2E9D57" />
                <View style={styles.credentialsCopy}>
                  <Text style={[styles.credentialsTitle, { color: theme.text }]}>Đã nhớ xác thực node trên điện thoại này</Text>
                  <Text style={[styles.helper, { color: theme.subText, marginBottom: 0 }]}>Các lần đổi Wi-Fi sau không cần nhập lại.</Text>
                  <TouchableOpacity
                    style={styles.forgetButton}
                    onPress={() => void forgetSavedCredentials()}
                    disabled={!!connectedDevice || isConnecting || isProvisioning}
                  >
                    <Text style={styles.forgetButtonText}>Xóa mã đã nhớ</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ) : (
              <>
                <Text style={[styles.sectionLabel, { color: theme.subText }]}>USERNAME SECURITY 2</Text>
                <TextInput
                  value={username}
                  onChangeText={setUsername}
                  style={[styles.input, { color: theme.text, borderColor: theme.border }]}
                  placeholder="Username do firmware cung cấp"
                  placeholderTextColor={theme.subText}
                  autoCapitalize="none"
                  autoCorrect={false}
                  editable={!connectedDevice && !isConnecting && !isProvisioning}
                  returnKeyType="next"
                />
                <Text style={[styles.sectionLabel, { color: theme.subText }]}>MẬT KHẨU XÁC THỰC SECURITY 2</Text>
                <TextInput
                  value={securityPassword}
                  onChangeText={setSecurityPassword}
                  style={[styles.input, { color: theme.text, borderColor: theme.border }]}
                  placeholder="Mật khẩu node do firmware cung cấp"
                  placeholderTextColor={theme.subText}
                  autoCapitalize="none"
                  autoCorrect={false}
                  editable={!connectedDevice && !isConnecting && !isProvisioning}
                  secureTextEntry
                  returnKeyType="done"
                />
                <Text style={[styles.helper, { color: theme.subText }]}>Nhập một lần. App chỉ lưu sau khi xác thực node thành công; mã được giữ an toàn trên điện thoại này. Đây không phải mật khẩu Wi-Fi.</Text>
              </>
            )}
            <Text style={[styles.helper, { color: theme.subText }]}>Giao thức thống nhất: ESP-IDF Security 2. ESP32 cần kết nối Wi-Fi 2,4 GHz.</Text>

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
                  onPress={() => void requestProvisioningAndSearch()}
                  disabled={isSearching || isConnecting || isLoadingCredentials || isStartingProvisioning}
                >
                  {isSearching || isStartingProvisioning ? <ActivityIndicator color="#FFFFFF" /> : <Ionicons name="bluetooth" size={18} color="#FFFFFF" />}
                  <Text style={styles.primaryButtonText}>
                    {isStartingProvisioning ? 'Đang bật provisioning…' : isSearching ? 'Đang tìm node…' : isFallbackBleConnected ? 'Bật provisioning & tìm node' : 'Kết nối BLE dự phòng'}
                  </Text>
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
            <Text style={[styles.footerNote, { color: theme.subText }]}>App và firmware dùng Security 2 cố định. Mã xác thực chỉ nhập lần đầu trên mỗi điện thoại rồi lưu bằng SecureStore. Để đổi mạng, app gửi lệnh FFE1 0xF0 qua BLE dự phòng rồi quét provisioning tên node_helmet. Firmware lưu Wi-Fi vào NVS và phải giữ kênh lệnh BLE hoạt động để nhận yêu cầu; telemetry vẫn dùng service riêng.</Text>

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
  helper: { fontSize: 11, lineHeight: 16, marginTop: 6, marginBottom: 12 },
  credentialsNotice: { flexDirection: 'row', alignItems: 'flex-start', gap: 9, borderWidth: 1, borderRadius: 10, padding: 10, marginBottom: 10 },
  credentialsCopy: { flex: 1 },
  credentialsTitle: { fontSize: 12, fontWeight: '700' },
  forgetButton: { alignSelf: 'flex-start', marginTop: 8 },
  forgetButtonText: { color: '#D32F2F', fontSize: 11, fontWeight: '700' },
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
