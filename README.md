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
- `routes/`: API chấm điểm (`evaluationRoutes`), danh sách tổ (`rosterRoutes`), bộ đề mục (`criteriaRoutes`), đăng nhập (`authRoutes`)
- `services/`: nghiệp vụ tách khỏi route (hiện có bộ đề mục)
- `middleware/`, `config/`, `validation/`: xác thực, cấu hình, kiểm tra dữ liệu vào
- `views/`: giao diện EJS. `public/js/`: mã chạy trên trình duyệt
- `supabase/`: file SQL (xem bên dưới)

## File SQL

| File | Dùng khi |
| --- | --- |
| `schema.sql` | Dựng database mới |
| `03_save_roster_function.sql` | Dựng database mới (hàm lưu danh sách tổ trong một giao dịch) |
| `04_tieu_chi.sql` | Chỉ cần với database cũ tạo trước khi có bảng `criteria` (bộ đề mục dùng chung) |
| `00_kiem_tra.sql` | Chỉ đọc: kiểm tra cấu trúc database đang chạy |
| `01_unique_eval_per_day.sql`, `02_bat_rls.sql` | Chỉ cần với database cũ tạo trước khi có `schema.sql` |

## Lưu ý bảo mật

- Không đưa `.env` lên git (đã nằm trong `.gitignore`). `SUPABASE_SERVICE_ROLE_KEY` chỉ để trên server.
- Khi triển khai thật đặt `NODE_ENV=production` và chạy qua HTTPS.