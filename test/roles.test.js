// Kiểm tra tĩnh quyền truy cập: học sinh chỉ được xem, mọi route ghi đều phải đăng nhập và không mở cho học sinh.
// (Không cần dựng server: đọc mã nguồn các file routes.)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const routesDir = path.join(__dirname, '../routes');
const routeFiles = fs.readdirSync(routesDir).filter(f => f.endsWith('.js'));

function routeLines(file) {
    const source = fs.readFileSync(path.join(routesDir, file), 'utf8');
    return source.split('\n')
        .map((text, i) => ({ text, line: i + 1 }))
        .filter(l => /router\.(get|post|put|patch|delete)\(/.test(l.text));
}

const GUARDS = /requireAuth|\.\.\.(access|readAccess|editAccess|staff|adminOnly|leaderWrite)\b/;
const PUBLIC_ROUTES = new Set(['authRoutes.js:/login', 'authRoutes.js:/logout']);

test('mọi route đều phải đăng nhập, trừ đăng nhập và đăng xuất', () => {
    for (const file of routeFiles) {
        for (const { text, line } of routeLines(file)) {
            const route = /\('([^']+)'/.exec(text)?.[1];
            if (PUBLIC_ROUTES.has(`${file}:${route}`)) continue;
            assert.match(text, GUARDS, `${file}:${line} thiếu kiểm tra đăng nhập/quyền: ${text.trim()}`);
        }
    }
});

test('route ghi (POST, PUT, PATCH, DELETE) không mở cho học sinh', () => {
    for (const file of routeFiles) {
        for (const { text, line } of routeLines(file)) {
            if (!/router\.(post|put|patch|delete)\(/.test(text)) continue;
            // Ngoại lệ duy nhất: tổ trưởng lưu điểm, được kiểm tra riêng ở leaderService.checkWrite (xem test bên dưới)
            if (file === 'evaluationRoutes.js' && /\.\.\.leaderWrite/.test(text)) continue;
            assert.doesNotMatch(text, /'student'|readAccess|leaderWrite/, `${file}:${line} cho học sinh quyền ghi: ${text.trim()}`);
        }
    }
});

test('các danh sách quyền khai báo trong routes: chỉ nhóm "đọc" mới có học sinh', () => {
    for (const file of routeFiles) {
        const source = fs.readFileSync(path.join(routesDir, file), 'utf8');
        for (const m of source.matchAll(/const (\w+) = \[requireAuth, requireRoles\(([^)]*)\)\]/g)) {
            if (m[2].includes("'student'")) {
                assert.match(m[1], /^(readAccess|access|leaderWrite)$/, `${file}: ${m[1]} có học sinh`);
            }
        }
    }
    // summaryRoutes chỉ có route đọc, nên nhóm access của nó được phép có học sinh
    const summary = routeLines('summaryRoutes.js');
    assert.ok(summary.every(l => /router\.get\(/.test(l.text)));
});

test('tài khoản giáo viên chỉ admin; tài khoản học sinh và tổ trưởng cho cả giáo viên', () => {
    const lines = routeLines('accountRoutes.js');
    for (const { text } of lines) {
        const route = /\('([^']+)'/.exec(text)?.[1];
        if (route.startsWith('/teachers')) assert.match(text, /adminOnly/, text.trim());
        else assert.match(text, /staff/, text.trim());
    }
});

test('route lưu điểm cho học sinh vào được thì bắt buộc gọi leaderService.checkWrite trước khi ghi', () => {
    const source = fs.readFileSync(path.join(routesDir, 'evaluationRoutes.js'), 'utf8');
    const start = source.indexOf("router.post('/', ...leaderWrite");
    assert.ok(start > -1, 'không thấy route lưu điểm');
    const handler = source.slice(start);
    const check = handler.indexOf('leaderService.checkWrite');
    const write = handler.indexOf(".upsert(");
    assert.ok(check > -1 && write > -1 && check < write, 'phải kiểm tra quyền tổ trưởng trước khi upsert');
    assert.match(handler, /return res\.status\(denied\.status\)/);
});

test('trang /student đã bỏ khỏi server', () => {
    const server = fs.readFileSync(path.join(__dirname, '../server.js'), 'utf8');
    assert.doesNotMatch(server, /app\.get\('\/student'/);
    assert.ok(!fs.existsSync(path.join(__dirname, '../views/student-dashboard.ejs')));
});
