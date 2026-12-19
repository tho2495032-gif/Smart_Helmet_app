# Hướng dẫn firmware ESP32: cấu hình Hotspot điện thoại bằng app

Tài liệu này là hợp đồng giao tiếp giữa firmware `node_helmet` và app SmartHelmetApp. Hiện workspace chỉ có mã app; firmware ESP-IDF cần được viết theo quy ước bên dưới.

## 1. Trải nghiệm người dùng

- Lần đầu trên mỗi điện thoại: người dùng nhập `Username` và mật khẩu xác thực Security 2 do nhóm firmware cấp. App chỉ lưu hai giá trị này sau khi xác thực node thành công, bằng `expo-secure-store`.
- Các lần đổi Wi-Fi trên cùng điện thoại: app dùng lại thông tin xác thực đã lưu. Người dùng chỉ chọn SSID và nhập mật khẩu Wi-Fi/Hotspot.
- Cài app trên điện thoại khác, xóa dữ liệu app hoặc gỡ app: người dùng nhập lại thông tin xác thực node một lần trên điện thoại đó.
- App và firmware thống nhất `WIFI_PROV_SECURITY_2`. Không dùng Security 0/1 cho node này.

`Username` và mật khẩu Security 2 chỉ xác thực kênh provisioning. Chúng không phải SSID hay mật khẩu Hotspot. Firmware team cần cấp bộ giá trị tương ứng với `salt` và `verifier` được lưu trên node. Mỗi nón nên có cặp riêng; không dùng chung một cặp cho cả lô thiết bị.

## 2. Quy ước app và BLE

| Hạng mục | Giá trị/quy ước |
|---|---|
| Transport cấu hình Wi-Fi | ESP-IDF `wifi_prov_scheme_ble` |
| Bảo mật provisioning | `WIFI_PROV_SECURITY_2` |
| Tên BLE provisioning | `node_helmet` (app tìm theo prefix này; giữ đúng chữ thường) |
| BLE telemetry/điều khiển hiện có | Service `FFE0`, lệnh `FFE1`, telemetry `FFE2`; byte `0xF0` trên `FFE1` yêu cầu bật Wi-Fi provisioning |
| Dữ liệu nhập lần đầu trên mỗi điện thoại | Username và mật khẩu xác thực Security 2 |
| Dữ liệu nhập khi đổi Wi-Fi | SSID và mật khẩu Wi-Fi/Hotspot |
| Nơi lưu Wi-Fi | NVS mặc định của ESP-IDF Wi-Fi driver |
| Nơi lưu thông tin xác thực trên app | SecureStore của điện thoại; không gửi lên Firebase |

ESP-IDF Security 2 dùng Username/mật khẩu để thiết lập phiên SRP6a và mã hóa dữ liệu bằng AES-GCM. App bridge nhận mật khẩu này qua tham số `proofOfPossession` của thư viện, nhưng với Security 2 đây là mật khẩu xác thực Security 2, không phải mật khẩu Wi-Fi.

## 3. Khởi tạo ESP-IDF

Trong `app_main()` hoặc lớp khởi tạo mạng, firmware cần:

1. Khởi tạo NVS bằng `nvs_flash_init()`. Xử lý `ESP_ERR_NVS_NO_FREE_PAGES` và `ESP_ERR_NVS_NEW_VERSION_FOUND` theo hướng dẫn ESP-IDF; chỉ xóa partition NVS trong trường hợp khôi phục đã được xác nhận, không xóa toàn bộ NVS theo mỗi lần boot.
2. Khởi tạo `esp_netif`, default event loop, Wi-Fi driver và station interface.
3. Dùng Wi-Fi station mode và lưu cấu hình Wi-Fi vào flash/NVS (`WIFI_STORAGE_FLASH`). Không đặt SSID/password Hotspot cố định trong menuconfig.
4. Đăng ký xử lý `WIFI_PROV_EVENT` và `IP_EVENT_STA_GOT_IP` trước khi bắt đầu kết nối/provisioning.
5. Kiểm tra `wifi_prov_mgr_is_provisioned()` lúc boot. Nếu đã có cấu hình, gọi `esp_wifi_start()`/`esp_wifi_connect()` để dùng lại SSID/password từ NVS ngay. Nếu Hotspot cũ đang phát và thông tin còn đúng, node kết nối như trước; nếu Hotspot tắt/đổi thông tin, giữ credentials hiện tại và tiếp tục retry/cho phép app yêu cầu cấu hình lại. Không xóa Wi-Fi credentials chỉ vì một lần kết nối lỗi.

`wifi_prov_mgr` nhận credentials qua BLE rồi giao cho API Wi-Fi ESP-IDF lưu trong NVS mặc định. Không cần tự ghi mật khẩu Hotspot vào một namespace NVS khác. [Tài liệu Wi-Fi Provisioning ESP-IDF](https://docs.espressif.com/projects/esp-idf/en/v5.5/esp32/api-reference/provisioning/wifi_provisioning.html#check-the-provisioning-state)

## 4. Cấu hình Security 2

Firmware phải khớp với đúng hai trường app nhập:

- Username: giá trị nhận dạng trong cấu hình Security 2.
- Mật khẩu Security 2: mật khẩu dùng khi tạo verifier.

Firmware dùng salt/verifier tương ứng với cặp trên trong `wifi_prov_security2_params_t` (bí danh của `protocomm_security2_params_t` trong ESP-IDF). Dùng helper/công cụ Security 2 của đúng phiên bản ESP-IDF để tạo salt/verifier; giữ nguyên quy trình byte/encoding của helper đó. Không tự hash theo thuật toán riêng. Bảo đảm app nhập đúng chuỗi Username/mật khẩu đã dùng để tạo verifier.

Khung gọi API (cần ghép với hàm sinh/đọc salt-verifier trong project và phiên bản ESP-IDF đang dùng):

```c
#include "wifi_provisioning/manager.h"
#include "wifi_provisioning/scheme_ble.h"

// Giữ sec2_params và vùng nhớ salt/verifier còn hiệu lực trong lúc manager chạy.
wifi_prov_security2_params_t sec2_params = {
    .salt = sec2_salt,
    .salt_len = sec2_salt_len,
    .verifier = sec2_verifier,
    .verifier_len = sec2_verifier_len,
};

wifi_prov_mgr_config_t config = {
    .scheme = wifi_prov_scheme_ble,
    // Không dùng FREE_BTDM: firmware còn cần BLE telemetry dự phòng.
    .scheme_event_handler = WIFI_PROV_EVENT_HANDLER_NONE,
};

ESP_ERROR_CHECK(wifi_prov_mgr_init(config));
ESP_ERROR_CHECK(wifi_prov_mgr_start_provisioning(
    WIFI_PROV_SECURITY_2,
    &sec2_params,
    "node_helmet",
    NULL));
```

Đoạn trên là khung tích hợp, không phải file firmware hoàn chỉnh: tên field/helper có thể phụ thuộc phiên bản ESP-IDF. Giữ cấu hình Security 2 và service name theo hợp đồng; lấy cách tạo salt/verifier từ example `wifi_prov_mgr` tương ứng phiên bản ESP-IDF của project.

## 5. Lệnh app bật provisioning khi đổi Hotspot

Không dùng nút vật lý. Khi người dùng nhấn icon Wi-Fi:

1. Nếu app chưa có kết nối BLE dự phòng, app quét service `FFE0`; người dùng chọn `node_helmet` để kết nối.
2. Khi BLE dự phòng đã kết nối, app ghi **một byte `0xF0`** vào characteristic `FFE1` (write with response).
3. Firmware nhận `0xF0`, chuyển yêu cầu sang task xử lý mạng (không khởi tạo provisioning nặng ngay trong callback GATT), rồi bắt đầu `wifi_prov_mgr` với Security 2 và service name `node_helmet`.
4. App chờ node bật service rồi tìm provisioning BLE; khi xác thực thành công, app quét SSID và gửi SSID/password mới.

`0xF0` được dành cho lệnh này theo app hiện tại; không gán cùng byte cho chức năng khác. Lệnh phải idempotent: nếu provisioning đang chạy thì trả trạng thái đang chạy, không khởi tạo manager lần hai. App đang chờ ngắn rồi quét provisioning.

Sau khi Wi-Fi đã provisioned, `wifi_prov_mgr_start_provisioning()` vẫn có thể được gọi chủ động để thay credentials; không cần xóa toàn bộ NVS. ESP-IDF mặc định dừng BLE provisioning sau khi thành công, nên lệnh `0xF0` phải mở lại service ở lần đổi tiếp theo. [Tài liệu bắt đầu dịch vụ provisioning](https://docs.espressif.com/projects/esp-idf/en/v5.5/esp32/api-reference/provisioning/wifi_provisioning.html#start-the-provisioning-service), [hành vi tự dừng](https://docs.espressif.com/projects/esp-idf/en/v5.5/esp32/api-reference/provisioning/wifi_provisioning.html#when-how-to-stop-the-provisioning-service)

## 6. Giữ BLE telemetry hoạt động

Provisioning GATT service và BLE dự phòng `FFE0/FFE1/FFE2` phải cùng tồn tại theo thiết kế BLE của firmware. Để app gửi `0xF0` khi Wi-Fi đang hoạt động, firmware phải luôn để BLE command service có thể được tìm thấy/kết nối; có thể chỉ bật telemetry notification khi cần fallback, nhưng không tắt hẳn đường lệnh FFE1. Khi provisioning kết thúc:

- Không gọi scheme handler `WIFI_PROV_SCHEME_BLE_EVENT_HANDLER_FREE_BTDM`; nó giải phóng tài nguyên Bluetooth.
- Dùng handler do ứng dụng quản lý (`WIFI_PROV_EVENT_HANDLER_NONE`) và không deinitialize controller/GATT mà service telemetry đang dùng.
- Dừng quảng bá/endpoint provisioning nếu cần, nhưng giữ stack và GATT telemetry hoạt động.
- Nếu phiên bản ESP-IDF hỗ trợ `wifi_prov_mgr_keep_ble_on()`, kiểm tra nó cùng cách firmware quản lý GATT; không giả định API đó tự tạo lại service telemetry.

Các handler `FREE_BTDM`/`FREE_BLE` được ESP-IDF cung cấp để thu hồi tài nguyên khi Bluetooth không còn cần; với fallback BLE này, firmware phải tự quản lý vòng đời stack. [Mô tả scheme event handler](https://docs.espressif.com/projects/esp-idf/en/v5.5/esp32/api-reference/provisioning/wifi_provisioning.html#initialization)

## 7. Nhận credentials, kết nối và báo trạng thái

Theo dõi các event sau:

- `WIFI_PROV_START`: provisioning BLE đã bật.
- `WIFI_PROV_CRED_RECV`: đã nhận SSID/password; tuyệt đối không in password ra log.
- `WIFI_PROV_CRED_FAIL`: báo lỗi xác thực Wi-Fi hoặc không tìm thấy AP; cho người dùng biết để nhập lại.
- `WIFI_PROV_CRED_SUCCESS`: ESP32 đã kết nối thành công với AP.
- `IP_EVENT_STA_GOT_IP`: có IP; chỉ sau đó khởi chạy Firebase/MQTT và đánh dấu đường Wi-Fi hoạt động.
- `WIFI_PROV_END`: dừng provisioning endpoint theo thiết kế, nhưng vẫn giữ BLE telemetry.

Phân biệt `WIFI_PROV_CRED_SUCCESS` với `IP_EVENT_STA_GOT_IP`: xác nhận kết nối Internet/cloud sau khi có IP và kiểm tra Firebase riêng. Không báo “đã online Firebase” chỉ dựa vào việc nhận SSID/password.

Khi sai SSID/password, ESP-IDF có thể giữ credentials lỗi và không nhận bộ credentials khác cho đến khi firmware reset đúng Wi-Fi config hoặc force-start provisioning. Xóa riêng cấu hình Wi-Fi cần thay, không xóa partition NVS chứa các dữ liệu khác của nón. [Event và xử lý lỗi credentials](https://docs.espressif.com/projects/esp-idf/en/v5.5/esp32/api-reference/provisioning/wifi_provisioning.html#when-how-to-stop-the-provisioning-service)

## 8. Điều kiện Hotspot điện thoại

- ESP32 thông dụng chỉ hỗ trợ Wi-Fi **2,4 GHz**; đặt Hotspot ở 2,4 GHz/Compatibility mode. Không chọn 5 GHz-only.
- Bật phát SSID và dùng WPA2-Personal nếu điện thoại cho chọn chế độ bảo mật.
- App lấy danh sách SSID do chính ESP32 quét, vì vậy mạng 5 GHz-only sẽ không xuất hiện. Với SSID ẩn, nhập tên thủ công.
- Nhập đúng chữ hoa/thường của SSID và mật khẩu Hotspot. Nếu đổi mật khẩu Hotspot trên điện thoại thì phải provision lại node bằng mật khẩu mới.
- Điện thoại cần bật chia sẻ dữ liệu di động nếu muốn ESP32 dùng Hotspot để lên Firebase.

## 9. Checklist kiểm thử firmware

1. Xóa/khởi tạo trạng thái NVS thử nghiệm và boot lần đầu: BLE dự phòng FFE0 có thể kết nối; app gửi byte `0xF0` trên FFE1 và node bật provisioning tên `node_helmet`.
2. Nhập đúng Username + mật khẩu Security 2: phiên BLE bảo mật kết nối thành công; app nhớ xác thực trên điện thoại đó.
3. Chọn SSID Hotspot 2,4 GHz và nhập mật khẩu: ESP32 nhận credentials, kết nối, nhận IP, Firebase hoạt động; credentials còn sau khi reboot.
4. Nhấn lại icon Wi-Fi để đổi SSID/password: app gửi `0xF0`, node mở lại provisioning; trên cùng điện thoại app không hỏi lại Username/mật khẩu Security 2.
5. Nhập sai Wi-Fi password: firmware báo lỗi; sau khi sửa, cho phép thử lại mà không xóa dữ liệu khác trong NVS.
6. Trong và sau provisioning, kiểm tra service telemetry FFE0/FFE1/FFE2 vẫn dùng được, hoặc firmware khởi tạo lại service đó sau khi provisioning dừng.
7. Reboot: firmware đọc credentials từ NVS, tự nối lại Wi-Fi/Firebase và không bật provisioning liên tục nếu không được yêu cầu.

## Tài liệu tham khảo

- [ESP-IDF Wi-Fi Provisioning Manager](https://docs.espressif.com/projects/esp-idf/en/v5.5/esp32/api-reference/provisioning/wifi_provisioning.html)
- [ESP-IDF Unified Provisioning và Security 2](https://docs.espressif.com/projects/esp-idf/en/stable/esp32/api-reference/provisioning/provisioning.html)
- [Thư viện provisioning React Native đang dùng trong app](https://github.com/orbital-systems/react-native-esp-idf-provisioning)
