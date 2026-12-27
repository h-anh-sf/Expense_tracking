# Hướng dẫn đưa **Expense tracking** lên GitHub Pages & cài lên iPhone 14 / PC Windows

> Vì quy tắc không tự cài phần mềm lên máy, các thao tác upload / Git bên dưới bạn chủ động thực hiện trên trình duyệt hoặc công cụ sẵn có nhé.

## 1. Đưa mã nguồn lên GitHub Pages (Miễn phí, HTTPS)
1. Đăng nhập [github.com](https://github.com) → tạo repository mới (ví dụ: `expense-tracking`).
   - **GitHub Free**: Repo dùng GitHub Pages cần để **Public** *(nhưng hoàn toàn không có dữ liệu cá nhân, URL Google Sheets, token hay mật khẩu E2EE trong code!)*.
   - **Nếu muốn Repo Private miễn phí**: Dùng **Cloudflare Pages** (kết nối thẳng tới repo GitHub Private của bạn, hoàn toàn miễn phí và có HTTPS tự động).
2. Upload toàn bộ file dự án (trừ thư mục `.agents/` và `google-apps-script/` nếu không muốn public hướng dẫn, dù để cũng không chứa bí mật nào):
   - `index.html`, `manifest.webmanifest`, `sw.js`
   - `assets/`, `css/`, `js/`
3. Vào **Settings → Pages**:
   - **Source**: `Deploy from a branch`
   - **Branch**: `main` / `/ (root)` → bấm **Save**.
4. Chờ ~1 phút, GitHub sẽ cấp link HTTPS dạng:
   `https://<username>.github.io/expense-tracking/`

## 2. Cài lên **iPhone 14** (như app native, chạy offline)
1. Mở link GitHub Pages bằng **Safari** (bắt buộc dùng Safari trên iOS).
2. Bấm nút **Chia sẻ (Share)** ở thanh dưới → chọn **Thêm vào Màn hình chính (Add to Home Screen)**.
3. Bấm **Thêm (Add)** — biểu tượng **Expense tracking** sẽ xuất hiện trên màn hình chính.
4. Mở app → vào **Thêm → Đồng bộ Google Sheets**:
   - Dán **Web App URL** (từ bước deploy `Code.gs`).
   - Dán **SYNC_TOKEN** (từ *Script Properties*).
   - Nhập **Mật khẩu mã hóa E2EE** (mật khẩu riêng tự đặt, **dùng giống hệt trên cả iPhone 14 và PC**).
   - Bấm **Lưu cấu hình** → **Kiểm tra kết nối** → **Đồng bộ ngay**.
5. (Khuyến nghị) Bật **Khóa PIN (4 chữ số)** ở mục **Bảo mật cá nhân trên thiết bị**.

## 3. Cài lên **PC Windows** (Edge / Chrome)
1. Mở cùng link GitHub Pages bằng **Microsoft Edge** hoặc **Google Chrome**.
2. Bấm biểu tượng **Cài đặt ứng dụng (Install app)** ở góc phải thanh địa chỉ.
3. Mở **Expense tracking** → vào **Cài đặt & Sync** → nhập đúng **Web App URL + SYNC_TOKEN + cùng Mật khẩu E2EE** → bấm **Kéo lại toàn bộ**.
4. Từ giờ mọi thay đổi trên **iPhone 14** và **PC Windows** đều tự động đồng bộ qua Google Sheets!

### Phím tắt nhanh trên PC Windows
- `N`: Thêm giao dịch mới
- `S`: Đồng bộ ngay
- `L`: Khóa app ngay (nếu đã bật PIN)

## 4. Lưu ý quan trọng về mật khẩu E2EE
- Hãy lưu **Mật khẩu mã hóa E2EE** ở nơi an toàn (trình quản lý mật khẩu). Nếu quên mật khẩu này, các ghi chú/tên người vay đã mã hóa (`enc:v1:...`) trên Google Sheets sẽ không thể giải mã lại được.
- Nếu cần chạy file kiểm thử `tests/logic-test.html` cục bộ, mở qua server tĩnh (`localhost`) để ES Modules hoạt động đầy đủ. *(Nếu máy chưa có Python/Node/VS Code Live Server, bạn có thể mở trực tiếp trên GitHub Pages tại `.../tests/logic-test.html`!)*
