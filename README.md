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

## Vai trò và quyền

| Vai trò | Được làm |
| --- | --- |
| Admin | Mọi việc của giáo viên, thêm tạo và khóa tài khoản giáo viên |
| Giáo viên | Điều hành lớp: chấm điểm, quản lý học sinh, lịch năm học (ngày đầu học kỳ, nghỉ, học bù), tổng kết, hạnh kiểm, tài khoản học sinh, chọn tổ trưởng |
| Tổ trưởng | Như học sinh, và nhập điểm cho tổ mình: các ngày học trong tuần hiện tại, từ đầu tuần đến hết hôm nay |
| Học sinh | Chỉ xem sổ chấm từng ngày của cả lớp và tổng kết tuần. Không sửa được gì |
| Phụ huynh | Chưa có (đợt sau): xem điểm của con, nhận xét của giáo viên |

- Tổ trưởng là học sinh được chọn trong trang Tài khoản, mỗi tổ một người. Khi mở sổ, tổ trưởng thấy ngay tổ mình. Bảng nào ngoài quyền (tổ khác, tuần khác, ngày chưa tới, ngày nghỉ) thì hiện nhãn "Chỉ xem". Quyền do máy chủ kiểm tra khi lưu (`services/leaderService.js`), không chỉ khóa ở giao diện; học sinh chuyển tổ hoặc nghỉ học thì hết là tổ trưởng.
- Tổ trưởng không sửa được bộ đề mục (thêm, đổi tên, ẩn đề mục), việc đó của giáo viên.
- Học sinh vào cùng màn hình Sổ chấm nhưng ở chế độ "Chỉ xem"; máy chủ chặn mọi thao tác ghi của học sinh (có test kiểm tra tĩnh trong `test/roles.test.js`).

## Tài khoản

- Trang `/accounts` (admin và giáo viên): một bảng chung cho mọi tài khoản, có bộ lọc theo tên/email, vai trò, tổ và trạng thái. Mỗi dòng có ô chọn vai trò (Học sinh ⇄ Tổ trưởng), nút tạo tài khoản, đặt lại mật khẩu, khóa và mở khóa. Admin thấy thêm các dòng giáo viên và nút "Thêm giáo viên". Tạo hàng loạt cho học sinh chưa có tài khoản.
- Bảng chấm: mỗi ô đề mục là bộ đếm số lần **[−] n [+]** (tối đa 9 lần mỗi ô, mỗi lần tính 1 điểm trừ hoặc 1 điểm cộng). Riêng đề mục cộng **Giúp đỡ bạn tiến bộ** luôn là ô tích (chỉ 1 lần). Lưu trong database bằng cách lặp tên đề mục n lần nên không cần đổi bảng; bản chấm cũ mỗi ô tích được hiểu là 1 lần. Excel ghi số lần ở ô đếm và `X` ở ô tích.
- Nút **Thêm học sinh + tài khoản** (trang Tài khoản): nhập họ tên và chọn tổ, hệ thống thêm học sinh vào cuối tổ rồi tự tạo email và mật khẩu tạm (hiện một lần ở khung phía trên). Danh sách học sinh luôn xếp theo tổ, bắt đầu từ tổ 1.
- Email tạo tự động từ họ tên, cho mọi vai trò: chữ cái đầu của họ và tên đệm cộng với tên, không dấu, viết thường. Ví dụ `Nguyễn Minh Anh` thành `nmanh@thcs.edu.vn`, `Đặng Quốc Đạt` thành `dqdat@thcs.edu.vn`. Trùng thì người tạo sau thêm số đếm từ 1: `nmanh@…`, `nmanh1@…`, `nmanh2@…`, … `nmanh10@…`, `nmanh11@…`. Tài khoản đã tạo trước đây (vd `hs001@…`) giữ nguyên email và vẫn đăng nhập bình thường. Đổi tên miền bằng biến `STUDENT_EMAIL_DOMAIN` trong `.env` nếu Supabase Auth không nhận `thcs.edu.vn`.
- Mật khẩu tạm (10 ký tự, bỏ ký tự dễ nhầm) chỉ hiện một lần sau khi tạo hoặc đặt lại; máy chủ không lưu. Trang có nút tải Excel danh sách vừa cấp để in và phát.
- Đổi mật khẩu lần đầu: tài khoản mới tạo hoặc vừa được đặt lại mật khẩu sẽ hiện hộp thoại bắt buộc đổi mật khẩu ngay khi đăng nhập (không đóng được, chỉ đổi hoặc đăng xuất). Mật khẩu mới tối thiểu 8 ký tự và phải khác mật khẩu tạm; máy chủ chặn mọi API khác cho tới khi đổi xong (`middleware/passwordGate.js`). Sau đó người dùng dùng mật khẩu tự đặt; quên thì admin hoặc giáo viên bấm "Đặt lại mật khẩu" để lặp lại. Cần `supabase/08_doi_mat_khau.sql` (cột `profiles.must_change_password`).
- Khóa tài khoản: không đăng nhập được và phiên đang mở bị ngắt ở lần tải trang kế tiếp. Chỉ thao tác trên đúng vai trò của mục đó (học sinh hoặc giáo viên), không đụng tới admin.
- API: `GET /api/evaluations/permissions` (quyền sửa của người đang đăng nhập), `GET/POST /api/accounts`, `POST /api/accounts/:studentId/reset|lock`, `POST /api/auth/change-password` (đổi mật khẩu bắt buộc), `PUT /api/accounts/leader` (admin và giáo viên); `GET/POST /api/accounts/teachers`, `POST /api/accounts/teachers/:id/reset|lock` (chỉ admin).

## File SQL

| File | Dùng khi |
| --- | --- |
| `schema.sql` | Dựng database mới |
| `03_save_roster_function.sql` | Dựng database mới (hàm lưu danh sách tổ trong một giao dịch) |
| `04_tieu_chi.sql` | Chỉ cần với database cũ tạo trước khi có bảng `criteria` (bộ đề mục dùng chung) |
| `05_lich_nam_hoc.sql` | Chỉ cần với database cũ tạo trước khi có lịch năm học (bảng `school_years`, `calendar_days`, hàm `graded_dates`) |
| `08_doi_mat_khau.sql` | Chỉ cần với database cũ: thêm cột `profiles.must_change_password` để bắt đổi mật khẩu lần đầu |
| `07_phan_quyen.sql` | Chỉ cần với database cũ: thêm vai trò phụ huynh và cột tổ trưởng của bảng `groups` |
| `06_hanh_kiem.sql` | Chỉ cần với database cũ tạo trước khi có hạnh kiểm đã chốt (bảng `conduct_results`) |
| `00_kiem_tra.sql` | Chỉ đọc: kiểm tra cấu trúc database đang chạy |
| `01_unique_eval_per_day.sql`, `02_bat_rls.sql` | Chỉ cần với database cũ tạo trước khi có `schema.sql` |

## Lưu ý bảo mật

- Không đưa `.env` lên git (đã nằm trong `.gitignore`). `SUPABASE_SERVICE_ROLE_KEY` chỉ để trên server.
- Khi triển khai thật đặt `NODE_ENV=production` và chạy qua HTTPS.