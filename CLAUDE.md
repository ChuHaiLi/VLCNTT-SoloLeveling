# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Đồ án cá nhân môn Vật lý cho CNTT (HCMUS, lớp 24C11): hộp ESP32 + MPU6050 đo và cảnh báo độ nghiêng **tĩnh** của khay chở hàng, kèm web giám sát. Trao đổi với người dùng bằng tiếng Việt. **Đọc `AGENTS.md` trước**: đó là nguồn chính về trạng thái đồ án, quyết định đã chốt, mức độ minh chứng và quy ước viết báo cáo. Không lặp lại nội dung đó ở đây. Trạng thái sau ngày 14/11 (phần cứng thật, hạn nộp, việc còn lại) nằm ở `HANDOFF.md`. Yêu cầu chính thức mới nhất: `Qui-dinh-do-an.md`, `Yeu-cau-nop.md`.

## Quy tắc quan trọng (chi tiết trong AGENTS.md)

- Mã và cấu hình thực tế quyết định hành vi. Không khẳng định kết quả thực nghiệm chưa có bằng chứng. Phân biệt rõ mô phỏng Wokwi, giả lập peer ESP32 và phần cứng thật.
- Chưa có motor, tự cân bằng, gyro trong firmware. Không trình bày là đã có.
- Cloud ThingSpeak, thông báo Pushsafer và truy cập qua Cloudflare Tunnel (13/12) nằm ở backend, firmware không đổi. Chỉ ghi "đã thử với key/thiết bị thật" khi có ảnh hoặc log minh chứng (xem `HANDOFF.md`, `web/README.md` mục 4.5).
- Không tự push, tạo remote, sửa DOCX/PPTX đã nộp hay đưa Wi-Fi/token vào repo. `firmware/secrets.h` bị ignore.
- Style: 4 spaces, Allman braces cho JS/C++. Trong lời văn tài liệu hạn chế `;` và `—`/`–`.
- Đọc file tiếng Việt bằng UTF-8 (`Get-Content -Encoding UTF8`).

## Lệnh thường dùng

Hướng dẫn chạy đầy đủ cho người dùng (phần cứng thật, Cloudflare Tunnel, hotspot, xử lý sự cố): `HUONG_DAN_CHAY.md`.

Chạy trong PowerShell tại `web/` (mở `web/` trong VS Code để dùng PlatformIO/Wokwi):

```powershell
npm.cmd --prefix backend ci ; npm.cmd --prefix frontend ci
npm.cmd --prefix backend test                          # tất cả test Node
node --test backend/control.test.mjs                   # một file test (chạy từ web/)
node --test --test-name-pattern="<tên>" backend/       # một test theo tên
npm.cmd --prefix backend run test:integration          # cần Mosquitto, broker/API riêng 19883/13000, peer ESP32 giả lập
npm.cmd --prefix frontend run build
pio run -e wokwi                                       # build firmware mô phỏng, sau đó F1 → Wokwi: Start Simulator
pio run -e hardware                                    # cần firmware/secrets.h (sao từ secrets.example.h)
```

Test C++ (cần g++, mỗi file `tests/*.test.cpp` biên dịch riêng):

```powershell
New-Item -ItemType Directory -Force .tools
g++.exe -std=c++11 -Wall -Wextra -Werror tests/static_tilt.test.cpp -o .tools/static-tilt-test.exe
.\.tools\static-tilt-test.exe
```

Chạy hệ thống demo, mỗi dịch vụ một terminal tại `web/`: `mosquitto.exe -c mosquitto.conf -v`, `npm.cmd --prefix backend start` (port 3000), `npm.cmd --prefix frontend run dev` (port 5173, proxy `/api`). `npm.cmd --prefix backend run simulate` thay thiết bị bằng dữ liệu mẫu, không chạy cùng Wokwi. Không có linter/formatter.

## Kiến trúc

Mã nằm trong `web/`; `docs/` chứa báo cáo/slide/ảnh (không phải mã). Hai luồng xuyên nhiều file:

1. **Telemetry**: MPU6050 → ESP32 (`firmware/tilt_tray.cpp`) → MQTT `tilt-tray/telemetry` (~500 ms) → `backend/index.mjs` → `state.mjs` giữ **một snapshot mới nhất trong RAM** (không database) → `GET /api/status` (`app.mjs`) → React (`frontend/src/main.jsx`, poll 1 s). Quá 5000 ms không có telemetry hợp lệ thì API không trả reading cũ, web ẩn góc.
2. **Điều khiển**: React → `POST /api/monitoring` → `control.mjs` publish `SET_MONITORING <bootId> <requestId> <0|1>` lên `tilt-tray/command/<deviceId>` (QoS 0, không retain) → ESP32 áp dụng và trả xác nhận **qua trường metadata trong telemetry** (`lastCommandId`, `monitoringEnabled`, `modeLedOn`), không có topic ACK riêng. `control.mjs` đối chiếu thiết bị/phiên/request ID, timeout ~4 s; HTTP chỉ thành công khi ACK khớp. Đổi trường telemetry phải sửa đồng thời firmware, `state.mjs` (validator, vẫn nhận bản tin cũ thiếu nhóm control), `control.mjs`, frontend và test.

Firmware: một file nguồn duy nhất `tilt_tray.cpp` dùng chung Wokwi và thiết bị thật, chọn bằng `TILT_WOKWI` (env `wokwi` / `hardware` trong `platformio.ini`, cấu hình ở `config.h`). Logic thuần được tách thành header có test C++ độc lập: `static_tilt.h` (góc XYZ so với vector mốc CAL, EMA, hysteresis), `buzzer_alert.h` (Dual-Tone/bíp lỗi không chặn bằng `millis()`), `monitoring_control.h` (pause/resume, lệnh, ngưỡng, chế độ). Task FreeRTOS riêng xử lý Wi-Fi/MQTT và chuyển snapshot qua queue để mất broker không chặn đọc/còi. Cấu hình lưu Preferences: `ref-v1` (vector CAL), `alarm-v1` (ngưỡng + chế độ).

Wokwi: `diagram.json` dùng nhãn chân `D21/D22/D25/D26` theo part, giữ nguyên. Serial 115200 qua Wokwi Terminal có lệnh `I2C`, `CAL`, `ACCEL x y z` (bỏ qua I²C), `FAULT ON|OFF`. Mosquitto chạy trên máy Windows, Wokwi tới broker qua `host.wokwi.internal:1883`.

Tài liệu kỹ thuật có số dòng mã: `web/docs/Tech_Stack.md`, `web/docs/Luong_va_Chuc_nang.md` (274 liên kết dòng, phải kiểm tra lại nếu sửa code). Giao thức và cách thử chi tiết: `web/README.md`.
