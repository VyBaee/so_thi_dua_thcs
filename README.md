# Sổ thi đua THCS

Ứng dụng web để giáo viên chấm điểm thi đua hằng ngày cho học sinh theo 4 tổ.
Có hai màn hình cho giáo viên (Sổ chấm thi đua, Danh sách tổ) và một màn hình xem kết quả cho học sinh.
Bộ đề mục chấm điểm lưu trong database nên mọi máy dùng chung; nút **Xuất Excel** tạo file `.xlsx` đã kẻ bảng và tô màu sẵn.

## Công nghệ

Node.js 22+, Express 5, EJS, Supabase (Postgres + Auth). Giao diện dùng Tailwind (CDN) và SortableJS.

## Cài đặt

1. Cài Node.js 22 trở lên, rồi chạy `npm install`.
2. Sao chép `.env.example` thành `.env` và điền 3 khóa Supabase (Project Settings > API).
3. Tạo database: trong Supabase mở **SQL Editor**, chạy lần lượt `supabase/schema.sql` rồi
   `supabase/03_save_roster_function.sql`.
4. Tạo tài khoản đầu tiên:
   - Supabase > Authentication > Users > **Add user** (nhập email và mật khẩu).
   - Chạy trong SQL Editor, thay bằng email và tên thật:
     ```sql
     insert into public.profiles (id, email, full_name, role)
     select id, email, 'Tên giáo viên', 'admin' from auth.users where email = 'email@vidu.com';
     ```
     Vai trò: `admin`, `teacher` (chấm điểm), `student` (chỉ xem; gắn thêm `student_id`).
5. Chạy `npm run dev` (hoặc `npm start`) rồi mở http://localhost:3000.

## Lệnh

| Lệnh | Tác dụng |
| --- | --- |
| `npm start` | Chạy server |
| `npm run dev` | Chạy server, tự khởi động lại khi sửa code |
| `npm run build:css` | Build lại file CSS Tailwind (chạy sau khi thêm/đổi class) |
| `npm run watch:css` | Tự build lại CSS khi sửa code giao diện |

## Cấu trúc thư mục

- `server.js`: khởi động server, các màn hình
- `routes/`: API chấm điểm (`evaluationRoutes`), danh sách tổ (`rosterRoutes`), bộ đề mục (`criteriaRoutes`), lịch năm học (`calendarRoutes`), tổng kết tuần và kỳ (`summaryRoutes`), hạnh kiểm đã chốt (`conductRoutes`), tài khoản học sinh (`accountRoutes`), đăng nhập (`authRoutes`)
- `services/`: nghiệp vụ tách khỏi route (bộ đề mục, lịch năm học, dữ liệu tổng kết tuần)
- `middleware/`, `config/`, `validation/`: xác thực, cấu hình, kiểm tra dữ liệu vào
- `views/`: giao diện EJS. `public/js/`: mã chạy trên trình duyệt
- `supabase/`: file SQL (xem bên dưới)

## Lịch năm học và lọc theo tuần

- Trang `/calendar` (chỉ admin): nhập ngày bắt đầu học kỳ I và II. Mỗi học kỳ tự chia thành tuần T2–CN: học kỳ I 18 tuần, học kỳ II 17 tuần.
- Bấm vào từng ngày để đánh dấu **Nghỉ** (T2–T6) hoặc **Học bù** (T7, CN); nút "Nghỉ cả tuần" bỏ cả tuần. Tuần không còn ngày học thì không được đánh số.
- Màn hình chấm lọc theo tuần rồi chọn ngày (T2–CN). Chưa có lịch thì tự dùng lại ô chọn ngày cũ.
- API: `GET /api/calendar`, `PUT /api/calendar/year`, `DELETE /api/calendar/year/:id`, `PUT /api/calendar/days`.

## Tổng kết tuần

- Trang `/summary` (admin và giáo viên): chọn tuần trong lịch năm học, xem xếp hạng 4 tổ và từng học sinh theo ngày T2–CN.
- Điểm trừ tuần của học sinh = cộng điểm trừ các ngày đã chấm trong tuần, xếp loại theo thang của ngày (Tốt, Khá, Trung bình...). Ô trống là ngày chưa chấm; ngày nghỉ được tô xám.
- Xếp hạng tổ theo điểm trừ trung bình trên mỗi lượt chấm (học sinh × ngày), thấp hơn là tốt hơn, tính theo tổ lúc chấm. So với tuần trước cũng theo trung bình này.
- Nút "Xuất Excel" tạo file `.xlsx` đã định dạng. API: `GET /api/summary/week?from=YYYY-MM-DD&to=YYYY-MM-DD` (tối đa 7 ngày).

## Hạnh kiểm học kỳ và cả năm

- Trang `/conduct` (admin và giáo viên): chọn năm học và kỳ (Học kỳ I, Học kỳ II, Cả năm). Học kỳ hiện từng tuần, cả năm hiện hai học kỳ.
- Gợi ý hạnh kiểm = cộng điểm trừ mọi ngày đã chấm trong kỳ (cả năm = hai học kỳ) rồi áp thang xếp loại 7 bậc. Quy tắc nằm trong một hàm duy nhất `suggestConduct` (`public/js/periodSummary.js`) để dễ đổi.
- Cột "Hạnh kiểm chốt": giáo viên chọn hạnh kiểm và ghi chú rồi bấm "Lưu hạnh kiểm" (lưu ở bảng `conduct_results`). Nút "Điền theo gợi ý" chỉ điền ô còn trống. Gợi ý luôn tính lại từ bản chấm; ô đã chốt khác gợi ý được đánh dấu "khác gợi ý".
- API: `GET /api/summary/period?from&to` (tối đa 400 ngày), `GET` và `PUT /api/conduct`.

## Tài khoản học sinh

- Trang `/accounts` (chỉ admin): tạo tài khoản đăng nhập cho học sinh (từng em hoặc hàng loạt), đặt lại mật khẩu, khóa và mở khóa.
- Email nội bộ dạng `hs001@lop.local`, số thứ tự tự tăng. Đổi tên miền bằng biến `STUDENT_EMAIL_DOMAIN` trong `.env` nếu Supabase Auth không nhận `lop.local`.
- Mật khẩu tạm (10 ký tự, bỏ ký tự dễ nhầm) chỉ hiện một lần sau khi tạo hoặc đặt lại; máy chủ không lưu. Trang có nút tải Excel danh sách vừa cấp để in và phát.
- Khóa tài khoản: không đăng nhập được và phiên đang mở bị ngắt ở lần tải trang kế tiếp. Chỉ thao tác trên hồ sơ vai trò `student`, không đụng tới admin hay giáo viên.
- API (đều chỉ admin): `GET /api/accounts`, `POST /api/accounts`, `POST /api/accounts/:studentId/reset`, `POST /api/accounts/:studentId/lock`. Không cần file SQL mới.

## File SQL

| File | Dùng khi |
| --- | --- |
| `schema.sql` | Dựng database mới |
| `03_save_roster_function.sql` | Dựng database mới (hàm lưu danh sách tổ trong một giao dịch) |
| `04_tieu_chi.sql` | Chỉ cần với database cũ tạo trước khi có bảng `criteria` (bộ đề mục dùng chung) |
| `05_lich_nam_hoc.sql` | Chỉ cần với database cũ tạo trước khi có lịch năm học (bảng `school_years`, `calendar_days`, hàm `graded_dates`) |
| `06_hanh_kiem.sql` | Chỉ cần với database cũ tạo trước khi có hạnh kiểm đã chốt (bảng `conduct_results`) |
| `00_kiem_tra.sql` | Chỉ đọc: kiểm tra cấu trúc database đang chạy |
| `01_unique_eval_per_day.sql`, `02_bat_rls.sql` | Chỉ cần với database cũ tạo trước khi có `schema.sql` |

## Lưu ý bảo mật

- Không đưa `.env` lên git (đã nằm trong `.gitignore`). `SUPABASE_SERVICE_ROLE_KEY` chỉ để trên server.
- Khi triển khai thật đặt `NODE_ENV=production` và chạy qua HTTPS.