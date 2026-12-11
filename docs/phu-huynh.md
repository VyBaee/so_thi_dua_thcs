# Đợt phụ huynh (nhánh `phu-huynh`)

Nhánh làm chung, merge vào `main` khi xong từng phần đã thống nhất.

## Đã chốt
- Phụ huynh chỉ xem: điểm từng ngày, tổng kết tuần, hạnh kiểm đã chốt của **con mình**.
- Một phụ huynh gắn nhiều con, có nút chuyển giữa các con.
- Giáo viên viết nhận xét gửi phụ huynh.
- Đổi vai trò hoàn chỉnh (giáo viên / học sinh / tổ trưởng / phụ huynh) làm sau khi có phụ huynh.

## Việc cần làm (đánh dấu khi xong)
- [ ] 1. SQL `09_phu_huynh.sql`: bảng `parent_students` (phụ huynh – học sinh), bảng `parent_notes` (nhận xét)
- [ ] 2. Vai `parent` trong đăng nhập và phân quyền (middleware, roles.test)
- [ ] 3. Tạo tài khoản phụ huynh + gắn con (trang Tài khoản)
- [ ] 4. Trang phụ huynh: điểm các ngày, tổng kết tuần, hạnh kiểm của con; chuyển giữa các con
- [ ] 5. Giáo viên viết nhận xét; phụ huynh đọc
- [ ] 6. Đổi vai trò hoàn chỉnh trong bảng tài khoản
- [ ] 7. README, test, rà soát cuối
