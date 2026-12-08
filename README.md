# Sổ Thu Chi

Web app ghi chép thu chi cá nhân, tối ưu cho điện thoại. Có thể "Thêm vào màn hình chính" để dùng như một app.
Dữ liệu lưu trong **Google Sheet của bạn** và được khoá bằng mã PIN. Khi mất mạng vẫn ghi được, có mạng lại thì app tự đồng bộ.

## Tính năng

| Tab | Nội dung |
|---|---|
| **Tổng quan** | Tổng số dư, tài sản ròng, thu/chi tháng này, cảnh báo (vượt hạn mức, hạn trả thẻ, sổ sắp đáo hạn), ghi chép gần đây |
| **＋ Ghi chép** | Chi / Thu / Chuyển khoản / Cho vay / Đi vay / Thu nợ / Trả nợ. Nhập số tiền, ngày giờ, hạng mục (cha/con), tài khoản, ghi chú |
| **Tài khoản** | Tiền mặt, ngân hàng, ví điện tử, thẻ tín dụng (hạn mức, ngày sao kê, hạn thanh toán, số còn phải trả) · Sổ tiết kiệm · Vay nợ theo từng người |
| **Báo cáo** | Chọn kỳ (tháng, quý, năm, 30 ngày, tuỳ chọn), so sánh với kỳ trước, cơ cấu thu/chi theo hạng mục, xu hướng theo ngày/tuần/tháng, tài sản ròng 12 tháng |
| **Báo cáo → Bảng ngân sách tháng** | Theo mẫu Budget Planner: Dòng tiền (số dư đầu tháng, thu nhập, trả nợ, chi cố định, chi linh hoạt, tiết kiệm, đầu tư, còn lại), từng bảng Kế hoạch / Thực tế / Chênh lệch, thu nhập đã đi đâu |
| **Khác** | Hạn mức chi theo hạng mục, giao dịch định kỳ, quản lý hạng mục, kết nối Google Sheets, sao lưu JSON |

### Cách tính lãi tiết kiệm
- Lãi cuối kỳ: `Lãi = Gốc × Lãi suất năm × Số ngày thực gửi / 365`
- Đáo hạn có 3 lựa chọn: không tái tục, tái tục gốc (lãi trả về tài khoản), tái tục cả gốc và lãi
- Rút trước hạn: tính theo lãi suất không kỳ hạn cho số ngày đã gửi

## Cài đặt Google Sheets (làm 1 lần)

1. Tạo một Google Sheet mới, ví dụ đặt tên `So Thu Chi - Data`.
2. Vào **Tiện ích mở rộng → Apps Script**, xoá code mẫu rồi dán toàn bộ nội dung file [`apps-script/Code.gs`](apps-script/Code.gs).
3. Sửa dòng `const PIN = '123456';` thành mã PIN riêng của bạn, rồi bấm 💾 **Lưu**.
4. Bấm **Triển khai → Tùy chọn triển khai mới**. Ở biểu tượng ⚙️ chọn **Ứng dụng web**, sau đó:
   - Thực thi dưới tên: **Tôi**
   - Người có quyền truy cập: **Bất kỳ ai**

   Bấm **Triển khai**, rồi **Cấp quyền truy cập** bằng tài khoản Google của bạn. Nếu gặp màn hình "Google chưa xác minh ứng dụng này", chọn *Nâng cao → Đi tới … (không an toàn)*. Đây là script của chính bạn nên không sao.
5. Copy **URL ứng dụng web** (kết thúc bằng `/exec`).
6. Mở app, vào **Khác → Google Sheets & sao lưu**, dán URL, nhập PIN rồi bấm **Kết nối**.

Muốn dùng trên máy khác thì mở app ở máy đó, nhập cùng URL và PIN là xong.

> Nếu sau này bạn sửa `Code.gs` (ví dụ đổi PIN), vào **Triển khai → Quản lý các bản triển khai → ✏️ → Phiên bản: Mới → Triển khai**. Làm vậy thì URL được giữ nguyên.

## Cài app lên điện thoại
- **iPhone (Safari):** mở link app → nút Chia sẻ → **Thêm vào MH chính**
- **Android (Chrome):** mở link app → menu ⋮ → **Thêm vào màn hình chính** / **Cài đặt ứng dụng**

## Bảo mật
- Code app được để public trên GitHub, nhưng **dữ liệu không nằm trong repo** mà nằm trong Google Sheet của bạn.
- Apps Script chỉ trả dữ liệu khi gửi kèm đúng PIN. Nên đặt PIN đủ dài và đừng chia sẻ URL `/exec` cho người khác.
- PIN được lưu trong trình duyệt trên điện thoại của bạn, nên bạn chỉ phải nhập một lần trên mỗi thiết bị.

## Cấu trúc
```
index.html            giao diện chính
css/app.css           style
js/app.js             router
js/store.js           lưu trữ trên máy + đồng bộ Google Sheets
js/calc.js            tính số dư, tiết kiệm, thẻ tín dụng, vay nợ, báo cáo
js/views/*.js         các màn hình
apps-script/Code.gs   backend dán vào Google Apps Script
sw.js                 cache offline
```
