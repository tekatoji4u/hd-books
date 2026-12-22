# HD Books

[Tủ sách Kindle cá nhân](https://hd-books.vercel.app) cho điện thoại và máy tính. Tìm sách trên Wikisource tiếng Việt và Project Gutenberg, lưu sách vào tủ riêng và gửi tệp đến Kindle qua Gmail.

## Thiết lập trên Vercel

1. Import repo, chọn Framework Preset **Other**, giữ thư mục gốc. Giao diện nằm trong `public/`, API nằm trong `api/books.js`.
2. Kết nối một kho Vercel Blob **Private** với dự án và kiểm tra biến `BLOB_READ_WRITE_TOKEN`.
3. Đặt `HD_BOOKS_KEY` bằng một chuỗi ngẫu nhiên dài, riêng cho từng môi trường. Triển khai lại sau khi đổi biến.
4. Mở trang và nhập khóa. Đây là tủ sách dùng chung cho người có khóa. Không đưa khóa, mã Apps Script cá nhân hoặc tệp sách vào Git.
5. Trong mục Gmail, làm theo hướng dẫn cấu hình Apps Script và thêm Gmail vào danh sách địa chỉ được Amazon cho phép.

## Giới hạn

- Nhập EPUB, PDF, TXT, DOCX, RTF đến 20 MB. Gửi qua Gmail đến 10 MB.
- Wikisource lưu văn bản của một trang. Kiểm tra nguồn nếu sách gồm nhiều chương.
- Chỉ lưu và gửi tác phẩm mà bạn có quyền sử dụng.

Powered By Hải Đăng
