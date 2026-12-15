# Chuẩn bị vấn đáp đồ án cuối kỳ

Đề tài: Hộp cảnh báo độ nghiêng và giám sát qua web. Lưu Chí Hải, MSSV 24127030, nhóm 24, lớp 24C11.

Mỗi câu gồm câu trả lời ngắn để nói và dẫn chứng mã (đường dẫn kèm số dòng, bấm được trên GitHub hoặc VS Code). Số liệu thực nghiệm lấy từ lượt thử phần cứng ngày 13/12/2026, minh chứng trong [docs/images/hardware_2026-12-13/](images/hardware_2026-12-13/). Kịch bản nói theo từng slide nằm ở [Kich_ban_Thuyet_trinh.md](Kich_ban_Thuyet_trinh.md).

Quy ước khi trả lời: chỉ khẳng định điều có mã hoặc log chứng minh. Phân biệt rõ mô phỏng Wokwi, peer ESP32 giả lập trong test và mạch thật.

## Mục lục

1. [Tổng quan và quy định đồ án](#1-tổng-quan-và-quy-định-đồ-án)
2. [Vật lý và cách tính góc](#2-vật-lý-và-cách-tính-góc)
3. [Cảnh báo, còi và LED](#3-cảnh-báo-còi-và-led)
4. [Firmware ESP32](#4-firmware-esp32)
5. [MQTT và điều khiển từ web](#5-mqtt-và-điều-khiển-từ-web)
6. [Backend và web](#6-backend-và-web)
7. [Cloud ThingSpeak](#7-cloud-thingspeak)
8. [Thông báo điện thoại Pushsafer](#8-thông-báo-điện-thoại-pushsafer)
9. [Truy cập qua Internet và bảo mật](#9-truy-cập-qua-internet-và-bảo-mật)
10. [Phần cứng](#10-phần-cứng)
11. [Kiểm thử và kết quả](#11-kiểm-thử-và-kết-quả)
12. [Hạn chế và hướng phát triển](#12-hạn-chế-và-hướng-phát-triển)
13. [Bảng số cần nhớ](#13-bảng-số-cần-nhớ)

---

## 1. Tổng quan và quy định đồ án

### 1.1. Sản phẩm của em làm gì?

Hộp gắn trên khay chở hàng. MPU6050 đo gia tốc, ESP32 tính góc nghiêng tĩnh so với mốc ngang đã hiệu chuẩn. Góc vượt 15° thì còi kêu tại hộp. Dữ liệu gửi qua MQTT về backend trên laptop, web hiển thị góc, cho tạm dừng hoặc bắt đầu giám sát, đổi ngưỡng. Backend ghi lịch sử lên ThingSpeak, gửi thông báo Pushsafer về điện thoại khi khẩn cấp và mở web ra Internet qua Cloudflare Tunnel.

### 1.2. Đồ án đáp ứng quy định thế nào?

| Quy định | Cách đáp ứng | Dẫn chứng |
| --- | --- | --- |
| Board có Internet | ESP32 kết nối Wi-Fi, MQTT | [tilt_tray.cpp:404-474](../web/firmware/tilt_tray.cpp#L404-L474) |
| ≥ 1 INPUT, ≥ 1 OUTPUT | INPUT MPU6050. OUTPUT còi D25, LED D26 | [tilt_tray.cpp:20-29](../web/firmware/tilt_tray.cpp#L20-L29) |
| Xem INPUT trên web qua Internet | `GET /api/status`, web poll 1 giây, công khai qua tunnel | [app.mjs:48-63](../web/backend/app.mjs#L48-L63), [main.jsx:162](../web/frontend/src/main.jsx#L162) |
| Điều khiển OUTPUT qua Internet | `POST /api/monitoring` đổi chế độ và LED D26 | [app.mjs:88-105](../web/backend/app.mjs#L88-L105), [tilt_tray.cpp:325-326](../web/firmware/tilt_tray.cpp#L325-L326) |
| Lưu lên cloud | ThingSpeak, 2 channel | [thingspeak.mjs:117-147](../web/backend/thingspeak.mjs#L117-L147) |
| Thông báo khẩn cấp | Pushsafer | [pushsafer.mjs:7-11](../web/backend/pushsafer.mjs#L7-L11) |
| Node-RED hoặc code thủ công | Express và React viết tay | [web/backend/](../web/backend/), [web/frontend/src/](../web/frontend/src/) |

Minh chứng thật: ảnh web trên điện thoại dùng mạng di động (`web_dien_thoai.jpg`), máy ở nơi khác mở link (`web_tu_xa.jpg`), thông báo (`thong_bao_dien_thoai.jpg`), video điều khiển LED (`dieu_khien.mp4`), danh sách sự kiện (`backend_run2_events.json`).

### 1.3. Sơ đồ truyền nhận gồm những đối tượng nào?

MPU6050 → ESP32 (I²C) → còi, LED (GPIO). ESP32 ↔ Mosquitto (MQTT, LAN) ↔ Backend. Backend → ThingSpeak (ghi), ThingSpeak → Backend (đọc lịch sử), Backend → Pushsafer → điện thoại, Trình duyệt ↔ Cloudflare Tunnel ↔ Backend. ESP32 không gọi Internet trực tiếp. Hình 18 và Bảng 17 trong báo cáo ghi rõ gửi gì trên từng mũi tên.

---

## 2. Vật lý và cách tính góc

### 2.1. MPU6050 đo cái gì? Vì sao đo được góc nghiêng?

Gia tốc kế MEMS đo **lực riêng** (specific force), tức gia tốc thật trừ gia tốc trọng trường. Khi khay đứng yên, gia tốc thật bằng 0, nên cảm biến chỉ đo phản lực của trọng lực, độ lớn khoảng 1 g, hướng thẳng đứng. Khay nghiêng thì vector này đổi hướng trong hệ trục của cảm biến. Góc giữa vector hiện tại và vector lúc nằm ngang chính là góc nghiêng.

Đọc 6 byte từ thanh ghi 0x3B, thang ±2 g nên 16384 LSB ứng với 1 g:

- Cấu hình ±2 g: [tilt_tray.cpp:111-117](../web/firmware/tilt_tray.cpp#L111-L117)
- Đọc và đổi sang g: [tilt_tray.cpp:146-162](../web/firmware/tilt_tray.cpp#L146-L162)

### 2.2. Công thức tính góc?

Gọi **r** là vector mốc đã chuẩn hóa (lúc CAL), **a** là vector đo được:

θ = atan2(|r × a|, r · a) × 180/π

Hằng số 57,2957795131 chính là 180/π. Kết quả là **góc nghiêng tổng** từ 0° đến 180°, theo mọi hướng, không tách thành pitch và roll.

Dẫn chứng: [static_tilt.h:39-53](../web/firmware/static_tilt.h#L39-L53)

### 2.3. Sao không dùng acos(r·a / |r||a|)?

acos có đạo hàm vô hạn ở gần 0°, nên sai số làm tròn của float bị khuếch đại đúng ở vùng góc nhỏ, là vùng khay hay ở. atan2 với tích có hướng và tích vô hướng cho kết quả ổn định ở mọi góc và không cần chuẩn hóa **a**.

### 2.4. Hiệu chuẩn CAL làm gì? Vì sao không lấy luôn trục Z?

Cảm biến có thể gắn lệch trong hộp và hộp có thể gắn lệch trên khay. CAL lấy trung bình 30 mẫu (khoảng 3 giây) khi khay nằm ngang, cần ít nhất 25 mẫu hợp lệ, chuẩn hóa thành vector đơn vị rồi lưu vào Preferences (bộ nhớ flash) với khóa `ref-v1`. Mất điện vẫn giữ mốc. Chưa có mốc thì mặc định dùng +Z.

- Trung bình và lưu: [tilt_tray.cpp:225-270](../web/firmware/tilt_tray.cpp#L225-L270)
- Chuẩn hóa: [static_tilt.h:23-32](../web/firmware/static_tilt.h#L23-L32)
- Đọc lại khi khởi động: [tilt_tray.cpp:605-618](../web/firmware/tilt_tray.cpp#L605-L618)

### 2.5. Vì sao gọi là góc nghiêng "tĩnh"? Khi xe chạy thì sao?

Khi xe tăng tốc, phanh hay vào cua, gia tốc thật khác 0 nên vector đo được lệch khỏi phương trọng lực và góc tính ra bị sai. Firmware không tách được gia tốc chuyển động khỏi trọng lực. Em chỉ chặn trường hợp quá rõ: độ lớn vector phải nằm trong 0,65 đến 1,35 g, ngoài khoảng đó mẫu bị coi là không hợp lệ.

Dẫn chứng: [static_tilt.h:12-21](../web/firmware/static_tilt.h#L12-L21)

### 2.6. Sao không dùng con quay (gyro) và bộ lọc bù?

Phạm vi đồ án là nghiêng tĩnh. Gyro đo vận tốc góc, tích phân ra góc sẽ bị trôi theo thời gian, phải kết hợp gia tốc kế bằng bộ lọc bù hoặc Kalman. Đó là hướng phát triển (mục 7 [web/README.md](../web/README.md)). Firmware hiện tại **không dùng gyro**.

### 2.7. Bộ lọc EMA là gì? Hệ số 0,25 nghĩa là gì?

Trung bình trượt hàm mũ: góc_lọc = 0,75 × góc_lọc_cũ + 0,25 × góc_thô, mỗi 100 ms. Hằng số thời gian τ = −T / ln(1 − α) = −0,1 / ln 0,75 ≈ 0,35 giây. Bộ lọc làm mượt rung nhẹ nhưng vẫn phản ứng dưới 1 giây. Sau khi lỗi đọc hoặc tạm dừng, bộ lọc khởi tạo lại bằng giá trị thô đầu tiên để không kéo theo góc cũ.

Dẫn chứng: [tilt_tray.cpp:212-220](../web/firmware/tilt_tray.cpp#L212-L220)

### 2.8. Tần số lấy mẫu và gửi dữ liệu?

Đọc cảm biến mỗi 100 ms (10 Hz). Gửi telemetry mỗi 500 ms. Log thật ghi `maxGapMs` 100-101 ms, tức vòng lặp giữ đúng nhịp.

Dẫn chứng: [tilt_tray.cpp:31-32](../web/firmware/tilt_tray.cpp#L31-L32), [tilt_tray.cpp:651-680](../web/firmware/tilt_tray.cpp#L651-L680)

---

## 3. Cảnh báo, còi và LED

### 3.1. Vì sao có hai ngưỡng 15° và 12° (hysteresis)?

Nếu chỉ một ngưỡng 15°, góc dao động quanh 15° sẽ làm còi bật tắt liên tục. Với hysteresis, cảnh báo bật khi góc ≥ 15° và chỉ tắt khi góc ≤ 12°. Trong vùng 12-15° giữ nguyên trạng thái trước. Log thật: còi vẫn kêu ở 13,28° và 14,45° sau khi đã bật.

Dẫn chứng: [monitoring_control.h:18-21](../web/firmware/monitoring_control.h#L18-L21). Backend có hàm tương đương để test: [state.mjs:88-99](../web/backend/state.mjs#L88-L99)

### 3.2. Đổi ngưỡng từ web thì có ràng buộc gì?

Ngưỡng bật ≤ 90°, ngưỡng tắt < ngưỡng bật. ESP32 kiểm tra lại khi nhận lệnh, lưu vào Preferences khóa `alarm-v1`. Lưu lỗi thì giữ cài đặt cũ và báo `settingsSaveFailed`.

Dẫn chứng: [monitoring_control.h:13-16](../web/firmware/monitoring_control.h#L13-L16), [monitoring_control.h:81-86](../web/firmware/monitoring_control.h#L81-L86), [tilt_tray.cpp:284-302](../web/firmware/tilt_tray.cpp#L284-L302)

### 3.3. Còi phát âm thế nào? Sao không dùng delay()?

Còi thụ động điều khiển bằng PWM (LEDC). Chu kỳ 400 ms: 1200 Hz 150 ms, 1800 Hz 150 ms, im 100 ms. Lỗi cảm biến thì bíp 2000 Hz 170 ms mỗi giây. Lớp `BuzzerAlert` chỉ trả về tần số theo `millis()`, không chờ, nên vòng lặp đọc cảm biến không bị chặn. Phép trừ số không dấu xử lý được cả khi `millis()` tràn sau khoảng 49 ngày.

Dẫn chứng: [buzzer_alert.h:5-50](../web/firmware/buzzer_alert.h#L5-L50), [tilt_tray.cpp:173-195](../web/firmware/tilt_tray.cpp#L173-L195)

### 3.4. LED D26 báo gì?

LED xanh sáng khi đang giám sát, tắt khi tạm dừng. Đây là OUTPUT được điều khiển từ web. Firmware đọc lại chân GPIO sau khi ghi và gửi `modeLedOn` trong telemetry làm xác nhận.

Dẫn chứng: [tilt_tray.cpp:325-326](../web/firmware/tilt_tray.cpp#L325-L326)

### 3.5. Chế độ "Chỉ gửi góc" khác gì?

`alertsEnabled = 0`: vẫn đo và gửi góc nhưng không bật cảnh báo và còi im. Dùng khi chỉ muốn theo dõi.

Dẫn chứng: [tilt_tray.cpp:168-171](../web/firmware/tilt_tray.cpp#L168-L171), [monitoring_control.h:20](../web/firmware/monitoring_control.h#L20)

---

## 4. Firmware ESP32

### 4.1. Mất Wi-Fi hoặc mất broker thì còi còn kêu không?

Còn. Wi-Fi và MQTT chạy trong một task FreeRTOS riêng trên core 0. `loop()` đọc cảm biến và điều khiển còi chạy độc lập. Hai bên trao đổi qua queue độ dài 1 dùng `xQueueOverwrite`, nên mạng chậm không chặn đo và khi kết nối lại chỉ gửi mẫu mới nhất, không gửi dồn.

Dẫn chứng:
- Tạo task: [tilt_tray.cpp:627-633](../web/firmware/tilt_tray.cpp#L627-L633)
- Ghi đè queue: [tilt_tray.cpp:272-282](../web/firmware/tilt_tray.cpp#L272-L282)
- Chỉ gửi mẫu mới dưới 1 giây: [tilt_tray.cpp:462-470](../web/firmware/tilt_tray.cpp#L462-L470)

### 4.2. Lệnh MQTT đến từ task mạng, sao không bật LED luôn ở đó?

GPIO, trạng thái cảm biến và cảnh báo chỉ thuộc `loop()`. Callback MQTT chỉ kiểm tra cú pháp rồi đưa lệnh vào `commandQueue`. `loop()` lấy lệnh ra và áp dụng, tránh hai task cùng sửa một biến.

Dẫn chứng: [tilt_tray.cpp:355-368](../web/firmware/tilt_tray.cpp#L355-L368), [tilt_tray.cpp:304-353](../web/firmware/tilt_tray.cpp#L304-L353)

### 4.3. Khi cảm biến lỗi thì firmware làm gì?

Một lần đọc I²C thất bại hoặc độ lớn vector không hợp lệ: `sensorOk = false`, tắt cảnh báo, còi chuyển sang bíp lỗi. Mỗi chu kỳ sau firmware khởi tạo lại MPU6050 và đọc lại. I²C chạy 100 kHz, timeout 50 ms.

Dẫn chứng: [tilt_tray.cpp:201-208](../web/firmware/tilt_tray.cpp#L201-L208), [tilt_tray.cpp:660-663](../web/firmware/tilt_tray.cpp#L660-L663), [tilt_tray.cpp:593-595](../web/firmware/tilt_tray.cpp#L593-L595)

Thực tế tối 13/12: lúc 19:59:55 và 20:00:44 có lỗi đọc thoáng qua, khoảng 0,5 giây sau đọc lại bình thường. Lần thứ hai làm cảnh báo đang bật ở 19,9° tắt theo. Em nghĩ do dây dupont bị lay khi nghiêng hộp, chưa kiểm chứng.

### 4.4. bootId là gì?

Số ngẫu nhiên tạo mỗi lần ESP32 khởi động (`esp_random()`). Lệnh phải ghi đúng bootId hiện tại mới được chấp nhận, nên lệnh gửi cho phiên trước khi ESP32 khởi động lại sẽ bị bỏ.

Dẫn chứng: [tilt_tray.cpp:620](../web/firmware/tilt_tray.cpp#L620), [monitoring_control.h:70-75](../web/firmware/monitoring_control.h#L70-L75)

### 4.5. Một file nguồn dùng cho cả Wokwi và mạch thật?

Đúng. Cờ `TILT_WOKWI` chọn cấu hình. Bản Wokwi có thêm lệnh Serial `ACCEL x y z` và `FAULT ON|OFF` để giả lập. Bản thật đọc I²C, Wi-Fi lấy từ `secrets.h` (không đưa lên Git).

Dẫn chứng: [config.h](../web/firmware/config.h), [platformio.ini](../web/platformio.ini), [tilt_tray.cpp:132-145](../web/firmware/tilt_tray.cpp#L132-L145)

---

## 5. MQTT và điều khiển từ web

### 5.1. Vì sao dùng MQTT mà không cho web gọi thẳng ESP32?

MQTT là giao thức publish/subscribe nhẹ, hợp với thiết bị nhúng. ESP32 chỉ cần mở một kết nối ra broker, không phải làm web server, và backend không cần biết IP của ESP32. Topic: `tilt-tray/telemetry` (ESP32 gửi), `tilt-tray/command/<deviceId>` (backend gửi lệnh).

### 5.2. Định dạng lệnh?

`SET_MONITORING <bootId> <requestId> <0|1>` và `SET_ALERT_SETTINGS <bootId> <requestId> <0|1> <on> <off>`. ESP32 kiểm tra độ dài ≤ 80 byte, từng số không tràn uint32, requestId khác 0, bootId đúng.

Dẫn chứng: [monitoring_control.h:33-97](../web/firmware/monitoring_control.h#L33-L97), [control.mjs:112-113](../web/backend/control.mjs#L112-L113)

### 5.3. Làm sao web biết ESP32 đã thực hiện lệnh thật?

Không có topic ACK riêng. ESP32 áp dụng lệnh, ghi GPIO xong mới gửi telemetry có `lastCommandId = requestId`, `monitoringEnabled`, `modeLedOn`. Backend giữ lệnh đang chờ, chỉ trả HTTP thành công khi telemetry có đúng requestId và các trường mong muốn khớp. Sau 4 giây không khớp thì trả 504.

Dẫn chứng:
- ESP32 gửi xác nhận sau khi đổi GPIO: [tilt_tray.cpp:349-350](../web/firmware/tilt_tray.cpp#L349-L350)
- Backend đối chiếu: [control.mjs:40-63](../web/backend/control.mjs#L40-L63)
- Timeout 4 giây: [control.mjs:9](../web/backend/control.mjs#L9), [control.mjs:118-121](../web/backend/control.mjs#L118-L121)

### 5.4. Vì sao QoS 0 và không retain?

Retain thì broker lưu lệnh và gửi lại cho ESP32 mỗi lần kết nối, có thể áp dụng lệnh cũ. QoS cao hơn không cần vì đã có xác nhận ở tầng ứng dụng: lệnh mất thì web báo hết thời gian chờ và người dùng thấy trạng thái thật. ESP32 dùng clean session nên không nhận lệnh dồn khi offline.

Dẫn chứng: [control.mjs:124](../web/backend/control.mjs#L124), [tilt_tray.cpp:447-449](../web/firmware/tilt_tray.cpp#L447-L449)

### 5.5. requestId sinh thế nào? Bấm lặp thì sao?

Số ngẫu nhiên 32 bit bằng `crypto.randomInt`, khác `lastCommandId` hiện tại, nên backend khởi động lại cũng không dùng nhầm xác nhận cũ. ESP32 bỏ qua lệnh trùng requestId đã áp dụng.

Dẫn chứng: [control.mjs:105-111](../web/backend/control.mjs#L105-L111), [monitoring_control.h:104-107](../web/firmware/monitoring_control.h#L104-L107)

### 5.6. Hai người bấm cùng lúc thì sao?

Backend chỉ cho một lệnh chờ tại một thời điểm. Lệnh thứ hai nhận HTTP 409 "Đang chờ ESP32 xác nhận lệnh trước". Web cũng khóa nút trong lúc chờ.

Dẫn chứng: [control.mjs:101-104](../web/backend/control.mjs#L101-L104), [main.jsx:184-191](../web/frontend/src/main.jsx#L184-L191)

### 5.7. Gửi lệnh khi ESP32 đang offline thì sao?

Backend từ chối ngay (503) nếu broker mất kết nối hoặc dữ liệu cũ hơn 5 giây. Không gửi lệnh mù.

Dẫn chứng: [control.mjs:85-92](../web/backend/control.mjs#L85-L92)

---

## 6. Backend và web

### 6.1. Backend có database không?

Không. Backend giữ **một bản tin mới nhất trong RAM**. Lịch sử dài hạn nằm trên ThingSpeak. Backend còn giữ 20 sự kiện gần nhất trong RAM để hiện ngay trên web.

Dẫn chứng: [index.mjs:25-30](../web/backend/index.mjs#L25-L30), [events.mjs:41-61](../web/backend/events.mjs#L41-L61)

### 6.2. Dữ liệu cũ xử lý thế nào?

Quá 5 giây không có telemetry hợp lệ thì trạng thái là `stale`, API không trả góc cũ, web hiện "—". Bản tin trùng hoặc cũ hơn (cùng bootId, seq nhỏ hơn) bị bỏ.

Dẫn chứng: [state.mjs:1](../web/backend/state.mjs#L1), [state.mjs:71-86](../web/backend/state.mjs#L71-L86), [index.mjs:125-128](../web/backend/index.mjs#L125-L128), [main.jsx:170-175](../web/frontend/src/main.jsx#L170-L175)

### 6.3. Backend phát hiện sự kiện thế nào?

So sánh từng bản tin với bản tin trước: bật hoặc tắt cảnh báo, lỗi hoặc hết lỗi cảm biến, tạm dừng hoặc bắt đầu, đổi cài đặt, ESP32 khởi động lại. Mỗi giây kiểm tra thêm: quá 30 giây không có dữ liệu thì tạo sự kiện mất thiết bị. Có 10 mã sự kiện.

Dẫn chứng: [events.mjs:4-17](../web/backend/events.mjs#L4-L17), [events.mjs:63-115](../web/backend/events.mjs#L63-L115), [events.mjs:117-126](../web/backend/events.mjs#L117-L126), [index.mjs:83-89](../web/backend/index.mjs#L83-L89)

### 6.4. Lỗi cảm biến khi đang tạm dừng có tính không?

Không. Khi tạm dừng, ESP32 không đọc cảm biến nên `sensorOk` không có ý nghĩa. Lỗi chỉ tính khi đang giám sát.

Dẫn chứng: [events.mjs:24-27](../web/backend/events.mjs#L24-L27)

### 6.5. Web gồm những phần nào?

Sáu khối: Góc nghiêng và nút Bắt đầu, Tạm dừng. Cài đặt cảnh báo. Trạng thái thiết bị. Kết nối. Cloud và thông báo. Lịch sử trên cloud (biểu đồ 1 giờ và bảng sự kiện). Trạng thái cập nhật mỗi 1 giây, lịch sử mỗi 20 giây.

Dẫn chứng: [main.jsx:105-299](../web/frontend/src/main.jsx#L105-L299), [history.jsx:3-5](../web/frontend/src/history.jsx#L3-L5), [history.jsx:158-236](../web/frontend/src/history.jsx#L158-L236)

### 6.6. Biểu đồ không thấy đỉnh 21° lúc nghiêng nhanh?

Mẫu đo lên cloud khoảng 20 giây một lần. Lần nghiêng nhanh nằm giữa hai mẫu nên không có trên đường góc. Nhưng sự kiện cảnh báo được ghi riêng nên vẫn có trong bảng. Biểu đồ ngắt đường khi hai mẫu cách nhau quá 65 giây để không nối qua khoảng mất dữ liệu.

Dẫn chứng: [history.jsx:5](../web/frontend/src/history.jsx#L5), [history.jsx:58-130](../web/frontend/src/history.jsx#L58-L130)

---

## 7. Cloud ThingSpeak

### 7.1. Lưu những gì lên cloud?

Hai channel:
- **Mẫu đo**, khoảng 20 giây một bản ghi: góc, alarmOn, sensorOk, đang giám sát, hai ngưỡng, chế độ cảnh báo (field 1-7).
- **Sự kiện**, mỗi sự kiện một bản ghi: mã sự kiện, góc, mô tả trong trường status.

Dẫn chứng: [thingspeak.mjs:10-42](../web/backend/thingspeak.mjs#L10-L42)

### 7.2. ThingSpeak giới hạn gì và em xử lý ra sao?

Gói miễn phí từ chối các lần ghi gần nhau dưới 15 giây và trả về "0". Lúc thử, hai channel ghi sát nhau bị từ chối, nên em cho hai channel dùng **chung một khe ghi 16 giây**. Sự kiện được ưu tiên ghi trước mẫu đo. Mỗi sự kiện thử lại tối đa 5 lần, hàng đợi tối đa 50. Trường `created_at` giữ đúng thời điểm xảy ra, nên ghi trễ vẫn đúng giờ.

Dẫn chứng: [thingspeak.mjs:4](../web/backend/thingspeak.mjs#L4), [thingspeak.mjs:68](../web/backend/thingspeak.mjs#L68), [thingspeak.mjs:79-84](../web/backend/thingspeak.mjs#L79-L84), [thingspeak.mjs:117-147](../web/backend/thingspeak.mjs#L117-L147)

### 7.3. Vì sao không cho ESP32 gửi thẳng lên ThingSpeak?

Gửi qua backend thì firmware giữ nguyên, ESP32 không phải làm HTTPS và quản lý chứng chỉ. Backend còn gom được sự kiện từ chuỗi telemetry. Đổi lại laptop là điểm trung gian: laptop tắt thì cloud, thông báo và web từ xa dừng, còi tại hộp vẫn chạy.

### 7.4. Người dùng không có tài khoản ThingSpeak thì xem lịch sử ở đâu?

Backend đọc lại từ ThingSpeak bằng Read API Key (giữ ở backend, không lộ ra trình duyệt), lưu đệm 20 giây, web vẽ biểu đồ và bảng sự kiện ngay trong trang.

Dẫn chứng: [history.mjs:39-134](../web/backend/history.mjs#L39-L134), [app.mjs:65-81](../web/backend/app.mjs#L65-L81)

### 7.5. Có sự kiện nào bị thiếu trên cloud không?

Có, em nói thật. Lượt tối 13/12, 13 trên 16 sự kiện lên ThingSpeak. Ba sự kiện bị thiếu đều xảy ra cùng giây với một sự kiện trước đó. Em nghi ThingSpeak không nhận hai bản ghi trùng thời điểm theo giây, nhưng chưa kiểm chứng. Web vẫn hiện đủ vì lấy từ RAM backend.

Dẫn chứng: `backend_run2_events.json` (16 sự kiện), Bảng 20 dòng HW07 trong báo cáo.

---

## 8. Thông báo điện thoại Pushsafer

### 8.1. Khi nào gửi thông báo?

Chỉ ba tình huống khẩn cấp: bật cảnh báo nghiêng, lỗi cảm biến, mất thiết bị quá 30 giây. Các sự kiện khác chỉ lưu cloud.

Dẫn chứng: [pushsafer.mjs:6-11](../web/backend/pushsafer.mjs#L6-L11)

### 8.2. Khay rung quanh ngưỡng thì có bị gửi dồn dập không?

Không. Mỗi loại thông báo cách nhau ít nhất 60 giây. Thời gian chờ tính từ lúc **thử gửi**, nên mạng lỗi cũng không làm tốn lượt liên tục. Pushsafer chỉ có một số lượt miễn phí.

Dẫn chứng: [pushsafer.mjs:33-40](../web/backend/pushsafer.mjs#L33-L40)

### 8.3. Độ trễ thông báo?

Một lần đo tham khảo: sự kiện lúc 20:25:49, điện thoại hiện thông báo lúc 20:25:51, khoảng 2 giây. Chỉ là một mốc, chưa đo lặp nhiều lần.

Dẫn chứng: `thong_bao_dien_thoai.jpg`

---

## 9. Truy cập qua Internet và bảo mật

### 9.1. Web có deploy lên server không?

Không thuê server. Laptop là **gateway**: chạy Mosquitto nhận dữ liệu ESP32 và chạy web server. Cloudflare Tunnel cho laptop mở một kết nối **ra ngoài** tới Cloudflare, Cloudflare cấp địa chỉ HTTPS công khai và chuyển yêu cầu về laptop. Không cần mở cổng modem, người xem dùng 4G hay Wi-Fi nào cũng được. Lệnh: `cloudflared tunnel --url http://127.0.0.1:3000`.

### 9.2. Máy khác cùng Wi-Fi có mở `http://<IP laptop>:3000` được không?

Không. Backend chỉ nghe trên `127.0.0.1`, nên chỉ chính laptop và tunnel truy cập được. Máy khác, kể cả cùng Wi-Fi, phải dùng link tunnel có mật khẩu. Cách này tránh lộ nút điều khiển ra mạng LAN mà không qua đăng nhập.

Dẫn chứng: [index.mjs:141](../web/backend/index.mjs#L141)

### 9.3. Link công khai thì ai cũng điều khiển được sao?

Không. Khi đặt `WEB_PASSWORD`, toàn bộ trang và API yêu cầu HTTP Basic Auth, đi trong HTTPS của tunnel. Thử không mật khẩu qua link công khai nhận HTTP 401. So sánh mật khẩu bằng `timingSafeEqual` trên băm SHA-256 để thời gian so sánh không phụ thuộc nội dung. Toán tử `&` (không phải `&&`) để luôn kiểm tra cả tên lẫn mật khẩu.

Dẫn chứng: [app.mjs:6-33](../web/backend/app.mjs#L6-L33)

### 9.4. Key và mật khẩu Wi-Fi để ở đâu?

`web/firmware/secrets.h` và `web/backend/.env`, cả hai nằm trong `.gitignore`. Repo chỉ có file mẫu `secrets.example.h` và `.env.example`.

Dẫn chứng: [.gitignore](../.gitignore), [.env.example](../web/backend/.env.example)

### 9.5. Broker Mosquitto có bảo mật không?

Chưa. `mosquitto-lan.conf` cho kết nối ẩn danh trong mạng LAN để ESP32 dễ kết nối. Người trong cùng mạng có thể nghe telemetry và gửi lệnh nếu biết bootId. Chỉ dùng trong mạng tin cậy. Hướng cải thiện: user/password hoặc TLS cho MQTT.

Dẫn chứng: [mosquitto-lan.conf](../web/mosquitto-lan.conf)

### 9.6. Link trycloudflare có cố định không?

Không. Quick Tunnel đổi link mỗi lần chạy lại, dùng cho demo. Muốn cố định thì dùng Named Tunnel với tên miền riêng.

---

## 10. Phần cứng

### 10.1. Đấu nối thế nào?

| Linh kiện | Nối |
| --- | --- |
| MPU6050 (GY-521) | VCC 3V3, GND, SDA D21, SCL D22, AD0 GND (địa chỉ 0x68) |
| Còi thụ động 3 chân, kích mức thấp | I/O D25 |
| LED xanh | D26 → điện trở 330 Ω → anode, cathode GND |
| ESP32 DevKit (CP2102) | Nguồn USB 5 V từ laptop |

Dẫn chứng: [tilt_tray.cpp:20-29](../web/firmware/tilt_tray.cpp#L20-L29), Bảng 19 trong báo cáo.

### 10.2. Dòng qua LED bao nhiêu?

I = (3,3 − V_F) / 330. Giả sử LED xanh có V_F khoảng 2,2 V thì I ≈ 3,3 mA, dưới giới hạn khuyến nghị của chân GPIO ESP32 (vài chục mA). V_F thực tế tùy loại LED, em chưa đo.

### 10.3. Sao MPU6050 lúc đầu báo lỗi liên tục?

Header chỉ cắm, chưa hàn, tiếp xúc kém nên I²C đọc lỗi. Sau khi hàn header thì đọc ổn định.

### 10.4. Hạn chế của mạch còi?

Ở chế độ còi thụ động, khi im lặng chân D25 giữ mức thấp. Module kích mức thấp nên vẫn có dòng một chiều nhỏ qua buzzer dù không phát âm. Cần sửa ở firmware (giữ mức cao khi im) hoặc mạch điều khiển.

### 10.5. Thiết kế 3D?

Hộp ABS và gá thiết kế trên Fusion, xuất STL (`24_24127030.stl`). Ảnh nhiều góc trong chương 8 báo cáo. Hiện mạch đặt trên breadboard trong hộp nhựa, chưa gá cố định lên khay.

---

## 11. Kiểm thử và kết quả

### 11.1. Em kiểm thử những gì?

| Loại | Nội dung | Chạy |
| --- | --- | --- |
| Test C++ | Góc XYZ, hysteresis, còi Dual-Tone, phân tích lệnh | [web/tests/](../web/tests/) |
| Test Node (38 ca) | Validator, trạng thái, xác nhận lệnh, sự kiện, ThingSpeak, Pushsafer, lịch sử, đăng nhập | `npm.cmd --prefix backend test` |
| Integration | Mosquitto thật, API thật, **peer ESP32 giả lập bằng Node** | [check-control.mjs](../web/backend/check-control.mjs) |
| Wokwi | Mô phỏng ESP32 + MPU6050, lệnh `ACCEL`, `FAULT` | Ngày 12/11/2026 |
| Phần cứng thật | ESP32, MPU6050, còi, LED, cloud, thông báo, tunnel | Ngày 13/12/2026 |

### 11.2. Kết quả trên mạch thật?

- Cảnh báo bật ở 15,06°, góc lớn nhất 21,42°. Vẫn cảnh báo ở 13,28° và 14,45°.
- Tạm dừng từ web: `CONTROL monitoring=paused led=0`, còi im. Tối: tạm dừng và bắt đầu 2 lần, LED tắt rồi sáng lại.
- Rút USB hơn 30 giây: sự kiện mất thiết bị.
- Thông báo vượt ngưỡng đến điện thoại sau khoảng 2 giây.
- Điện thoại dùng mạng di động và một máy ở nơi khác mở được web qua link tunnel. Không mật khẩu bị chặn.

Dẫn chứng: Bảng 20 trong báo cáo, `serial_esp32.log`, `backend_run2_events.json`.

### 11.3. Sai số góc là bao nhiêu?

**Chưa đo.** Em nghiêng bằng tay, chưa có thước đo góc tham chiếu. Khi đặt nằm ngang, góc đọc 0,5-0,9°. Đây là việc cần làm tiếp: đặt khay ở các góc chuẩn và so sánh.

### 11.4. Độ trễ từ lúc nghiêng đến web?

**Chưa đo.** Theo thiết kế, đường đi gồm lọc EMA (τ ≈ 0,35 giây), chu kỳ gửi 500 ms và web poll 1 giây, nên ước lượng dưới 2 giây. Đây là ước lượng từ mã, chưa phải số đo.

---

## 12. Hạn chế và hướng phát triển

### 12.1. Hạn chế chính?

1. Chỉ đo nghiêng tĩnh, xe chuyển động làm sai góc.
2. Laptop là điểm trung gian: tắt laptop thì mất web từ xa, cloud, thông báo. Còi tại hộp vẫn chạy.
3. Broker MQTT chưa có xác thực.
4. Một lần đọc I²C lỗi đã tắt cảnh báo ngay. Có thể đợi vài lần lỗi liên tiếp mới báo lỗi.
5. Có sự kiện cùng giây bị thiếu trên ThingSpeak.
6. Link Quick Tunnel đổi mỗi lần chạy.
7. Chưa đo sai số góc và độ trễ.

### 12.2. Hướng phát triển?

- Thêm gyro và bộ lọc bù hoặc Kalman để đo khi xe chạy.
- Đưa backend lên VPS và dùng broker MQTT trên cloud có TLS, hoặc Named Tunnel có tên miền cố định.
- Mạch in, pin, gá cố định lên khay.
- Mục tiêu dài hạn: khay tự cân bằng bằng motor (chưa làm, không có trong firmware). Chi tiết: mục 7 [web/README.md](../web/README.md).

### 12.3. Nếu thầy yêu cầu sửa nhanh một chỗ, em sửa gì?

Ví dụ hạ ngưỡng xuống 10°/8°: không cần sửa mã, chỉnh trên web, ESP32 lưu vào flash. Nếu cần đổi mặc định trong mã thì sửa [monitoring_control.h:9-10](../web/firmware/monitoring_control.h#L9-L10) rồi nạp lại bằng `pio run -e hardware -t upload`.

---

## 13. Bảng số cần nhớ

| Thông số | Giá trị | Ở đâu |
| --- | --- | --- |
| Địa chỉ I²C MPU6050 | 0x68 | [tilt_tray.cpp:20](../web/firmware/tilt_tray.cpp#L20) |
| Thang đo, độ phân giải | ±2 g, 16384 LSB/g | [tilt_tray.cpp:116](../web/firmware/tilt_tray.cpp#L116) |
| Chu kỳ đọc cảm biến | 100 ms | [tilt_tray.cpp:31](../web/firmware/tilt_tray.cpp#L31) |
| Chu kỳ gửi telemetry | 500 ms | [tilt_tray.cpp:32](../web/firmware/tilt_tray.cpp#L32) |
| Hệ số EMA | 0,25 (τ ≈ 0,35 s) | [tilt_tray.cpp:219](../web/firmware/tilt_tray.cpp#L219) |
| Vector hợp lệ | 0,65 đến 1,35 g | [static_tilt.h:20](../web/firmware/static_tilt.h#L20) |
| Ngưỡng mặc định | Bật 15°, tắt 12° | [monitoring_control.h:9-10](../web/firmware/monitoring_control.h#L9-L10) |
| Còi | 1200 Hz 150 ms, 1800 Hz 150 ms, im 100 ms | [buzzer_alert.h:35-47](../web/firmware/buzzer_alert.h#L35-L47) |
| Bíp lỗi | 2000 Hz, 170 ms mỗi giây | [buzzer_alert.h:15](../web/firmware/buzzer_alert.h#L15) |
| CAL | 30 mẫu, cần ≥ 25 hợp lệ | [tilt_tray.cpp:239-248](../web/firmware/tilt_tray.cpp#L239-L248) |
| Thử lại Wi-Fi, MQTT | 5 giây | [tilt_tray.cpp:33](../web/firmware/tilt_tray.cpp#L33) |
| Dữ liệu cũ | 5 giây | [state.mjs:1](../web/backend/state.mjs#L1) |
| Chờ xác nhận lệnh | 4 giây | [control.mjs:9](../web/backend/control.mjs#L9) |
| Mất thiết bị | 30 giây | [events.mjs:17](../web/backend/events.mjs#L17) |
| Khe ghi ThingSpeak | 16 giây chung 2 channel | [thingspeak.mjs:50](../web/backend/thingspeak.mjs#L50) |
| Mẫu đo lên cloud | khoảng 20 giây | [thingspeak.mjs:49](../web/backend/thingspeak.mjs#L49) |
| Chờ giữa 2 thông báo cùng loại | 60 giây | [pushsafer.mjs:19](../web/backend/pushsafer.mjs#L19) |
| Đệm lịch sử cloud | 20 giây | [history.mjs:46](../web/backend/history.mjs#L46) |
| Web poll trạng thái | 1 giây | [main.jsx:162](../web/frontend/src/main.jsx#L162) |
