# Bàn giao chuyển máy - 13/12/2026

**Hạn nộp: 23h00 ngày 13/12/2026.** Đọc file này trước, sau đó `CLAUDE.md`, rồi `AGENTS.md` (trạng thái chi tiết đến 14/11, phần sau ngày đó nằm ở đây).

## 1. Prompt dán vào Claude Code trên máy mới

Mở thư mục repo (thư mục gốc, không phải `web/`) trong VS Code, chạy `claude`, rồi dán nguyên khối dưới đây:

```text
Tôi vừa chuyển máy. Đọc HANDOFF.md, CLAUDE.md, AGENTS.md, Qui-dinh-do-an.md và Yeu-cau-nop.md trước.
Hạn nộp là 23h tối nay (13/12/2026). Giúp tôi hoàn thành đồ án theo mục "Việc còn lại" trong HANDOFF.md.
Trước khi code, hãy đối chiếu Qui-dinh-do-an.md với hiện trạng, rồi đề xuất cho tôi một phương án
nhanh nhất cho cloud, thông báo điện thoại/email và truy cập qua Internet (nêu chi phí, tài khoản cần tạo,
thời gian ước tính), chờ tôi chọn rồi mới làm. Trao đổi bằng tiếng Việt.
```

## 2. Cài đặt trên máy mới (làm trước khi gọi Claude)

1. Cài Git, Node.js (LTS), VS Code + extension **PlatformIO IDE** và **Wokwi Simulator**, Mosquitto (mặc định cài vào `C:\Program Files\mosquitto`).
2. `git clone https://github.com/ChuHaiLi/VLCNTT-SoloLeveling.git`
3. Trong `web/`: `npm.cmd --prefix backend ci` và `npm.cmd --prefix frontend ci`.
4. **Driver USB của ESP32:** board dùng chip **CP2102**. Cài "Silicon Labs CP210x" từ trang Silicon Labs, nếu không Windows sẽ không tạo cổng COM.
5. **`web/firmware/secrets.h` KHÔNG có trong Git** (chứa Wi-Fi). Chép thủ công từ máy cũ bằng USB, hoặc tạo lại: `Copy-Item firmware/secrets.example.h firmware/secrets.h`, điền Wi-Fi 2,4 GHz, `MQTT_HOST` = IPv4 LAN của máy mới (`ipconfig`), và đặt `#define BUZZER_PASSIVE 1`. Không có dấu cách thừa trong chuỗi IP.
6. Mở cổng 1883 (PowerShell Administrator, mạng Wi-Fi ở profile Private):
   ```powershell
   New-NetFirewallRule -DisplayName "MQTT 1883 LAN" -Direction Inbound -Protocol TCP -LocalPort 1883 -Action Allow -Profile Private
   ```
7. `pio` thường không có trong PATH. Dùng `C:\Users\<tên>\.platformio\penv\Scripts\pio.exe` hoặc nút PlatformIO trong VS Code (chọn `env:hardware`).

## 3. Chạy hệ thống với phần cứng thật

Mỗi lệnh một terminal, tại `web/`:

```powershell
& "C:\Program Files\mosquitto\mosquitto.exe" -c mosquitto-lan.conf -v   # broker nghe 0.0.0.0, KHÔNG dùng mosquitto.conf (chỉ localhost, cho Wokwi)
npm.cmd --prefix backend start
npm.cmd --prefix frontend run dev
pio run -e hardware -t upload --upload-port COMx                       # chỉ khi cần nạp lại
pio device monitor -e hardware --port COMx
```

- Nếu cổng 1883 đã bị chiếm, kiểm tra bằng `Get-NetTCPConnection -LocalPort 1883 -State Listen`. Máy cũ từng có một Mosquitto chạy quyền admin giữ cổng ở `127.0.0.1`, phải tắt bằng terminal Administrator.
- Kiểm tra nhanh: `http://127.0.0.1:3000/api/health` phải có `"brokerConnected":true`.
- Đổi máy là đổi IP LAN, nên phải sửa `MQTT_HOST` trong `secrets.h` và **nạp lại firmware**.

## 4. Phần cứng thật đã lắp (sau ngày 14/11)

Đây là tiến triển mới, `AGENTS.md` chưa ghi.

| Thành phần | Thực tế |
| --- | --- |
| ESP32 | DevKit chip USB CP2102. Board rộng, cắm breadboard bị che hết lỗ trống, nên **đặt ngoài breadboard**, nối bằng dây dupont cái-đực |
| Ray `+` | Nối **3V3** ESP32. Cấp cho VCC MPU6050 và VCC buzzer |
| Ray `-` | GND ESP32, GND MPU6050, AD0, GND buzzer, cathode LED |
| MPU6050 (GY-521) | Breadboard cột 30-37. SCL → D22, SDA → D21. **Đã hàn header thẳng** (trước khi hàn bị lỗi I²C liên tục) |
| Buzzer | Module **passive 3 chân (GND, I/O, VCC), kích mức thấp**, cột 42-44. I/O → D25. Cấu hình `BUZZER_PASSIVE 1` |
| LED xanh | D26 → điện trở 330 Ω (cột 47-51) → anode (cột 51), cathode (cột 52) → ray `-` |

Kết quả đã quan sát (người dùng báo và log Serial, **chưa có ảnh hay log lưu vào `docs/`**):

- Build và nạp `env:hardware` thành công. Log có `NET wifi=connected` và `NET mqtt=connected`.
- Trước khi hàn: `sensorOk=0`, lỗi `Wire requestFrom` liên tục, bíp lỗi phát ra. Sau khi hàn: người dùng báo hoạt động tốt và đã chạy `CAL`.
- Lần cuối web **không có dữ liệu** vì Mosquitto đã bị tắt (`brokerConnected:false`). Đã hướng dẫn chạy lại `mosquitto-lan.conf` nhưng **chưa xác nhận** web hiện dữ liệu từ thiết bị thật.
- Chưa thử có hệ thống chuỗi góc 0°/10°/16°/14°/11°, pause/resume và LED trên thiết bị thật.

Hạn chế đã biết của firmware (chưa sửa): ở chế độ passive, lúc im lặng chân D25 giữ mức thấp, nên module kích mức thấp vẫn cấp dòng một chiều cho buzzer (không kêu, hao dòng nhỏ). Khi bus I²C lỗi, vòng lặp có thể kẹt đến khoảng 2 giây.

## 5. Đối chiếu yêu cầu (`Qui-dinh-do-an.md`)

| Yêu cầu | Hiện trạng |
| --- | --- |
| Board ESP8266 hoặc tương đương có Internet | Đạt (ESP32, đã chạy Wi-Fi thật) |
| ≥ 1 INPUT, ≥ 1 OUTPUT | Đạt (MPU6050. Buzzer, LED) |
| Xem INPUT trên web **qua Internet** | Đạt, có minh chứng 13/12 tối: điện thoại dùng mạng di động và một máy ở nơi khác mở link tunnel (`web_dien_thoai.jpg`, `web_tu_xa.jpg`) |
| Điều khiển OUTPUT từ web **qua Internet** | Pause/resume trên mạch thật làm LED tắt/sáng (`dieu_khien.mp4`, sự kiện 20:26-20:27). Video quay trình duyệt trên laptop, chưa có ảnh bấm nút từ điện thoại qua 4G |
| Lưu dữ liệu/lịch sử lên **cloud** | Đạt (ThingSpeak, key thật). Lượt tối 13/16 sự kiện lên cloud, 3 sự kiện trùng giây với sự kiện trước bị thiếu, chưa rõ nguyên nhân |
| Thông báo **điện thoại/email** khi khẩn cấp | Đạt (Pushsafer, `thong_bao_dien_thoai.jpg`: sự kiện 20:25:49, máy nhận 20:25:51) |
| Chỉ Node-RED hoặc code thủ công | Đạt (Express + React viết tay) |

## 6. Việc còn lại trước 23h (theo thứ tự ưu tiên đề xuất)

1. **Cloud + thông báo + Internet:** người dùng đã chọn ThingSpeak (2 channel *Mau do*, *Su kien*), Pushsafer và Cloudflare Quick Tunnel. Ngày 13/12 đã code ở backend (`events.mjs`, `thingspeak.mjs`, `history.mjs`, `pushsafer.mjs`, mật khẩu web) và web (biểu đồ, bảng sự kiện đọc lại từ cloud). Firmware không đổi. Backend 37/37 test và integration Mosquitto đạt, chạy thử với `simulate` phát hiện đúng sự kiện. **Chưa thử với key thật, tunnel thật và ESP32 thật.** Cách chạy: `web/README.md` mục 4.5. Máy mới đã cài `cloudflared` tại `C:\Program Files (x86)\cloudflared\`.
   **Cập nhật 13/12 chiều:** đã thử với ESP32 thật qua tunnel (log trong `docs/images/hardware_2026-12-13/`). Sau lượt thử đã sửa backend: hai channel ThingSpeak dùng chung một khe ghi 16 giây, câu sự kiện ALARM_ON đổi thành "Bật cảnh báo nghiêng: góc ... (ngưỡng bật ...)". Đã tạo `docs/24_24127030.docx/.pdf` (thêm chương 11, 40 trang) và `docs/24_24127030.pptx` (thêm slide 12-15, 20 slide). Bản `24127030.*` giữ nguyên. Ảnh tùy chọn chưa có: `anh_phan_cung`, `web_dien_thoai`, `thong_bao_dien_thoai` (jpg/png) trong thư mục minh chứng, script dựng lại tự chèn nếu có.
   **Cập nhật 13/12 tối (20:35):** người dùng chạy lượt thứ hai 19:59-20:30 với broker, backend, tunnel và chụp đủ ảnh, có STL `docs/24_24127030.stl`. Sự kiện backend lưu ở `backend_run2_events.json`. Báo cáo dựng lại 43 trang (Hình 20-23, HW05/08/09 cập nhật, thêm HW10 lỗi cảm biến thoáng qua 0,5 s, có thể do dây dupont). Slide 21 trang, thêm slide ảnh thực tế. Lưu ý: lúc 20:27:49 người dùng đổi cài đặt sang "Chỉ gửi góc", cần bật lại "Đo và cảnh báo" trước demo.
2. **Thử phần cứng thật và lưu minh chứng:** web hiện dữ liệu, chuỗi góc, pause/resume, LED, thông báo. Lưu ảnh và log vào `docs/images/` (thư mục mới theo ngày).
3. **Cập nhật báo cáo và slide** (`docs/24127030.docx`, `.pptx`) theo `Yeu-cau-nop.md`: sơ đồ truyền nhận có cloud và thông báo, ảnh web, ảnh phần cứng thật. Bản cũ đã nộp ở mốc đề cương. Hỏi người dùng trước khi sửa và giữ bản cũ.
4. **Xuất STL** từ Fusion (thiết kế nằm trên tài khoản Fusion cloud, project `TiltTray_Report`, repo không có file `.f3d`/`.stl`).
5. **Đóng gói nộp:** `MASONHOM_MSSV.zip` gồm `.PPTX`, `.PDF`, `.STL`, `.JSON` (JSON chỉ khi có, thường là flow Node-RED, dự án này viết tay nên có thể không cần). Nhóm 24, MSSV 24127030, làm cá nhân. Tên dự kiến `24_24127030.zip`, cần đối chiếu lại quy ước đặt tên với giảng viên.

## 7. Lưu ý khi làm tiếp

- Không đưa Wi-Fi, mật khẩu, token cloud hay khóa bot vào Git. Dùng `secrets.h` (firmware) và `.env` (backend), cả hai đã bị ignore.
- `web/.vscode/launch.json` bị PlatformIO tự ghi đường dẫn tuyệt đối. Không commit thay đổi đó.
- Không khẳng định kết quả chưa thử. Phân biệt Wokwi, peer giả lập và phần cứng thật.
