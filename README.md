# SOLSTICE — Bàn Làm Việc Sâu & Điều Phối Năng Lượng Cá Nhân

Ứng dụng bàn làm việc sâu chạy trực tiếp trên trình duyệt, lấy cảm hứng từ ngôn ngữ thiết kế công nghiệp chuẩn mực (Braun / Dieter Rams & Teenage Engineering Field Series). Hoạt động 100% cục bộ (`localStorage`), không cần tài khoản, không phụ thuộc máy chủ đám mây.

## Các Khoang Chức Năng & Tương Tác Cốt Lõi

1. **Vòm Quang Học Nhịp Mặt Trời 24h & Đồng Hồ Heliodon (Khóa Đơn Nhiệm)**
   - Vòm chân trời thiên văn thời gian thực (`CelestialHero`) với thị sai mượt, tia sáng khí quyển, sao đêm, mưa kính/sóng giao thoa phản ứng trực tiếp theo âm thanh và thanh quét 24h.
   - Đồng hồ thiên văn Heliodon 24h (`12:00` chính ngọ ở đỉnh, `00:00` nửa đêm ở đáy, bình minh `06:00` – hoàng hôn `18:00`) cho phép kéo-thả/thay đổi độ dài cung phiên (khấc 15 phút), chấm độ khớp sinh học (`%`), khóa cứng đúng một mục tiêu duy nhất và đóng dấu **Chứng nhận phiên sâu** khi hoàn tất.
2. **Bàn Phối Âm Không Gian 2D XY & Bàn Xoay DSP Thời Gian Thực (Web Audio API)**
   - Tổng hợp âm thanh trực tiếp bằng thuật toán sóng (không lặp tệp MP3, chạy ngoại tuyến): **Mưa trên kính**, **Sóng tập trung hai tai (Theta 6Hz / Alpha 10Hz / Beta 14Hz)**, **Quán cà phê**, **Đĩa than analog**.
   - Bàn cảm ứng từ tính 2 chiều (`AcousticPad`) xoay đồng loạt 4 núm cơ học có tiếng khấc vật lý, đi kèm màn hình OLED 3 chế độ (**Sóng âm**, **Phổ tần**, **Giao thoa XY Lissajous**).
3. **Hộp Bắt Ý Nghĩ (`Ctrl+K`), Bảng Lệnh Nhanh (`/` hoặc `Ctrl+J`) & Bảng Nháp Có Quán Tính**
   - Phím tắt `Ctrl+K` nhốt tức thì mọi ý nghĩ xao nhãng; phím `/` hoặc `Ctrl+J` mở Bảng điều khiển lệnh tìm kiếm tiếng Việt không dấu; phím `?` bật Hướng dẫn tương tác 4 bước.
   - Bảng nháp không gian kéo-thả thẻ với quán tính vật lý, vạch căn hàng từ tính, nối/đổi tên/ngắt dây sơ đồ tư duy trực tiếp và xuất/nạp tệp sao lưu `.json`.
4. **Cửa Sổ Nổi Thu Nhỏ (`Document Picture-in-Picture`) & Biên Lai Năng Lượng**
   - Hỗ trợ `Document Picture-in-Picture API` để ghim bảng điều khiển mini nổi trên mọi ứng dụng khác (tự chuyển sang bảng nổi góc màn hình nếu trình duyệt không hỗ trợ PiP).
   - Kết xuất **Biên Lai Năng Lượng** cuối ngày thành ảnh `.png` sắc nét (1080px) hoặc bản in ấn phẩm (`Ctrl+P`).

## Khởi Chạy & Kiểm Thử

```bash
npm install
npm run dev      # Mở tại http://127.0.0.1:5173
npm test         # Chạy bộ kiểm thử đơn vị & tích hợp (Vitest)
npm run lint     # Kiểm tra mã nguồn (oxlint)
npm run build    # Kiểm tra kiểu TypeScript & đóng gói bản dựng
npm run test:e2e # Kiểm thử trình duyệt Chrome thực tế (Playwright)
```
