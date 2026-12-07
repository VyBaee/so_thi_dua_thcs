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
const { passwordGate } = require('./middleware/passwordGate');

const app = express();
const PORT = process.env.PORT || 3000;

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

app.use(express.json());
app.use(cookieParser());
app.use(express.static(path.join(__dirname, 'public')));
app.use(attachUser);
app.use(passwordGate);

// Màn hình Đăng nhập
app.get('/login', (req, res) => {
    if (req.user) {
        return res.redirect('/');
    }
    res.render('login');
});

// Màn hình 1: Sổ chấm thi đua (Admin & Teacher)
app.get('/', requireAuth, requireRoles('admin', 'teacher', 'student'), (req, res) => {
    // Học sinh vào cùng màn hình nhưng chỉ xem (readOnly), mọi thao tác ghi vẫn bị chặn ở API
    res.render('index', { activePage: 'index', readOnly: req.user.role === 'student' });
});

// Màn hình 2: Danh sách 4 tổ & Kéo thả sắp xếp học sinh (Admin & Teacher)
app.get('/roster', requireAuth, requireRoles('admin', 'teacher'), (req, res) => {
    res.render('roster', { activePage: 'roster' });
});

// Màn hình: Lịch năm học (Admin và Giáo viên)
app.get('/summary', requireAuth, requireRoles('admin', 'teacher', 'student'), (req, res) => {
    res.render('summary', { activePage: 'summary' });
});

app.get('/conduct', requireAuth, requireRoles('admin', 'teacher'), (req, res) => {
    res.render('conduct', { activePage: 'conduct' });
});

app.get('/accounts', requireAuth, requireRoles('admin', 'teacher'), (req, res) => {
    res.render('accounts', { activePage: 'accounts' });
});

app.get('/calendar', requireAuth, requireRoles('admin', 'teacher'), (req, res) => {
    res.render('calendar', { activePage: 'calendar' });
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