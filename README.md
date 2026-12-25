# FocusApp

Ứng dụng web cá nhân giúp quản lý thời gian **Tập trung & Thư giãn**, kết hợp **Bộ 2 vòng quay ngẫu nhiên** nhận thưởng và **Thống kê phiên** theo Ngày / Tuần / Tháng / Năm.

## Tính năng chính

- **`/timer` — Bộ đếm ngược Tập trung & Thư giãn** (trang `/` tự chuyển hướng về `/timer`):
  - 3 chế độ phiên: `Chỉ tập trung`, `Chỉ thư giãn`, `Cả tập trung & thư giãn`.
  - Chọn nhanh các mốc thời gian có sẵn hoặc nhập thời lượng tự chỉ định.
  - Hỗ trợ **Tạm dừng / Tiếp tục**, **Tua lùi / Tua nhanh** (mặc định 5 phút, tuỳ chỉnh được), và **Kết thúc sớm**.
  - Tự động ghi nhận tiến độ xuống cơ sở dữ liệu khi tải lại / đóng trang thông qua `navigator.sendBeacon` (`/api/sessions/:id/interrupt`) và bản dự phòng `localStorage`.
- **`/wheel` — Bộ 2 Vòng quay ngẫu nhiên**:
  - **Vòng quay 1** cố định gồm 2 ô: `Thắng lớn` và `Xung`.
  - **Vòng quay 2** chỉ mở khoá khi Vòng quay 1 dừng vào `Thắng lớn`, hiển thị các phần thưởng lưu bền vững trong PostgreSQL (hỗ trợ thêm/xoá qua `/api/wheel-options`, mặc định seed sẵn 3 lựa chọn: `Uống cà phê`, `Gọi điện về nhà`, `Nhắn tin với bạn bè`).
- **`/stats` — Thống kê phiên tập trung**:
  - Lọc và điều hướng mốc thời gian theo **Ngày**, **Tuần**, **Tháng**, **Năm**.
  - Thẻ tổng quan (tổng số phiên, hoàn thành, chưa hoàn thành, tổng phút tập trung/thư giãn).
  - Biểu đồ cột Recharts (chuyển đổi giữa thời gian và số phiên).
  - Danh sách lịch sử chi tiết từng phiên kèm trạng thái và `%` hoàn thành từng phần.

## Công nghệ sử dụng

- **Framework**: Next.js 15 (App Router) + React 19 + TypeScript
- **Styling & UI**: Tailwind CSS v4, `lucide-react`, `recharts`
- **Database & ORM**: PostgreSQL 16 + Prisma ORM (`@prisma/client`)
- **Validation**: Zod
- **Testing**: Vitest, React Testing Library, `@testing-library/user-event`, `jsdom`
- **Triển khai**: Render Blueprint (`render.yaml`)

## Yêu cầu môi trường

- **Node.js**: `>= 20.9` (khuyến nghị **22.18 LTS** khớp với `render.yaml`)
- **PostgreSQL**: `16` (hoặc tương đương)

## Hướng dẫn chạy local

1. **Cài đặt dependencies**

   ```bash
   npm ci
   ```

   *(Hoặc `npm install` nếu bạn muốn cập nhật `package-lock.json`.)*

2. **Cấu hình biến môi trường**

   Sao chép file mẫu `.env.example` thành `.env` và cập nhật `DATABASE_URL` theo PostgreSQL cục bộ của bạn:

   ```bash
   cp .env.example .env
   ```

   ```env
   DATABASE_URL="postgresql://postgres:postgres@localhost:5432/focus_app?schema=public"
   ```

3. **Khởi tạo Prisma Client, migration và dữ liệu mẫu**

   ```bash
   npm run db:generate
   npx prisma migrate deploy
   npm run db:seed
   ```

   - Nếu đang phát triển và muốn tạo migration mới, dùng `npm run db:migrate`.
   - `npm run db:seed` chạy theo chế độ idempotent (chạy lại nhiều lần không sinh trùng dữ liệu), khởi tạo 3 lựa chọn mặc định cho Vòng quay 2.

4. **Chạy server phát triển**

   ```bash
   npm run dev
   ```

   Mở trình duyệt tại `http://localhost:3000` (tự động chuyển sang `/timer`).

## Kiểm thử & Kiểm tra chất lượng

```bash
# Kiểm tra schema Prisma
npx prisma validate

# Kiểm tra kiểu TypeScript
npm run typecheck

# Chạy toàn bộ unit test, API test và component test
npm test

# Chạy test ở chế độ theo dõi (watch)
npm run test:watch

# Build production Next.js
npm run build
```

## Khởi tạo & Đẩy mã nguồn lên Git

Repo cục bộ đã được khởi tạo trên nhánh `main` kèm `.gitignore` (loại trừ `node_modules/`, `.next/`, `.env`, `coverage/`, `*.tsbuildinfo`). Để đẩy lên GitHub / GitLab:

```bash
git remote add origin <URL_REPOSITORY_CUA_BAN>
git push -u origin main
```

## Triển khai lên Render bằng `render.yaml` Blueprint

1. Đẩy mã nguồn lên GitHub hoặc GitLab.
2. Đăng nhập [Render Dashboard](https://dashboard.render.com/), chọn **New → Blueprint**.
3. Chọn repository chứa dự án `FOCUS_APP` (Render sẽ tự đọc file `render.yaml`).
4. Nhấn **Apply** để Render tự động tạo:
   - **PostgreSQL database** `focus-app-db` (region `singapore`).
   - **Web Service** `focus-app` (Node.js, region `singapore`) được gắn sẵn biến môi trường `DATABASE_URL` từ `focus-app-db`.

### Quy trình build tự động trên Render

Trong `render.yaml`, `buildCommand` thực hiện tuần tự:

```bash
npm ci --include=dev && npx prisma generate && npx prisma migrate deploy && npx prisma db seed && NODE_OPTIONS="--max-old-space-size=1024" npm run build
```

- `npm ci --include=dev`: cài đầy đủ `devDependencies` (cần cho `prisma`, `tsx`, `typescript`, `tailwindcss`) ngay cả khi `NODE_ENV=production`.
- `npx prisma generate`: sinh Prisma Client.
- `npx prisma migrate deploy`: áp dụng toàn bộ migration trong `prisma/migrations/`.
- `npx prisma db seed`: khởi tạo dữ liệu mặc định cho Vòng quay 2 (an toàn khi chạy lặp lại).
- `NODE_OPTIONS="--max-old-space-size=1024" npm run build`: giới hạn heap an toàn cho bước build Next.js trên gói miễn phí mà không ảnh hưởng RAM runtime.
- `startCommand`: `npm run start`, kèm `healthCheckPath: /timer` trả về HTTP 200 trực tiếp.

### Lưu ý về Render Free Tier

- **Free Web Service** tự động tạm ngủ (*spin down*) sau khoảng **15 phút** không có truy cập; request đầu tiên khi đánh thức (*cold start*) có thể mất **30–60 giây**.
- **Free PostgreSQL** bị giới hạn dung lượng/RAM và **sẽ hết hạn sau 30 ngày** nếu không nâng cấp lên gói trả phí. Khi sử dụng lâu dài, hãy định kỳ sao lưu dữ liệu hoặc nâng cấp database lên gói Basic/Starter trên Render.
