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

> **Trạng thái 15/12/2026:** các việc 1-5 bên dưới đã xong. File nộp là `docs/24_24127030.zip` (PPTX, PDF, STL), đã push lên `main`. Việc còn lại là thuyết trình, demo và vấn đáp: xem checklist ở mục 8 và câu hỏi trong `docs/Van_dap.md`. Chưa làm: đo sai số góc bằng thước, đo độ trễ, quay cảnh bấm nút từ điện thoại qua 4G.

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

## 8. Checklist ngày demo

Mọi lệnh chạy trong PowerShell tại `web/`, mỗi dịch vụ một cửa sổ. Hướng dẫn cài lại trên máy khác: mục "Dùng repo trên máy khác" trong `README.md` gốc.

### 8.1. Trước ngày demo (làm ở nhà)

- [ ] **Chọn mạng cho ESP32 và laptop.** Khuyên dùng hotspot điện thoại, băng tần **2,4 GHz** (ESP32 không bắt được 5 GHz). Cho laptop vào hotspot, chạy `ipconfig` lấy IPv4 của laptop.
- [ ] Sửa `web/firmware/secrets.h`: `WIFI_NAME`, `WIFI_PASSWORD` của hotspot, `MQTT_HOST` = IP vừa lấy. Nạp và kiểm tra theo mục "Nạp firmware và kiểm tra ESP32" trong `README.md` gốc (lệnh `pio.exe` đầy đủ đường dẫn, xem cổng COM trong Device Manager). Sau khi nạp, ESP32 chỉ vào được hotspot. Muốn về Wi-Fi nhà thì sửa lại và nạp lại.
- [ ] Windows thường coi mạng hotspot là mạng **Public** và chặn kết nối vào cổng 1883. Vào Settings → Network & Internet → Wi-Fi → mạng hotspot, chọn **Private network**, hoặc cho phép Mosquitto qua tường lửa ở cả mạng Public.
- [ ] Chạy thử toàn bộ một lần với hotspot theo mục 8.2. Ghi lại IP laptop trên hotspot (hotspot thường giữ nguyên IP cho cùng máy, nhưng phải kiểm tra lại hôm demo).
- [ ] Trên web chọn **"Đo và cảnh báo"**, ngưỡng **15° / 12°**, bấm Lưu. Lần cuối ngày 13/12 đang để "Chỉ gửi góc" nên còi im. Cài đặt lưu trong flash của ESP32, chỉ cần làm một lần.
- [ ] Kiểm tra dây SDA (D21), SCL (D22) chắc chắn. Tối 13/12 có 2 lần lỗi đọc cảm biến thoáng qua khi nghiêng hộp.
- [ ] Đặt khay nằm ngang, góc trên web gần 0°. Nếu lệch nhiều, mở `pio device monitor -b 115200`, gõ `CAL` khi khay nằm yên và đang giám sát (đợi 3 giây, thấy `CAL done`).
- [ ] `web/backend/.env` đủ key. Nếu đã đổi key ThingSpeak thì cập nhật rồi chạy `npm.cmd --prefix backend run check:cloud` (không thêm `-- --push` để khỏi tốn lượt Pushsafer). Pushsafer còn khoảng 45 lượt.
- [ ] `npm.cmd --prefix frontend run build` sau mỗi lần pull code mới.
- [ ] Điện thoại đã đăng nhập app Pushsafer và bật thông báo.
- [ ] Đọc `docs/Van_dap.md` và `docs/Kich_ban_Thuyet_trinh.md`.

### 8.2. Thứ tự bật hệ thống hôm demo

1. [ ] Bật hotspot. Laptop vào hotspot, `ipconfig` xác nhận IP trùng `MQTT_HOST`.
2. [ ] Cửa sổ 1, broker: `& "C:\Program Files\mosquitto\mosquitto.exe" -c mosquitto-lan.conf -v`
3. [ ] Cửa sổ 2, backend: `npm.cmd --prefix backend start`. Log phải có "Mật khẩu web: bật", ThingSpeak bật, Pushsafer bật.
4. [ ] Cắm USB ESP32 (cáp có truyền dữ liệu). Khoảng 10 giây sau, log broker có client `tilt-tray-...`, mở `http://localhost:3000` thấy góc và "Đang giám sát".
5. [ ] Cửa sổ 3, tunnel: `cloudflared tunnel --url http://127.0.0.1:3000` (hoặc `& "C:\Program Files (x86)\cloudflared\cloudflared.exe" ...`). Chép link `https://....trycloudflare.com`.
6. [ ] Mở link trên điện thoại **đã tắt Wi-Fi** (dùng 4G), đăng nhập. Gửi link và mật khẩu cho thầy nếu thầy muốn tự mở.
7. [ ] Thử nhanh trước khi lên trình bày: nghiêng quá 15° nghe còi, bấm Tạm dừng rồi Bắt đầu thấy LED tắt rồi sáng.

### 8.3. Trình tự demo gợi ý (3-5 phút)

1. Khay nằm ngang: web hiện góc gần 0°, trạng thái Bình thường, LED xanh sáng.
2. Nghiêng 16-20°: còi Dual-Tone kêu, web báo cảnh báo, điện thoại nhận thông báo Pushsafer sau vài giây.
3. Hạ về khoảng 13°: còi **vẫn kêu** (hysteresis). Hạ dưới 12°: còi tắt.
4. Trên điện thoại qua 4G, bấm **Tạm dừng giám sát**: LED tắt, góc ẩn. Bấm **Bắt đầu giám sát**: LED sáng, góc hiện lại. Nói rõ web chỉ báo thành công khi ESP32 đã xác nhận.
5. Đổi ngưỡng, ví dụ 10° / 8°, bấm Lưu, nghiêng 11° cho còi kêu. Sau đó **đặt lại 15° / 12°**.
6. Mở khối Lịch sử trên cloud: biểu đồ góc và bảng sự kiện đọc lại từ ThingSpeak.
7. (Tùy thời gian) Rút USB hơn 30 giây: sự kiện mất thiết bị và thông báo điện thoại.

Mỗi loại thông báo chỉ gửi lại sau 60 giây. Nếu vừa thử nghiêng ở mục 8.2 bước 7 thì chờ 1 phút trước khi demo bước 2.

### 8.4. Xử lý sự cố nhanh

| Hiện tượng | Kiểm tra |
| --- | --- |
| Web hiện "—", trạng thái dữ liệu cũ | Cửa sổ broker còn chạy không. `ipconfig` có đúng `MQTT_HOST` không. Mở `pio device monitor -b 115200` xem `NET wifi=connected`, `NET mqtt=connected`. Tường lửa Windows cho Mosquitto ở mạng Private. |
| ESP32 không vào Wi-Fi | Hotspot phải 2,4 GHz, đúng tên và mật khẩu trong `secrets.h`. |
| Mosquitto báo cổng 1883 đã dùng | Service Mosquitto đang chạy ngầm. PowerShell quyền Admin: `Stop-Service mosquitto`. |
| Còi bíp ngắn mỗi giây, web báo lỗi cảm biến | Dây SDA/SCL, nguồn 3V3 và GND của MPU6050. |
| Góc khi nằm ngang lệch nhiều | Gửi `CAL` qua Serial Monitor khi khay nằm yên (mục 8.1). |
| Không nghe còi khi nghiêng | Chế độ đang là "Chỉ gửi góc" hoặc đang tạm dừng. |
| Bấm nút báo hết thời gian chờ (504) | ESP32 chưa xác nhận. Xem trạng thái trên web rồi thử lại. Báo 503 nghĩa là chưa có dữ liệu mới từ ESP32. |
| Link tunnel không mở | Chạy lại cloudflared, link mới khác link cũ. Wi-Fi trường có thể chặn, chuyển sang 4G. |
| Không có thông báo điện thoại | App Pushsafer đã đăng nhập chưa, đang trong 60 giây chờ không, khối "Cloud và thông báo" trên web có báo lỗi không. |
| ThingSpeak báo lỗi | Key trong `.env` sai hoặc đã đổi. Sửa rồi chạy lại backend. |
| `localhost:3000` không ra trang | Chưa build frontend: `npm.cmd --prefix frontend run build`. |

### 8.5. Phương án dự phòng

- Mạch hỏng hoặc mạng hỏng: trình bày bằng slide 15-16, video `docs/images/hardware_2026-12-13/dieu_khien.mp4`, ảnh điện thoại và `backend_run2_events.json`.
- Cần minh họa luồng web mà không có ESP32: `npm.cmd --prefix backend run simulate` thay thiết bị bằng dữ liệu mẫu. Phải nói rõ đây là **dữ liệu giả lập**, không phải mạch thật.
- Sau buổi demo: tắt cloudflared, đổi 2 API key ThingSpeak và cập nhật `.env`.
