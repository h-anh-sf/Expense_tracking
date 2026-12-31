# Hướng dẫn thiết lập Google Sheets Backend cho **Expense tracking**

> Toàn bộ bước này làm trực tiếp trên trình duyệt — **không cần cài đặt gì trên máy Windows**.

## Bước 1: Tạo file Google Sheets cá nhân
1. Truy cập [sheets.google.com](https://sheets.google.com) bằng **tài khoản Google của bạn**.
2. Tạo bảng tính mới, đặt tên: `Expense tracking DB` *(hoặc tên bạn thích)*.
3. Giữ nguyên quyền chia sẻ là **Chỉ mình tôi (Restricted)**. Không share public file này.

## Bước 2: Dán mã `Code.gs`
1. Trên menu Google Sheets, chọn **Tiện ích mở rộng (Extensions) → Apps Script**.
2. Xóa đoạn code mẫu `myFunction()` trong file `Code.gs`.
3. Copy toàn bộ nội dung file [Code.gs](./Code.gs) dán vào, rồi bấm **Lưu (Ctrl + S)**.

## Bước 3: Khởi tạo 6 tab dữ liệu
1. Ở thanh công cụ phía trên trình soạn thảo Apps Script, chọn hàm **`initSheets`**.
2. Bấm **Chạy (Run)**.
3. Lần đầu chạy, Google sẽ hỏi cấp quyền:
   - Bấm **Review permissions** → chọn tài khoản Google của bạn.
   - Nếu hiện cảnh báo *"Google hasn't verified this app"*, bấm **Advanced** → **Go to Untitled project (unsafe)** → **Allow** *(đây là script do chính bạn tạo trong tài khoản của bạn)*.
4. Quay lại file Google Sheets kiểm tra: bạn sẽ thấy 6 tab:
   `Wallets`, `Categories`, `Debts`, `Transactions`, `Budgets`, `Meta`.

## Bước 4: Tạo mã bí mật `SYNC_TOKEN`
1. Ở trình soạn thảo Apps Script, chọn hàm **`setupSyncToken`** → bấm **Chạy (Run)**.
2. Mở mục **Cài đặt dự án (biểu tượng bánh răng bên trái)** → kéo xuống **Thuộc tính tập lệnh (Script Properties)**.
3. Copy giá trị của **`SYNC_TOKEN`** và cất vào nơi an toàn (ví dụ trình quản lý mật khẩu / ghi chú khóa riêng) để lát nữa nhập vào app trên **iPhone 14** và **PC Windows**.

> **Lưu ý bảo mật**: Không bao giờ dán `SYNC_TOKEN` hoặc URL Web App vào mã nguồn, GitHub hay ảnh chụp màn hình.

## Bước 5: Deploy thành Web App
1. Ở góc trên bên phải Apps Script, bấm **Triển khai (Deploy) → Tùy chọn triển khai mới (New deployment)**.
2. Bấm biểu tượng bánh răng cạnh *Select type* → chọn **Ứng dụng web (Web app)**.
3. Cấu hình như sau:
   - **Description**: `Expense tracking v1`
   - **Execute as**: **Me** *(tài khoản Google của bạn)*
   - **Who has access**: **Anyone** *(để iPhone/PC gọi qua HTTPS mà không vướng OAuth; quyền truy cập đã được khóa bằng `SYNC_TOKEN` bí mật)*
4. Bấm **Deploy** → Copy đường dẫn **Web app URL** (dạng `https://script.google.com/macros/s/.../exec`).

## Bước 6: Kiểm tra nhanh kết nối
Mở **Web app URL** vừa copy trên tab trình duyệt mới. Nếu thấy màn hình hiện JSON dạng:

```json
{"ok":true,"service":"expense-tracking","schemaVersion":"1","serverTime":"..."}
```

là backend Google Sheets đã sẵn sàng!

## (Tùy chọn) Cách đổi `SYNC_TOKEN` nếu nghi ngờ bị lộ
1. Vào Apps Script → chạy hàm **`rotateSyncToken`**.
2. Vào **Project Settings → Script Properties** copy token mới.
3. Nhập token mới vào mục **Cài đặt → Đồng bộ** trên iPhone 14 và PC Windows.
