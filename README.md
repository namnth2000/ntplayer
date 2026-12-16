# ntplayer

Trình nghe nhạc PWA có giao diện tiếng Việt và tiếng Anh, dành cho bộ sưu tập nhạc lưu trên điện thoại. File gốc được giữ trong ứng dụng Tệp. ntplayer lưu bản phát offline, thư viện, playlist và lịch sử trong bộ nhớ web của chính thiết bị.

## Chạy thử

Yêu cầu Node.js 22 trở lên.

```sh
npm ci
npm run dev
```

Mở [localhost:4173](http://localhost:4173). Để xem lại bản build hiện tại, chạy `npm run preview`.

- Chọn **Thêm nhạc → Chọn thư mục** để nhập nhạc trong thư mục và các thư mục con. Trên iPhone cần iOS 18.4 trở lên. **Chọn nhiều file** dùng trình chọn Tệp của hệ thống.
- Từ thư viện, chọn bài để phát theo danh sách hiện tại. Mở **Đang phát** từ thanh phát để chỉnh ngẫu nhiên, lặp và hàng đợi.
- Chọn **… → Sửa thông tin bài hát** để sửa tên bài, nghệ sĩ và album, kể cả với nhạc đã nhập. Nếu tên file theo dạng `Nghệ sĩ - Tên bài`, dùng nút gợi ý rồi kiểm tra trước khi lưu. Thay đổi chỉ lưu trong ntplayer, không sửa file gốc.
- Đổi ngôn ngữ ở **Cài đặt → Ngôn ngữ** hoặc **Settings → Language**. Giao diện đổi ngay và ghi nhớ lựa chọn trên thiết bị.
- **Cài đặt** có chủ đề sáng, tối, theo hệ thống và thống kê dung lượng. Nếu chưa có mã màu chính thức, giao diện dùng Dark Forest Green `#17382A` làm màu thương hiệu.
- MP3, M4A, AAC, WAV, FLAC, Ogg/Opus và các định dạng khác được thử qua bộ phát của trình duyệt. Khả năng phát phụ thuộc vào codec và thiết bị.

## Deploy Cloudflare Pages

### Tải bản build lên

```sh
npm ci
npm run build
```

Trong Cloudflare Dashboard, mở **Workers & Pages**, tạo dự án **Pages** bằng **Direct Upload** và tải thư mục `dist` lên. [Hướng dẫn Direct Upload](https://developers.cloudflare.com/pages/get-started/direct-upload/)

### Kết nối Git

Nếu tạo dự án Pages từ repo Git, dùng thiết lập sau. [Cấu hình build của Pages](https://developers.cloudflare.com/pages/configuration/build-configuration/)

| Thiết lập | Giá trị |
| --- | --- |
| Framework preset | None |
| Build command | `npm run build` |
| Build output directory | `dist` |
| Root directory | Thư mục gốc của repo |
| Node.js | 22 trở lên, có thể đặt `NODE_VERSION=22` |

Sau lần deploy đầu tiên, vào **Custom domains → Set up a custom domain** và thêm `ntplayer.namnth.com`. Với DNS do Cloudflare quản lý, Pages có thể thêm bản ghi DNS trong quá trình cấu hình. [Tên miền tuỳ chỉnh của Pages](https://developers.cloudflare.com/pages/configuration/custom-domains/)

Trên iPhone, mở [ntplayer.namnth.com](https://ntplayer.namnth.com) trong Safari, bấm **Chia sẻ → Thêm vào MH chính**, rồi nhập nhạc từ bản đã cài. Dữ liệu offline của mỗi địa chỉ web được lưu riêng. Nên nhập bộ sưu tập chính sau khi đã mở app từ tên miền và màn hình chính bạn định dùng.

## Kiểm thử

```sh
npm test
```

Trên iPhone thật, kiểm tra chọn thư mục từ app đã cài, phát khi bật chế độ máy bay, nút điều khiển ở màn hình khoá và chuyển bài khi màn hình khoá. Sau khi chọn thư mục, hãy chờ app báo nhập xong trước khi tắt app hoặc bật chế độ máy bay.
