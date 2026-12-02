/** @type {import('tailwindcss').Config} */
module.exports = {
    // Các nơi có chứa tên class: giao diện EJS và mã chạy trên trình duyệt
    // (nhiều class được thêm/bớt bằng JavaScript nên bắt buộc phải quét cả public/js)
    content: ['./views/**/*.ejs', './public/js/**/*.js'],
    theme: {
        extend: {
            fontFamily: {
                sans: ['Lexend', 'sans-serif']
            },
            colors: {
                navy: {
                    800: '#1e3a5f',
                    900: '#0f2542'
                },
                chalkboard: '#1b4332',
                paper: '#f8fafc'
            }
        }
    },
    plugins: []
};