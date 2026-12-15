# Hướng dẫn chạy toàn bộ dự án

Mọi lệnh chạy trong **PowerShell**, đứng tại thư mục **`web\`** của repo, trừ khi ghi khác. Mỗi dịch vụ (broker, backend, tunnel) chạy trong **một cửa sổ PowerShell riêng** và phải để mở suốt lúc dùng. Dừng bằng Ctrl+C.

## Mục lục

1. [Cài phần mềm](#1-cài-phần-mềm)
2. [Chuẩn bị lần đầu trên một máy](#2-chuẩn-bị-lần-đầu-trên-một-máy)
3. [Chạy với ESP32 thật (cách dùng chính)](#3-chạy-với-esp32-thật-cách-dùng-chính)
4. [Tạo link Internet bằng Cloudflare Tunnel](#4-tạo-link-internet-bằng-cloudflare-tunnel)
5. [Nạp firmware, Serial Monitor và hiệu chuẩn](#5-nạp-firmware-serial-monitor-và-hiệu-chuẩn)
6. [Đổi mạng Wi-Fi hoặc dùng hotspot điện thoại](#6-đổi-mạng-wi-fi-hoặc-dùng-hotspot-điện-thoại)
7. [Kiểm tra ThingSpeak và Pushsafer](#7-kiểm-tra-thingspeak-và-pushsafer)
8. [Chạy không cần phần cứng: Wokwi và dữ liệu giả lập](#8-chạy-không-cần-phần-cứng-wokwi-và-dữ-liệu-giả-lập)
9. [Chạy test](#9-chạy-test)
10. [Gọi API bằng PowerShell](#10-gọi-api-bằng-powershell)
11. [Xử lý sự cố](#11-xử-lý-sự-cố)

---

## 1. Cài phần mềm

| Phần mềm | Dùng cho | Đường dẫn trên máy đã cài |
| --- | --- | --- |
| Node.js 22.9 trở lên | Backend, frontend, test | `C:\Program Files\nodejs\` |
| Mosquitto | Broker MQTT | `C:\Program Files\mosquitto\mosquitto.exe` |
| VS Code + extension **PlatformIO IDE** và **Wokwi Simulator** | Build, nạp firmware, mô phỏng | `pio.exe` ở `%USERPROFILE%\.platformio\penv\Scripts\` |
| Driver **CP210x** | Máy nhận cổng COM của ESP32 DevKit | Kiểm tra trong Device Manager → Ports |
| **cloudflared** | Link Internet cho web | `C:\Program Files (x86)\cloudflared\cloudflared.exe` |
| g++ (MSYS2 UCRT64) | Chỉ khi chạy test C++ | `C:\msys64\ucrt64\bin\` |

`pio` thường **không** có trong PATH, nên tài liệu này gọi bằng đường dẫn đầy đủ. Mở cửa sổ PowerShell mới sau khi cài để PATH được cập nhật.

---

## 2. Chuẩn bị lần đầu trên một máy

```powershell
git clone https://github.com/ChuHaiLi/VLCNTT-SoloLeveling.git
cd VLCNTT-SoloLeveling\web
npm.cmd --prefix backend ci
npm.cmd --prefix frontend ci
npm.cmd --prefix frontend run build
```

Chạy lại lệnh `build` mỗi khi pull code mới có sửa giao diện. Backend phục vụ bản build này tại cổng 3000.

Hai file bí mật **không có trong Git**, phải tự tạo:

**`web\firmware\secrets.h`** (Wi-Fi cho ESP32):

```powershell
Copy-Item firmware\secrets.example.h firmware\secrets.h
```

Mở file và sửa:

```cpp
constexpr char WIFI_NAME[] = "ten-wifi";          // Wi-Fi 2,4 GHz
constexpr char WIFI_PASSWORD[] = "mat-khau-wifi";
constexpr char MQTT_HOST[] = "192.168.1.181";     // IPv4 của laptop, xem bằng ipconfig
#define BUZZER_PASSIVE 1                          // mạch hiện tại dùng còi thụ động
```

**`web\backend\.env`** (key cloud, thông báo, mật khẩu web):

```powershell
Copy-Item backend\.env.example backend\.env
```

Điền `WEB_PASSWORD`, Write/Read API Key và Channel ID của hai channel ThingSpeak, `PUSHSAFER_PRIVATE_KEY`. Để trống key nào thì tính năng đó tắt.

Các thư mục khác không có trong Git đều tự sinh ra: `node_modules\` (lệnh `npm ci`), `frontend\dist\` (lệnh `build`), `.pio\` (lệnh `pio run`), `.tools\` (test C++).

---

## 3. Chạy với ESP32 thật (cách dùng chính)

Điều kiện: ESP32 đã nạp firmware có `MQTT_HOST` đúng IP hiện tại của laptop, và ESP32 cùng mạng Wi-Fi với laptop (mục 6).

**Cửa sổ 1: broker MQTT**

```powershell
& "C:\Program Files\mosquitto\mosquitto.exe" -c mosquitto-lan.conf -v
```

Dùng `mosquitto-lan.conf` (nghe mọi địa chỉ để ESP32 kết nối được). File `mosquitto.conf` chỉ dành cho Wokwi.

**Cửa sổ 2: backend + web**

```powershell
npm.cmd --prefix backend start
```

Log phải có dòng `Backend at http://127.0.0.1:3000` và `Mật khẩu web: bật. ThingSpeak ...: bật ... Pushsafer: bật`.

**Cắm ESP32 vào USB.** Khoảng 10 giây sau, cửa sổ 1 hiện client `tilt-tray-...` kết nối.

**Mở web trên laptop:** `http://localhost:3000`, đăng nhập bằng `WEB_USER` (mặc định `admin`) và `WEB_PASSWORD` trong `.env`.

**Cửa sổ 3: link Internet** (xem mục 4).

Tóm tắt thứ tự: **broker → backend → cắm ESP32 → tunnel**.

---

## 4. Tạo link Internet bằng Cloudflare Tunnel

Chạy sau khi backend (cửa sổ 2) đã chạy. Mở **cửa sổ PowerShell thứ 3**:

```powershell
cloudflared tunnel --url http://127.0.0.1:3000
```

Nếu báo không tìm thấy lệnh `cloudflared`, dùng đường dẫn đầy đủ:

```powershell
& "C:\Program Files (x86)\cloudflared\cloudflared.exe" tunnel --url http://127.0.0.1:3000
```

Sau vài giây, log in ra một khung có link dạng:

```
Your quick Tunnel has been created! Visit it at (it may take some time to be reachable):
https://ten-ngau-nhien.trycloudflare.com
```

- Chép link đó, mở trên điện thoại hoặc máy bất kỳ (4G, Wi-Fi khác đều được), đăng nhập bằng mật khẩu web.
- **Để cửa sổ này mở.** Đóng cửa sổ hoặc Ctrl+C thì link chết.
- Mỗi lần chạy lại, link **đổi thành link mới**.
- Không cần tài khoản Cloudflare. Không cần mở cổng modem.
- Muốn bấm vào thông báo Pushsafer là mở được web: thêm `PUBLIC_URL=<link>` vào `backend\.env` rồi chạy lại backend.

Máy khác cùng Wi-Fi **không** mở được `http://<IP laptop>:3000` vì backend chỉ nghe tại `127.0.0.1`. Máy khác luôn dùng link tunnel.

---

## 5. Nạp firmware, Serial Monitor và hiệu chuẩn

Tắt Serial Monitor (nếu đang mở) trước khi nạp, vì nó giữ cổng COM. Xem số cổng COM trong Device Manager → Ports (COM & LPT), mục **Silicon Labs CP210x**.

```powershell
$pio = "$env:USERPROFILE\.platformio\penv\Scripts\pio.exe"
& $pio run -e hardware -t upload --upload-port COM3      # build và nạp
& $pio device monitor -b 115200 --port COM3              # xem log, Ctrl+C để thoát
```

Cách khác trong VS Code: mở thư mục `web\`, thanh PlatformIO bên trái → **env:hardware** → **Upload** hoặc **Monitor**.

Log bình thường trong Serial Monitor:

- `NET wifi=connected` rồi `NET mqtt=connected` (Mosquitto phải đang chạy).
- Mỗi giây một dòng `SAMPLE ... sensorOk=1 ... angle=...`.

**Hiệu chuẩn mốc ngang (CAL):** đặt khay nằm ngang, đang ở chế độ giám sát, gõ `CAL` trong Serial Monitor rồi Enter. Giữ yên 3 giây, chờ `CAL done`. Mốc lưu trong flash, chỉ làm lại khi gắn lại cảm biến hoặc góc nằm ngang bị lệch nhiều.

---

## 6. Đổi mạng Wi-Fi hoặc dùng hotspot điện thoại

ESP32 và laptop **phải chung một mạng**. Người xem web qua link tunnel thì dùng mạng nào cũng được.

1. Bật hotspot ở băng tần **2,4 GHz** (ESP32 không bắt được 5 GHz).
   - iPhone: Cài đặt → Điểm truy cập cá nhân → bật **Tối đa hóa tính tương thích**.
   - Android: Điểm truy cập di động → **Băng tần AP: 2,4 GHz**.
2. Cho laptop vào mạng đó. Settings → Network & Internet → Wi-Fi → mạng đó → chọn **Private network** (mạng Public có thể bị tường lửa chặn cổng 1883).
3. Chạy `ipconfig`, lấy **IPv4 Address** của card Wi-Fi.
4. Sửa `firmware\secrets.h`: `WIFI_NAME`, `WIFI_PASSWORD`, `MQTT_HOST` = IP vừa lấy.
5. Nạp lại firmware và kiểm tra log (mục 5).

Mỗi lần dùng lại, chạy `ipconfig` để chắc IP chưa đổi. Nếu đổi, sửa `MQTT_HOST` và nạp lại. Muốn quay về Wi-Fi cũ thì sửa lại 3 dòng và nạp lại.

---

## 7. Kiểm tra ThingSpeak và Pushsafer

```powershell
npm.cmd --prefix backend run check:cloud              # ghi thử 1 bản vào mỗi channel ThingSpeak
npm.cmd --prefix backend run check:cloud -- --push    # thêm 1 thông báo Pushsafer (tốn 1 lượt)
```

Trên web, khối **Cloud và thông báo** hiện lần ghi gần nhất, lỗi (nếu có) và số thông báo đã gửi. Kênh ThingSpeak xem tại link trong khối đó.

---

## 8. Chạy không cần phần cứng: Wokwi và dữ liệu giả lập

**Lưu ý:** backend đọc `backend\.env`, nên dữ liệu mô phỏng cũng sẽ được ghi lên ThingSpeak và gửi thông báo thật. Khi chạy mô phỏng, đổi tên tạm:

```powershell
Rename-Item backend\.env .env.off      # tắt cloud, thông báo, mật khẩu
# ... chạy mô phỏng ...
Rename-Item backend\.env.off .env      # bật lại khi dùng mạch thật
```

### 8.1. Mô phỏng Wokwi

Lần đầu: trong VS Code, F1 → **Wokwi: Request a New License** và kích hoạt bằng tài khoản Wokwi.

```powershell
# Cửa sổ 1: broker chỉ cho máy này
& "C:\Program Files\mosquitto\mosquitto.exe" -c mosquitto.conf -v
# Cửa sổ 2: backend
npm.cmd --prefix backend start
# Cửa sổ 3: build firmware mô phỏng
& "$env:USERPROFILE\.platformio\penv\Scripts\pio.exe" run -e wokwi
```

Sau đó trong VS Code: F1 → **Wokwi: Start Simulator**. Panel TERMINAL → **Wokwi Terminal** là Serial của mô phỏng, gõ được các lệnh:

| Lệnh | Tác dụng |
| --- | --- |
| `CAL` | Hiệu chuẩn mốc ngang |
| `ACCEL x y z` | Đặt gia tốc giả lập (g), ví dụ `ACCEL 0.27564 0 0.96126` là 16° |
| `I2C` | Trở về đọc MPU6050 mô phỏng |
| `FAULT ON` / `FAULT OFF` | Giả lập lỗi cảm biến |

Web: `http://localhost:3000`. Thiết bị hiện tên `khay-01-WOKWI`. Chi tiết bảng góc thử: [web/README.md](web/README.md) mục "Chạy Wokwi trong VS Code".

### 8.2. Dữ liệu giả lập, không cần Wokwi

```powershell
# Cửa sổ 1: broker
& "C:\Program Files\mosquitto\mosquitto.exe" -c mosquitto.conf -v
# Cửa sổ 2: backend
npm.cmd --prefix backend start
# Cửa sổ 3: gửi góc mẫu 0 → 16 → 0 độ lặp lại
npm.cmd --prefix backend run simulate
```

Chỉ để xem giao diện. Nút điều khiển không có tác dụng vì không có ESP32 trả xác nhận. Không chạy cùng lúc với Wokwi.

### 8.3. Sửa giao diện có tải lại nhanh

```powershell
npm.cmd --prefix frontend run dev      # web tại http://localhost:5173, gọi API qua backend cổng 3000
```

---

## 9. Chạy test

```powershell
npm.cmd --prefix backend test                          # 38 test Node
node --test --test-name-pattern="<tên>" backend/       # một test theo tên

$env:MOSQUITTO_BIN = "C:\Program Files\mosquitto\mosquitto.exe"
npm.cmd --prefix backend run test:integration          # Mosquitto thật + ESP32 giả lập, cổng 19883/13000

npm.cmd --prefix frontend run build                    # kiểm tra build React
```

Test C++ (cần g++):

```powershell
New-Item -ItemType Directory -Force .tools | Out-Null
g++.exe -std=c++11 -Wall -Wextra -Werror tests/static_tilt.test.cpp -o .tools/static-tilt-test.exe ; .\.tools\static-tilt-test.exe
g++.exe -std=c++11 -Wall -Wextra -Werror tests/buzzer_alert.test.cpp -o .tools/buzzer-alert-test.exe ; .\.tools\buzzer-alert-test.exe
g++.exe -std=c++11 -Wall -Wextra -Werror tests/monitoring_control.test.cpp -o .tools/monitoring-control-test.exe ; .\.tools\monitoring-control-test.exe
```

---

## 10. Gọi API bằng PowerShell

Khi `.env` có `WEB_PASSWORD`, mọi API cần đăng nhập:

```powershell
$auth = @{ Authorization = "Basic " + [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes("admin:MAT_KHAU_WEB")) }
$api = "http://127.0.0.1:3000"

Invoke-RestMethod "$api/api/status" -Headers $auth | ConvertTo-Json -Depth 5
Invoke-RestMethod "$api/api/history" -Headers $auth | ConvertTo-Json -Depth 5
Invoke-RestMethod "$api/api/monitoring" -Headers $auth -Method Post -ContentType "application/json" -Body '{"enabled":false}'
Invoke-RestMethod "$api/api/monitoring" -Headers $auth -Method Post -ContentType "application/json" -Body '{"enabled":true}'
Invoke-RestMethod "$api/api/alert-settings" -Headers $auth -Method Post -ContentType "application/json" -Body '{"alertsEnabled":true,"thresholdOn":15,"thresholdOff":12}'
```

Xem bản tin MQTT trực tiếp:

```powershell
& "C:\Program Files\mosquitto\mosquitto_sub.exe" -h 127.0.0.1 -t "tilt-tray/telemetry" -t "tilt-tray/command/#" -v
```

---

## 11. Xử lý sự cố

| Hiện tượng | Cách xử lý |
| --- | --- |
| Mosquitto báo cổng 1883 đã dùng | Service Mosquitto chạy ngầm. PowerShell **Run as Administrator**: `Stop-Service mosquitto` |
| Web hiện "—", trạng thái mất dữ liệu | Cửa sổ broker còn chạy không. `ipconfig` có khớp `MQTT_HOST` không. Xem Serial Monitor có `NET mqtt=connected` không. Mạng Wi-Fi của laptop để Private |
| Serial Monitor lặp `NET wifi=disconnected` | Sai tên, mật khẩu Wi-Fi, hoặc mạng 5 GHz |
| Serial Monitor lặp `NET mqtt=retry` | Sai `MQTT_HOST`, broker chưa chạy, hoặc tường lửa chặn 1883 |
| Nạp firmware báo cổng COM bận | Đóng Serial Monitor hoặc Arduino IDE đang mở cổng đó |
| Không thấy cổng COM | Thiếu driver CP210x, hoặc cáp USB chỉ sạc không truyền dữ liệu |
| Còi bíp ngắn mỗi giây, web báo lỗi cảm biến | Dây SDA (D21), SCL (D22), nguồn 3V3, GND của MPU6050 |
| Nghiêng mà còi không kêu | Web đang ở chế độ "Chỉ gửi góc" hoặc đang tạm dừng. Chọn "Đo và cảnh báo" rồi Lưu |
| Góc khi nằm ngang lệch nhiều | Gõ `CAL` trong Serial Monitor (mục 5) |
| Bấm nút báo 504 hoặc 503 | 504: ESP32 chưa xác nhận trong 4 giây, xem trạng thái rồi thử lại. 503: chưa có dữ liệu mới từ ESP32 |
| `localhost:3000` không ra giao diện | Chưa build: `npm.cmd --prefix frontend run build` |
| Báo `--env-file-if-exists` không hợp lệ | Node quá cũ, cần 22.9 trở lên |
| Link tunnel không mở | Chạy lại cloudflared lấy link mới. Mạng trường có thể chặn, thử 4G |
| Không có thông báo điện thoại | App Pushsafer đã đăng nhập chưa. Mỗi loại cách nhau 60 giây. Xem lỗi ở khối "Cloud và thông báo" |
| ThingSpeak báo lỗi | Key trong `.env` sai hoặc đã đổi. Sửa rồi chạy lại backend |

Checklist riêng cho ngày demo (chuẩn bị, thứ tự bật, kịch bản demo, dự phòng): [HANDOFF.md](HANDOFF.md) mục 8. Câu hỏi vấn đáp có dẫn chứng code: [docs/Van_dap.md](docs/Van_dap.md).
