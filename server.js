require('dotenv').config();
const express = require('express');
const path = require('path');
const cookieParser = require('cookie-parser');

const { supabaseAdmin } = require('./config/supabase');
const { attachUser, requireAuth, requireRoles } = require('./middleware/authMiddleware');
const authRoutes = require('./routes/authRoutes');
const rosterRoutes = require('./routes/rosterRoutes');
const evaluationRoutes = require('./routes/evaluationRoutes');
const criteriaRoutes = require('./routes/criteriaRoutes');
const calendarRoutes = require('./routes/calendarRoutes');
const summaryRoutes = require('./routes/summaryRoutes');
const conductRoutes = require('./routes/conductRoutes');
const accountRoutes = require('./routes/accountRoutes');

const app = express();
const PORT = process.env.PORT || 3000;

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

app.use(express.json());
app.use(cookieParser());
app.use(express.static(path.join(__dirname, 'public')));
app.use(attachUser);

// Màn hình Đăng nhập
app.get('/login', (req, res) => {
    if (req.user) {
        return res.redirect(req.user.role === 'student' ? '/student' : '/');
    }
    res.render('login');
});

// Màn hình 1: Sổ chấm thi đua (Admin & Teacher)
app.get('/', requireAuth, requireRoles('admin', 'teacher'), (req, res) => {
    res.render('index', { activePage: 'index' });
});

// Màn hình 2: Danh sách 4 tổ & Kéo thả sắp xếp học sinh (Admin & Teacher)
app.get('/roster', requireAuth, requireRoles('admin', 'teacher'), (req, res) => {
    res.render('roster', { activePage: 'roster' });
});

// Màn hình: Lịch năm học (chỉ Admin)
app.get('/summary', requireAuth, requireRoles('admin', 'teacher'), (req, res) => {
    res.render('summary', { activePage: 'summary' });
});

app.get('/conduct', requireAuth, requireRoles('admin', 'teacher'), (req, res) => {
    res.render('conduct', { activePage: 'conduct' });
});

app.get('/accounts', requireAuth, requireRoles('admin'), (req, res) => {
    res.render('accounts', { activePage: 'accounts' });
});

app.get('/calendar', requireAuth, requireRoles('admin'), (req, res) => {
    res.render('calendar', { activePage: 'calendar' });
});

// Màn hình 3: Trang xem thông tin cá nhân dành riêng cho Student (hoặc Admin test POV Student)
app.get('/student', requireAuth, requireRoles('admin', 'student'), async (req, res) => {
    try {
        let studentInfo = null;
        let evalHistory = [];

        if (req.user.studentId) {
            const { data: st } = await supabaseAdmin
                .from('students')
                .select('*, groups(name)')
                .eq('id', req.user.studentId)
                .single();
            studentInfo = st;

            const { data: evals } = await supabaseAdmin
                .from('evaluations')
                .select('*')
                .eq('student_id', req.user.studentId)
                .order('eval_date', { ascending: false })
                .limit(20);
            evalHistory = evals || [];
        }

        // Nếu là Admin đang giả lập POV student, lấy thêm danh sách HS để Admin chọn xem thử từng em
        let allStudentsForAdmin = [];
        if (req.user.realRole === 'admin') {
            const { data: list } = await supabaseAdmin
                .from('students')
                .select('id, full_name, group_id')
                .eq('is_active', true)
                .order('group_id', { ascending: true })
                .order('position', { ascending: true });
            allStudentsForAdmin = list || [];
        }

        res.render('student-dashboard', {
            activePage: 'student',
            studentInfo,
            evalHistory,
            allStudentsForAdmin
        });
    } catch (err) {
        console.error('Lỗi tải trang student:', err);
        res.status(500).send('Lỗi tải dữ liệu học sinh.');
    }
});

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/roster', rosterRoutes);
app.use('/api/evaluations', evaluationRoutes);
app.use('/api/criteria', criteriaRoutes);
app.use('/api/calendar', calendarRoutes);
app.use('/api/summary', summaryRoutes);
app.use('/api/conduct', conductRoutes);
app.use('/api/accounts', accountRoutes);

app.listen(PORT, () => {
    console.log(`Server đang chạy tại: http://localhost:${PORT}`);
});