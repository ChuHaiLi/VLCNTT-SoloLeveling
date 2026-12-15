# Hộp cảnh báo độ nghiêng và giám sát qua web

ESP32 đọc gia tốc từ MPU6050 để đo độ nghiêng tĩnh của khay, phát cảnh báo tại thiết bị và cho phép theo dõi, bật hoặc tạm dừng giám sát từ website.

| Thư mục | Nội dung |
| --- | --- |
| [web/](web/README.md) | Firmware ESP32, Wokwi, backend Express, frontend React và lệnh chạy, kiểm thử |
| [web/docs/](web/docs/) | [Tech stack](web/docs/Tech_Stack.md), [kiến trúc, luồng dữ liệu và chức năng](web/docs/Luong_va_Chuc_nang.md) |
| [docs/](docs/README.md) | Báo cáo, slide, kịch bản vấn đáp, quy định học phần, bản vẽ, ảnh và kết quả mô phỏng |

Mở `web/` trong VS Code để chạy Wokwi và PlatformIO. Xem [AGENTS.md](AGENTS.md) để biết các quyết định và tình trạng triển khai.

## Dùng repo trên máy khác

Bản nộp cuối kỳ nằm ở `docs/24_24127030.zip` (PPTX, PDF, STL). Nguồn của từng file và minh chứng phần cứng ngày 13/12/2026 nằm trong `docs/` và `docs/images/hardware_2026-12-13/`.

### Phần mềm cần cài

| Phần mềm | Dùng cho |
| --- | --- |
| Node.js 22.9 trở lên | Backend (cần `--env-file-if-exists`), frontend, test |
| Mosquitto | Broker MQTT. Mặc định ở `C:\Program Files\mosquitto\mosquitto.exe` |
| VS Code, extension PlatformIO IDE và Wokwi Simulator | Build, nạp firmware và mô phỏng |
| Driver CP210x | Nhận cổng COM của ESP32 DevKit (chip USB CP2102) |
| cloudflared | Mở web ra Internet (Cloudflare Quick Tunnel) |
| g++ (MSYS2 UCRT64) | Chỉ khi chạy test C++ |

### File không có trong Git và cách tạo lại

| File hoặc thư mục | Lý do không có | Cách tạo lại |
| --- | --- | --- |
| `web/firmware/secrets.h` | Chứa Wi-Fi | Sao `secrets.example.h` thành `secrets.h`, điền `WIFI_NAME`, `WIFI_PASSWORD` và `MQTT_HOST` là IP LAN của máy chạy Mosquitto (`ipconfig`). Nếu module còi là loại thụ động thì đặt `BUZZER_PASSIVE 1` |
| `web/backend/.env` | Chứa key ThingSpeak, Pushsafer và mật khẩu web | Sao `web/backend/.env.example` thành `.env` rồi điền. Để trống một key thì tính năng đó tắt |
| `web/backend/node_modules/`, `web/frontend/node_modules/` | Tải lại được | `npm.cmd --prefix backend ci` và `npm.cmd --prefix frontend ci` tại `web/` |
| `web/frontend/dist/` | Kết quả build | `npm.cmd --prefix frontend run build` tại `web/`. Backend phục vụ thư mục này ở cổng 3000 |
| `web/.pio/` | Kết quả build PlatformIO | `pio run -e wokwi` hoặc `pio run -e hardware` tại `web/` |
| `web/.tools/` | File test C++ đã biên dịch | Chạy các lệnh `g++.exe` trong [web/README.md](web/README.md) (mục Phạm vi hiện tại và Âm thanh Dual-Tone Alert) |
| `*.log` | Log chạy máy | Tự sinh khi chạy. Riêng hai log minh chứng trong `docs/images/hardware_2026-12-13/` đã được đưa vào Git |
| Bản thiết kế Fusion gốc | Nằm trên Fusion cloud | Project `TiltTray_Report`. Repo chỉ có ảnh và file STL đã xuất |

### Chạy toàn hệ thống với ESP32 thật

Mỗi lệnh một cửa sổ PowerShell tại `web/`:

```powershell
npm.cmd --prefix backend ci ; npm.cmd --prefix frontend ci     # lần đầu
& "C:\Program Files\mosquitto\mosquitto.exe" -c mosquitto-lan.conf -v
npm.cmd --prefix frontend run build ; npm.cmd --prefix backend start
cloudflared tunnel --url http://127.0.0.1:3000                 # tùy chọn: link https://....trycloudflare.com
```

- Web ở `http://localhost:3000`, đăng nhập bằng `WEB_USER`/`WEB_PASSWORD` trong `.env`. Máy khác mở bằng link tunnel.
- ESP32 và máy chạy Mosquitto phải chung một mạng Wi-Fi. Khi đổi mạng (ví dụ dùng hotspot điện thoại), IP máy đổi nên phải sửa `MQTT_HOST` và nạp lại firmware. Người xem web qua tunnel dùng mạng nào cũng được.
- Kiểm tra key cloud và thông báo: `npm.cmd --prefix backend run check:cloud -- --push`.

### Nạp firmware và kiểm tra ESP32

`pio` thường không có trong PATH, nên gọi theo đường dẫn đầy đủ (hoặc dùng thanh PlatformIO trong VS Code, chọn `env:hardware` rồi Upload hoặc Monitor). Chạy tại `web/`, đổi `COM3` theo Device Manager:

```powershell
$pio = "$env:USERPROFILE\.platformio\penv\Scripts\pio.exe"
& $pio run -e hardware -t upload --upload-port COM3     # tắt Serial Monitor trước, vì nó giữ cổng COM
& $pio device monitor -b 115200 --port COM3             # Ctrl+C để thoát
```

Trong Serial Monitor phải thấy `NET wifi=connected` rồi `NET mqtt=connected` (Mosquitto phải đang chạy). Lặp lại `NET mqtt=retry` thì kiểm tra `MQTT_HOST` khớp `ipconfig`, mạng Wi-Fi của laptop để chế độ Private, cửa sổ Mosquitto còn chạy. Khi khay nằm ngang và đang giám sát, gõ `CAL` để lấy lại mốc ngang (giữ yên 3 giây, chờ `CAL done`).

Đổi sang mạng khác, ví dụ hotspot điện thoại: xem checklist trong [HANDOFF.md](HANDOFF.md) mục 8.1.

Chi tiết từng phần: [web/README.md](web/README.md) mục 4.2 (chạy cục bộ), 4.5 (cloud, thông báo, Internet) và 5 (phần cứng).
