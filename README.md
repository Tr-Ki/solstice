# SOLSTICE

**Bàn làm việc sâu & điều phối năng lượng cá nhân** — chạy hoàn toàn trên trình duyệt, không cần tài khoản, không cần mạng.

SOLSTICE giúp bạn xếp việc quan trọng vào đúng khung giờ đầu óc minh mẫn nhất trong ngày, khóa một mục tiêu duy nhất cho mỗi phiên, và giữ bạn khỏi xao nhãng trong lúc làm. Giao diện lấy cảm hứng từ thiết bị phần cứng (Braun, Teenage Engineering), với núm vặn, màn hình sóng và đèn LED thay cho kiểu web quen thuộc.

![Chế độ Bàn sáng](docs/daylight.png)

![Chế độ Phòng tối, đang khóa một phiên](docs/studio.png)

## Mục lục

- [Tính năng](#tính-năng)
- [Phím tắt](#phím-tắt)
- [Cài đặt và chạy](#cài-đặt-và-chạy)
- [Kiểm thử](#kiểm-thử)
- [Cấu trúc mã nguồn](#cấu-trúc-mã-nguồn)
- [Dữ liệu và quyền riêng tư](#dữ-liệu-và-quyền-riêng-tư)
- [Trợ năng](#trợ-năng)
- [Giới hạn đã biết](#giới-hạn-đã-biết)

## Tính năng

### 1. Vòng cung nhịp sinh học 24 giờ
- Vòng giờ 24h (12:00 ở đỉnh, 00:00 ở đáy). Kéo-thả để dời phiên, kéo núm cuối để đổi độ dài, mỗi nấc 15 phút.
- Mỗi phiên có một mục tiêu duy nhất. Bấm **Khóa mục tiêu & bắt đầu phiên** thì mục tiêu không sửa được nữa và đồng hồ đếm ngược chạy theo giờ thật (vẫn đúng khi tab bị đưa xuống nền).
- Hiển thị độ khớp sinh học của từng khung giờ, tạm dừng, kéo dài hoặc rút ngắn phiên, và đóng dấu khi hoàn thành.
- Dải bầu trời 24h phía trên có mặt trời, mặt trăng và sao chạy theo giờ thật. Kéo ngang để xem ánh sáng và nhịp sinh học ở giờ khác.

### 2. Bàn trộn âm thanh tổng hợp
- Âm thanh được tạo trực tiếp bằng Web Audio API, không dùng file nhạc, không quảng cáo, chạy được khi mất mạng.
- Bốn kênh: **Mưa trên kính**, **Sóng tập trung** (Theta 6 Hz, Alpha 10 Hz, Beta 14 Hz, hai tai), **Quán cà phê**, **Đĩa than**.
- Bốn núm vặn có tiếng tick và quán tính khi kéo. Bàn cảm ứng 2D cho phép chỉnh cả bốn núm cùng lúc bằng một điểm kéo.
- Màn hình sóng có ba chế độ: **Sóng âm**, **Phổ tần**, **Giao thoa XY** (Lissajous). Có sẵn bốn bối cảnh: Mưa đêm, Tập trung sâu, Quán sáng, Phòng thu.

### 3. Hộp bắt ý nghĩ và bảng nháp
- Đang làm mà nảy ra việc khác: bấm `Ctrl+K`, ghi lại, rồi quay về việc chính. Sau đó bạn có thể đưa ý nghĩ ra bảng nháp.
- Bảng nháp có thẻ ghi chú, danh sách bước và nhánh tư duy. Thẻ kéo có quán tính, tự bắt vạch căn hàng. Nối, đổi tên và ngắt dây giữa các thẻ. **Sắp xếp gọn** bố trí lại theo cấu trúc sơ đồ.
- Sao lưu và nạp lại bằng tệp `.json`.

### 4. Bảng lệnh và hướng dẫn
- Bảng lệnh (`/` hoặc `Ctrl+J`) tìm không cần gõ dấu, kèm danh sách phím tắt.
- Hướng dẫn tương tác 4 bước cho lần dùng đầu, mở lại bằng `?`.

### 5. Cửa sổ nổi
Dùng Document Picture-in-Picture để ghim bảng điều khiển nhỏ lên trên mọi ứng dụng khác. Trình duyệt không hỗ trợ thì chuyển sang bảng nổi trong trang.

### 6. Biên lai năng lượng
Cuối ngày, web tạo phiếu tổng kết gồm tổng thời gian sâu, độ khớp sinh học, số ý nghĩ đã chặn, biểu đồ 24h, nhật ký các phiên và ghi chú của bạn. Tải về dạng PNG 1080 px hoặc in ra.

![Biên lai năng lượng](docs/receipt.png)

### 7. Ba chế độ giao diện
**Theo nắng** (tự đổi theo giờ), **Bàn sáng** và **Phòng tối**.

![Bảng lệnh](docs/command-palette.png)

## Phím tắt

| Phím | Tác dụng |
| --- | --- |
| `Ctrl+K` | Mở hộp bắt ý nghĩ |
| `/` hoặc `Ctrl+J` | Mở bảng lệnh |
| `?` | Bật hướng dẫn tương tác |
| `Alt+L` | Khóa hoặc tạm dừng phiên đang chọn |
| `Alt+S` | Bật/tắt âm thanh tổng hợp |
| `Alt+R` | Mở biên lai ngày |
| `Esc` | Đóng hộp thoại đang mở |

## Cài đặt và chạy

Cần Node.js 20 trở lên.

```bash
npm install
npm run dev        # mở http://127.0.0.1:5173
npm run build      # kiểm tra kiểu TypeScript và đóng gói vào dist/
npm run preview    # xem thử bản đã đóng gói
```

## Kiểm thử

```bash
npm run lint       # oxlint
npm test           # Vitest, kiểm thử đơn vị và tích hợp
npm run test:e2e   # Playwright điều khiển Chrome thật
```

Kiểm thử E2E cần Google Chrome đã cài trên máy và server dev đang chạy ở `http://127.0.0.1:5173`. Bộ kiểm thử gồm cả kéo cung giờ, khóa mục tiêu, gõ từng phím trong hộp thoại, Picture-in-Picture thật, xuất PNG, và kiểm tra tràn ngang ở các độ rộng 1440, 1024, 768 và 320 px.

## Cấu trúc mã nguồn

```
src/
  App.tsx                    trạng thái chung, đồng hồ, phím tắt
  components/
    CelestialHero/           dải bầu trời 24h
    CircadianArc/            vòng cung giờ và khóa mục tiêu
    SoundSynth/              núm vặn, màn hình sóng, bàn cảm ứng 2D
    ThoughtCatcher/          hộp bắt ý nghĩ
    SpatialScratchpad/       bảng nháp thẻ và dây nối
    CommandPalette/          bảng lệnh
    GuidedTour/              hướng dẫn lần đầu
    CompletionSeal/          hiệu ứng khi hoàn thành phiên
    FloatingMiniController/  cửa sổ nổi
    EnergyReceipt/           biên lai ngày
    HeaderChassis/           thanh đầu trang
  lib/
    audioEngine.ts           tổng hợp âm thanh Web Audio
    circadian.ts             tính toán cung giờ, độ khớp sinh học
    receiptRenderer.ts       vẽ biên lai lên canvas
    storage.ts               lưu và kiểm tra dữ liệu cục bộ
    haptics.ts               rung phản hồi
  __tests__/                 kiểm thử Vitest
tests/e2e.mjs                kiểm thử Chrome thật
```

Công nghệ: React 19, TypeScript, Vite, Vitest, Playwright và lucide-react.

## Dữ liệu và quyền riêng tư

Mọi dữ liệu nằm trong `localStorage` của trình duyệt. SOLSTICE không gửi gì lên máy chủ và không dùng theo dõi. Xóa dữ liệu trình duyệt thì dữ liệu mất, nên hãy dùng nút **Sao lưu** trong bảng nháp nếu cần giữ lại. Nút **Đặt lại bàn mẫu** hỏi xác nhận hai bước và có **Hoàn tác**.

## Trợ năng

- Dùng được hoàn toàn bằng bàn phím, hộp thoại giữ và trả lại tiêu điểm đúng cách.
- Tôn trọng `prefers-reduced-motion`: tắt hiệu ứng chuyển động và rung phản hồi.
- Kiểm tra tự động bằng axe-core ở cả hai giao diện sáng và tối, không báo vi phạm.
- Chưa thử với trình đọc màn hình thật (NVDA, VoiceOver).

## Giới hạn đã biết

- Document Picture-in-Picture chỉ có trên trình duyệt nền Chromium. Trình duyệt khác dùng bảng nổi trong trang.
- Âm thanh mới được kiểm tra bằng số liệu, chưa nghe thử bằng tai trên loa thật.
- Trên màn hình rất hẹp (320 px), bảng nháp cuộn ngang bên trong khung của nó.
- Lần tải đầu khi không có mạng và chưa có phông trong bộ nhớ đệm sẽ dùng phông hệ thống thay cho IBM Plex.
