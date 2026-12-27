# Kế Hoạch Triển Khai Dự Án FOCUS_APP (Hướng 2: Next.js Full-stack)

## Tổng quan kiến trúc & Công nghệ
- **Framework**: Next.js (App Router) + TypeScript + Tailwind CSS
- **Database & ORM**: Prisma ORM + PostgreSQL (Local PostgreSQL 16 cho phát triển, Render Managed PostgreSQL cho production qua `DATABASE_URL`)
- **UI & Biểu đồ**: `lucide-react` (biểu tượng), `recharts` (biểu đồ thống kê), HTML5 Canvas / SVG (hiệu ứng 2 vòng quay)
- **Âm thanh (Audio)**: Web Audio API thuần (tự tổng hợp âm thanh bằng `AudioContext`, `OscillatorNode`, `GainNode`, zero-dependency, không cần file âm thanh ngoài)
- **Validation**: `zod` (kiểm tra dữ liệu đầu vào cho API Routes)
- **Kiểm thử (Testing)**: Vitest + React Testing Library + `@testing-library/user-event` + `jsdom` (Unit tests cho core logic, API handler tests, Component tests)
- **Triển khai & Quản lý mã nguồn**: Git + Render (`render.yaml` Blueprint gồm 1 Web Service + 1 Render PostgreSQL)
- **Phạm vi mặc định**: Ứng dụng cá nhân dùng trực tiếp (không cần đăng nhập).

## Bảng theo dõi tiến độ tổng thể
> **Quy ước đánh dấu**: Mỗi khi hoàn thành xong 1 phần (bao gồm cả viết và chạy pass toàn bộ test của phần đó), cập nhật trạng thái phần đó từ `[ ]` sang `[x]`, đánh dấu các mục con tương ứng và ghi lại kết quả kiểm thử.

- [x] **Phần 1**: Khởi tạo dự án Next.js, TypeScript, Tailwind CSS & Hạ tầng Testing
- [x] **Phần 2**: Thiết kế Database Schema (Prisma + PostgreSQL), Seed dữ liệu & Kết nối DB
- [x] **Phần 3**: Xây dựng Core Logic & API Routes (Sessions, Reload Interrupt, Wheel Options, Stats) + Tests
- [x] **Phần 4**: Trang 1 – Bộ đếm ngược Tập trung & Thư giãn (`/timer`) + Cơ chế lưu khi Reload + Tests
- [x] **Phần 5**: Trang 2 – Bộ 2 Vòng quay ngẫu nhiên (`/wheel`) + CRUD tuỳ chọn + Tests
- [x] **Phần 6**: Trang 3 – Thống kê phiên theo Ngày / Tuần / Tháng / Năm (`/stats`) + Tests
- [x] **Phần 7**: Tích hợp tổng thể, Kiểm thử toàn dự án, Cấu hình Git & Render Deploy (`render.yaml`)
- [x] **Phần 8**: Nâng cấp cơ chế Random vòng quay sang CSPRNG Unbiased (`crypto.getRandomValues` + Rejection Sampling) & Nhân bản đều tối thiểu 6 thành phần + Tests
- [x] **Phần 9**: Hệ thống âm thanh thông báo & hiệu ứng (Web Audio API thuần) cho Phiên tập trung, 2 Vòng quay & Nút Tắt/Mở âm thanh + Tests
- [x] **Phần 10**: Nâng cấp âm thanh phiên đa tầng (5s / 10s theo chế độ Tập trung & Thư giãn) & Thanh kéo thả chỉnh âm lượng ẩn sau nút Âm thanh + Tests
- [x] **Phần 11**: Nâng cấp logic tạo & lưu trữ nhiều phiên (trộn chế độ, sao chép phiên cùng loại phía trên với nút `OK`, kéo thả thứ tự danh sách dọc) + Tests

---

## Chi tiết từng phần

### [x] Phần 1: Khởi tạo dự án Next.js, TypeScript, Tailwind CSS & Hạ tầng Testing
**Mục tiêu**: Dựng khung dự án Next.js App Router sạch, thanh điều hướng chung cho 3 trang (`/timer`, `/wheel`, `/stats`) và cấu hình sẵn bộ test Vitest + React Testing Library.

- [x] Khởi tạo dự án Next.js (App Router, TypeScript, Tailwind CSS, thư mục `src/`).
- [x] Cài đặt các thư viện cần thiết: `prisma`, `@prisma/client`, `zod`, `lucide-react`, `recharts`.
- [x] Cài đặt thư viện test: `vitest`, `@vitejs/plugin-react`, `jsdom`, `@testing-library/react`, `@testing-library/jest-dom`, `@testing-library/user-event`.
- [x] Cấu hình `vitest.config.ts`, `src/test/setup.ts` và thêm script `"test"`, `"test:watch"`, `"typecheck"` trong `package.json`.
- [x] Tạo layout chung (`src/app/layout.tsx`) kèm thanh điều hướng (`src/components/Navbar.tsx`) chuyển đổi giữa 3 trang:
  - `/timer` (Tập trung & Thư giãn) — trang `/` tự redirect sang `/timer`
  - `/wheel` (Vòng quay)
  - `/stats` (Thống kê)
- [x] **Test Phần 1**:
  - `src/components/__tests__/Navbar.test.tsx`: kiểm tra render đủ 3 liên kết điều hướng và trạng thái active.
  - Xác nhận `npm test` và `npm run typecheck` chạy pass.

> ✅ Kết quả kiểm thử Phần 1: `npm test` (4/4 passed), `npm run build` (passed — Next.js 15.5.31), `npm run typecheck` (passed).

---

### [x] Phần 2: Thiết kế Database Schema (Prisma + PostgreSQL), Seed dữ liệu & Kết nối DB
**Mục tiêu**: Xây dựng cấu trúc cơ sở dữ liệu PostgreSQL chuẩn hoá, seed sẵn 3 lựa chọn mặc định cho vòng quay thứ 2 và kiểm tra kết nối DB cục bộ.

- [x] Cấu hình `prisma/schema.prisma` với PostgreSQL (`env("DATABASE_URL")`):
  - Enum `SessionMode`: `FOCUS_ONLY`, `RELAX_ONLY`, `BOTH`
  - Enum `SessionStatus`: `IN_PROGRESS`, `COMPLETED`, `INCOMPLETE`
  - Enum `PhaseStatus`: `NOT_APPLICABLE`, `PENDING`, `IN_PROGRESS`, `COMPLETED`, `INCOMPLETE`
  - Model `FocusSession` (bảng `focus_sessions`):
    - `id`, `mode`, `status`
    - `focusDurationSec`, `focusElapsedSec`, `focusStatus`, `focusProgressPct`
    - `relaxDurationSec`, `relaxElapsedSec`, `relaxStatus`, `relaxProgressPct`
    - `startedAt`, `endedAt`, `createdAt`, `updatedAt`
    - Index trên `startedAt` và `status`
  - Model `WheelOption` (bảng `wheel_options`):
    - `id`, `label`, `color`, `isDefault`, `createdAt`
- [x] Tạo `src/lib/prisma.ts` (Prisma Client singleton tránh tạo nhiều connection khi dev hot-reload).
- [x] Tạo `prisma/seed.ts` (idempotent, kèm `prisma/seed-utils.ts` và unit test) khởi tạo 3 mục mặc định cho Vòng quay 2:
  1. `Uống cà phê`
  2. `Gọi điện về nhà`
  3. `Nhắn tin với bạn bè`
- [x] Tạo `.env.example` mẫu cho `DATABASE_URL` và tạo migration SQL đầu tiên offline (`prisma/migrations/20261225000000_init/migration.sql` kèm `migration_lock.toml`), sẵn sàng chạy `npx prisma migrate deploy && npx prisma db seed` khi có PostgreSQL.
- [x] **Test Phần 2**:
  - Đã xác nhận `npx prisma validate`, `npx prisma generate`, kiểm tra cấu trúc migration SQL, singleton Prisma Client, enum/model metadata và kiểm thử CRUD + idempotent seed với mock data in-memory (không sinh trùng dữ liệu khi chạy seed lại nhiều lần).

> ✅ Kết quả kiểm thử Phần 2 (kiểm thử với mock data & offline migration): `npx prisma validate` (passed), `npx prisma generate` (passed — Prisma Client v6.19.3), `npm test` (3/3 files, 11/11 passed), `npm run typecheck` (passed), `npm run build` (passed — Next.js 15.5.31). Sẵn sàng chạy `npx prisma migrate deploy && npx prisma db seed` khi cấu hình PostgreSQL.

---

### [x] Phần 3: Xây dựng Core Logic & API Routes + Unit/API Tests
**Mục tiêu**: Tách toàn bộ nghiệp vụ tính toán vào các module thuần (dễ test, không phụ thuộc UI) và xây dựng đầy đủ REST API Route Handlers.

- [x] **Core Logic Modules**:
  - `src/lib/timer.ts`:
    - Các mốc tập trung (`25p`, `30p`, `45p`, `1h (60p)`, `1h15p`, `1h30p`) và thư giãn (`5p`, `10p`, `15p`).
    - Tính toán bước nhảy tua nhanh / tua lùi (mặc định 5 phút, cho phép tuỳ chỉnh), xử lý chặn biên (`0` đến `durationSec`) và tự chuyển phase khi tua vượt thời gian còn lại.
    - Tính phần trăm hoàn thành (`0–100%`) và xác định trạng thái chi tiết từng phần (`COMPLETED` / `INCOMPLETE` / `NOT_APPLICABLE`) cho cả 3 chế độ phiên (`FOCUS_ONLY`, `RELAX_ONLY`, `BOTH`).
  - `src/lib/wheel.ts`:
    - Cấu hình Vòng quay 1 cố định 2 mục (`Thắng lớn`, `Xung`).
    - Logic quay ngẫu nhiên (ban đầu dùng `Math.random()`, đã nâng cấp lên CSPRNG Unbiased và nhân bản đều tối thiểu 6 thành phần tại Phần 8), tính góc quay dừng chính xác khớp với lát cắt mục tiêu, và kiểm tra điều kiện mở khoá Vòng quay 2 (`result === "Thắng lớn"`).
  - `src/lib/stats.ts`:
    - Tính khoảng thời gian theo mốc (`day`, `week`, `month`, `year`) và nhóm dữ liệu thống kê (tổng số phiên, tỷ lệ hoàn thành, tổng phút tập trung/thư giãn, mảng dữ liệu biểu đồ).
  - `src/lib/api-utils.ts`: Helper parse JSON/text body (hỗ trợ `navigator.sendBeacon`) và trả lỗi chuẩn hoá.
- [x] **API Route Handlers (kèm Zod validation)**:
  - `POST /api/sessions` & `GET /api/sessions`: Tạo phiên mới (`IN_PROGRESS`) / lấy danh sách phiên.
  - `GET /api/sessions/[id]` & `PATCH /api/sessions/[id]`: Lấy chi tiết, cập nhật tiến độ định kỳ (heartbeat), tạm dừng, chuyển giai đoạn hoặc chốt hoàn thành (`COMPLETED`).
  - `POST /api/sessions/[id]/interrupt`: Endpoint chuyên biệt cho `navigator.sendBeacon` khi reload/đóng trang — chốt trạng thái `INCOMPLETE` kèm phần đã hoàn thành và `%` phần chưa hoàn thành.
  - `GET /api/wheel-options` & `POST /api/wheel-options`: Lấy danh sách & thêm tuỳ chọn mới cho Vòng quay 2 (tránh trùng rỗng/trùng tên).
  - `DELETE /api/wheel-options/[id]`: Xoá tuỳ chọn (chặn xoá nếu chỉ còn 1 lựa chọn cuối cùng để đảm bảo vòng quay hợp lệ).
  - `GET /api/stats?period=day|week|month|year&date=YYYY-MM-DD`: Trả về dữ liệu tổng hợp, dữ liệu biểu đồ và lịch sử chi tiết các phiên trong mốc chọn.
- [x] **Test Phần 3**:
  - `src/lib/__tests__/timer.test.ts`: Test 3 chế độ phiên, các mốc thời gian, tua nhanh/lùi mặc định & tuỳ chỉnh, tua vượt biên, tính `%` và trạng thái từng phần khi dừng giữa chừng.
  - `src/lib/__tests__/wheel.test.ts`: Test Vòng 1 chỉ trả về `Thắng lớn`/`Xung`, điều kiện hiện Vòng 2, tính góc dừng khớp lát cắt.
  - `src/lib/__tests__/stats.test.ts`: Test gom nhóm theo Ngày/Tuần/Tháng/Năm và tính tổng phút/tỷ lệ hoàn thành.
  - `src/app/api/__tests__/sessions.test.ts`, `wheel-options.test.ts`, `stats.test.ts`: Test API routes (validate input lỗi 400, CRUD đúng, interrupt chốt `INCOMPLETE` đúng, không xoá được option cuối cùng).

> ✅ Kết quả kiểm thử Phần 3: `npm run typecheck` (passed), `npm test` (9/9 files, 36/36 passed), `npm run build` (passed — Next.js 15.5.31, toàn bộ 6 route API `/api/sessions`, `/api/sessions/[id]`, `/api/sessions/[id]/interrupt`, `/api/wheel-options`, `/api/wheel-options/[id]`, `/api/stats` compile sạch).

---

### [x] Phần 4: Trang 1 – Bộ đếm ngược Tập trung & Thư giãn (`/timer`) + Reload Handling + Tests
**Mục tiêu**: Xây dựng giao diện bộ đếm ngược mượt mà, chính xác theo thời gian thực và đảm bảo ghi nhận trạng thái phiên xuống DB mỗi khi reload trang.

- [x] Xây dựng trang `src/app/timer/page.tsx` và các component con trong `src/components/timer/`:
  - `TimerSettings.tsx`:
    - Chọn 1 trong 3 chế độ: `Chỉ tập trung`, `Chỉ thư giãn`, `Cả tập trung & thư giãn`.
    - Chọn mốc Tập trung (`25p`, `30p`, `45p`, `1 giờ (60p)`, `1 giờ 15p`, `1 giờ 30p`, `Tự chỉ định`).
    - Chọn mốc Thư giãn (`5p`, `10p`, `15p`, `Tự chỉ định`).
  - `TimerDisplay.tsx`:
    - Đồng hồ đếm ngược hiển thị rõ giai đoạn hiện tại (Tập trung / Thư giãn), thanh/vòng tiến trình `%` trực quan, đếm theo `Date.now()` chống lệch giờ khi chuyển tab.
    - Nút điều khiển: **Bắt đầu**, **Tạm dừng / Tiếp tục**, **Tua lùi (-X phút)**, **Tua nhanh (+X phút)**, ô tự chỉ định bước nhảy (mặc định `5 phút`), nút **Kết thúc sớm**.
- [x] Xây dựng cơ chế lưu trạng thái khi reload (`src/hooks/useTimerSession.ts`):
  - Nhấn Bắt đầu → gọi `POST /api/sessions`.
  - Đồng bộ tiến độ định kỳ & khi Pause / Tua / Chuyển giai đoạn.
  - Lắng nghe `pagehide` & `beforeunload`: nếu có phiên chưa kết thúc → gửi `navigator.sendBeacon('/api/sessions/:id/interrupt', ...)` và lưu bản dự phòng vào `localStorage`.
  - Khi trang tải lại: kiểm tra `localStorage` để đồng bộ nốt nếu có phiên bị ngắt mạng trước đó, sau đó hiển thị thông báo ngắn về phiên vừa được ghi nhận và sẵn sàng cho phiên mới.
- [x] **Test Phần 4**:
  - `src/components/timer/__tests__/TimerPage.test.tsx`:
    - Test chọn đủ 3 chế độ phiên và ẩn/hiện phần cài đặt thời gian tương ứng.
    - Test chọn mốc thời gian có sẵn & nhập thời gian tự chỉ định.
    - Test Tạm dừng / Tiếp tục, Tua nhanh / Tua lùi mặc định 5 phút và đổi bước nhảy tuỳ chỉnh.
    - Test sự kiện `pagehide` / `beforeunload` kích hoạt `sendBeacon` gửi đúng payload `INCOMPLETE` kèm `%` hoàn thành từng phần.

> ✅ Kết quả kiểm thử Phần 4: `npm run typecheck` (passed), `npm test` (10/10 files, 43/43 passed — bao gồm 7/7 tests trong `TimerPage.test.tsx`), `npm run build` (passed — Next.js 15.5.31, route `/timer` 10.4 kB).

---

### [x] Phần 5: Trang 2 – Bộ 2 Vòng quay ngẫu nhiên (`/wheel`) + CRUD tuỳ chọn + Tests
**Mục tiêu**: Xây dựng bộ 2 vòng quay trực quan, mượt mà, có thể thêm/xoá tuỳ chọn Vòng quay 2 lưu bền vững vào Database.

- [x] Xây dựng trang `src/app/wheel/page.tsx` và các component con trong `src/components/wheel/`:
  - `SpinWheel.tsx`: Component vòng quay vẽ bằng SVG, hiệu ứng quay mượt (cubic-bezier deceleration), kim chỉ rõ ràng, công bố kết quả khi dừng.
  - `WheelPageClient.tsx`:
    - **Vòng quay 1**: Cố định 2 ô `Thắng lớn` / `Xung`.
    - Logic điều kiện: Vòng quay 2 **ẩn hoàn toàn** cho đến khi Vòng quay 1 dừng vào `Thắng lớn`. Nếu quay lại Vòng 1 và vào `Xung`, ẩn lại Vòng quay 2 và hiển thị thông báo.
    - **Vòng quay 2**: Hiển thị danh sách lựa chọn từ Database, cho phép quay nhận thưởng.
  - `WheelOptionManager.tsx`: Form thêm lựa chọn mới + danh sách lựa chọn kèm nút xoá (đồng bộ trực tiếp qua API `/api/wheel-options`, tự giữ lại sau khi reload trang).
- [x] **Test Phần 5**:
  - `src/components/wheel/__tests__/WheelPage.test.tsx`:
    - Kiểm tra mặc định Vòng quay 2 chưa xuất hiện.
    - Kiểm tra khi Vòng quay 1 dừng ở `Xung` → Vòng quay 2 vẫn ẩn.
    - Kiểm tra khi Vòng quay 1 dừng ở `Thắng lớn` → Vòng quay 2 xuất hiện với các tuỳ chọn lấy từ API.
    - Kiểm tra thêm mới và xoá tuỳ chọn gọi đúng `POST`/`DELETE` API và cập nhật danh sách trên UI.

> ✅ Kết quả kiểm thử Phần 5: `npm run typecheck` (passed), `npm test` (11/11 files, 47/47 passed — bao gồm 4/4 tests trong `WheelPage.test.tsx`), `npm run build` (passed — Next.js 15.5.31, route `/wheel` 6.71 kB, First Load JS 110 kB).

---

### [x] Phần 6: Trang 3 – Thống kê phiên theo Ngày / Tuần / Tháng / Năm (`/stats`) + Tests
**Mục tiêu**: Hiển thị báo cáo trực quan và lịch sử chi tiết tất cả các phiên (cả hoàn thành lẫn chưa hoàn thành khi reload).

- [x] Xây dựng trang `src/app/stats/page.tsx` và các component trong `src/components/stats/`:
  - `PeriodFilter.tsx`: Dropdown (`<select>`) chọn mốc hiển thị: **Ngày**, **Tuần**, **Tháng**, **Năm** + nút lùi/tiến mốc thời gian (và nút quay về `Hiện tại`).
  - `StatsSummaryCards.tsx`: Thẻ tổng quan (Tổng số phiên, Đã hoàn thành, Chưa hoàn thành, Tổng thời gian tập trung & thư giãn).
  - `StatsChart.tsx`: Biểu đồ cột (Recharts) hiển thị thời gian/số phiên theo đơn vị của mốc đang chọn (kèm nút chuyển đổi `Thời gian (phút)` / `Số phiên`).
  - `SessionHistoryList.tsx`: Bảng/danh sách chi tiết từng phiên — hiển thị rõ:
    - Thời gian bắt đầu, chế độ phiên (`Chỉ tập trung` / `Chỉ thư giãn` / `Cả hai`).
    - Trạng thái tổng (`Đã hoàn thành` / `Chưa hoàn thành`).
    - Chi tiết từng phần: phần nào đã hoàn thành (`100%`), phần nào chưa hoàn thành và đạt bao nhiêu `%`.
- [x] **Test Phần 6**:
  - `src/components/stats/__tests__/StatsPage.test.tsx`:
    - Kiểm tra dropdown có đủ 4 lựa chọn (`Ngày`, `Tuần`, `Tháng`, `Năm`) và gọi lại API đúng tham số `period` khi thay đổi (cùng điều hướng mốc trước/sau).
    - Kiểm tra hiển thị chính xác chi tiết phiên `Đã hoàn thành` và `Chưa hoàn thành` (kèm `%` của từng phần Tập trung / Thư giãn).
    - Kiểm tra trạng thái rỗng (chưa có phiên nào trong mốc chọn).
    - Kiểm tra trạng thái lỗi API và nút `Thử lại`.

> ✅ Kết quả kiểm thử Phần 6: `npm run typecheck` (passed), `npm test` (12/12 files, 51/51 passed — bao gồm 4/4 tests trong `StatsPage.test.tsx`), `npm run build` (passed — Next.js 15.5.31, route `/stats` 114 kB, First Load JS 221 kB).

---

### [x] Phần 7: Tích hợp tổng thể, Kiểm thử toàn dự án, Cấu hình Git & Render Deploy
**Mục tiêu**: Đảm bảo toàn bộ ứng dụng chạy ổn định, vượt qua mọi test & build production, sẵn sàng đẩy lên Git và deploy lên Render kèm Render PostgreSQL.

- [x] Tạo `render.yaml` (Render Blueprint):
  - Khai báo `databases`: PostgreSQL (`focus-app-db`, region `singapore`, gói free).
  - Khai báo `services`: Web Service (`focus-app`, Node.js, region `singapore`, `healthCheckPath: /timer`), gắn biến môi trường `DATABASE_URL` từ `focus-app-db`, `NODE_ENV=production`, `NODE_VERSION=22.18.0`.
  - Build command tối ưu cho Render Free Tier: `npm ci --include=dev && npx prisma generate && npx prisma migrate deploy && npx prisma db seed && NODE_OPTIONS="--max-old-space-size=1024" npm run build`.
  - Start command: `npm run start`.
- [x] Tạo `README.md` hướng dẫn chạy local, chạy test, push Git và deploy lên Render (kèm lưu ý về giới hạn Free Tier của Render PostgreSQL).
- [x] Kiểm tra và cập nhật `.gitignore` (loại trừ `.env`, `node_modules/`, `.next/`, `coverage/`, `*.tsbuildinfo`, `Thumbs.db`).
- [x] Chạy toàn bộ bộ kiểm thử & kiểm tra chất lượng (kèm bài test `src/lib/__tests__/deployment-config.test.ts`):
  - `npx prisma validate` (schema hợp lệ)
  - `npm run typecheck` (TypeScript không lỗi)
  - `npm test` (toàn bộ Unit, API, Component, Deployment config tests pass 100%)
  - `npm run build` (Next.js production build pass không lỗi)
- [x] Khởi tạo Git repository (`git init -b main`), kiểm tra `git status` sạch sẽ và commit bản đầu tiên cục bộ, sẵn sàng đẩy lên remote repo.

> ✅ Kết quả kiểm thử Phần 7: `npx prisma validate` (passed — Prisma CLI 6.19.3), `npm run typecheck` (passed), `npm test` (13/13 files, 54/54 passed — bao gồm 3/3 tests trong `deployment-config.test.ts`), `npm run build` (passed — Next.js 15.5.31, 6 API routes `ƒ`, `/timer`, `/wheel`, `/stats` `○`). Git repo đã khởi tạo trên nhánh `main` và sẵn sàng push lên remote.

---

### [x] Phần 8: Nâng cấp cơ chế Random vòng quay (CSPRNG Unbiased & Tối thiểu 6 thành phần)
**Mục tiêu**: Nâng cấp cơ chế quay ngẫu nhiên của cả 2 vòng quay trong `src/lib/wheel.ts` sang chuẩn mật mã **CSPRNG Unbiased** (`crypto.getRandomValues` + Rejection Sampling) kết hợp tách riêng số ngẫu nhiên cho `offsetRatio`, đồng thời tự động nhân bản đều các thành phần khi vòng quay có dưới 6 mục để mỗi vòng quay luôn có `>= 6` lát cắt hiển thị và quay với tỉ lệ công bằng tuyệt đối.

- [x] Nâng cấp core logic trong `src/lib/wheel.ts`:
  - Thêm hằng `MIN_WHEEL_SEGMENTS = 6` và hàm `expandWheelSegments`: tính `repeatCount = Math.max(1, Math.ceil(minSegments / segments.length))`, nhân bản đều và xếp xen kẽ giữ nguyên object/`id` gốc (`1 → 6`, `2 → 6`, `3 → 6`, `4 → 8`, `5 → 10`, `>= 6` giữ nguyên).
  - Thêm `defaultRandomUint32()` sử dụng Web Crypto API `globalThis.crypto.getRandomValues(new Uint32Array(1))` thay cho `Math.random()`.
  - Thêm `getUnbiasedRandomInt(maxExclusive, randomUint32)` áp dụng **Rejection Sampling** (`limit = Math.floor(0x1_0000_0000 / maxExclusive) * maxExclusive`, bỏ qua giá trị `>= limit`, tối đa 1024 lần thử) để loại bỏ hoàn toàn *modulo bias*.
  - Thêm `getRandomUnitFloat(randomUint32)` sinh số ngẫu nhiên độc lập thứ 2 trong `[0, 1)` để tính `offsetRatio` trong `[0.15, 0.85]`, khắc phục lệch biên theo chỉ số lát cắt.
  - Cập nhật `SpinResult` thêm `segmentCount`, bổ sung `SpinWheelOptions`, cập nhật `spinWheel` và `spinPrimaryWheel` sử dụng các hàm trên (hỗ trợ inject `randomUint32` cho test).
- [x] Cập nhật hiển thị trong `src/components/wheel/SpinWheel.tsx`:
  - Render dựa trên `displaySegments = expandWheelSegments(segments)` (khớp 100% với logic quay trong `wheel.ts`).
  - Giữ `aria-label` dùng danh sách `segments` gốc cho gọn với trình đọc màn hình.
  - Đổi React `key` sang ``${segment.id}-${index}`` để tránh cảnh báo duplicate key khi lát cắt được nhân bản.
  - Tinh chỉnh `getSliceFontSize` cho 6, 8 và >8 lát cắt.
- [x] **Test Phần 8**:
  - Cập nhật `src/lib/__tests__/wheel.test.ts`: test `expandWheelSegments` (N = 0..7, tỉ lệ đều, xen kẽ, giữ nguyên `id`), test Rejection Sampling (`limit = 4294967292`), test tính độc lập của `offsetRatio`, test quay thật với `crypto.getRandomValues` (200 lượt Vòng 1 + 300 lượt Vòng 2) và kiểm tra góc dừng khớp 100% `winnerIndex`.
  - Cập nhật `src/components/wheel/__tests__/WheelPage.test.tsx`: thay mock `Math.random` bằng mock `globalThis.crypto.getRandomValues` (2 lần gọi/lượt quay), xác minh đúng số lát cắt nhân bản khi mặc định, thêm mới và xoá tuỳ chọn (2 mục → 3 mỗi mục, 3 mục → 2 mỗi mục, 1 mục → 6 lát).

> ✅ Kết quả kiểm thử Phần 8: `npm run typecheck` (passed), `npm test` (13/13 files, 58/58 passed — bao gồm 10/10 trong `wheel.test.ts` và 4/4 trong `WheelPage.test.tsx`, không có cảnh báo duplicate React key), `npm run build` (passed — Next.js 15.5.31, route `/wheel` 7.15 kB, First Load JS 110 kB).

---

### [x] Phần 9: Hệ thống âm thanh (Web Audio API thuần) & Tính năng Tắt/Mở âm thanh
**Mục tiêu**: Bổ sung âm thanh tổng hợp thuần bằng **Web Audio API** (zero-dependency, không cần file `.mp3`/`.wav`) cho các sự kiện bắt đầu/kết thúc phiên (`/timer`), quay & công bố kết quả của cả 2 vòng quay (`/wheel`), kèm nút **Tắt/Mở âm thanh** toàn ứng dụng lưu bền vững qua `localStorage`.

- [x] Xây dựng module âm thanh thuần Web Audio API (`src/lib/sound.ts`):
  - Khởi tạo lười `AudioContext` (hỗ trợ `AudioContext` / `webkitAudioContext`), tự `resume()` theo chính sách Autoplay của trình duyệt và fallback an toàn (no-op) khi môi trường không hỗ trợ Web Audio API.
  - Tổng hợp âm thanh bằng `OscillatorNode` + `GainNode` (kèm envelope ADSR mượt):
    - `playSessionStartSound()`: Âm chuông lên tông nhẹ (2 nốt chime) khi bắt đầu phiên.
    - `playPhaseTransitionSound()`: Âm chuông dịu khi tự động chuyển giai đoạn `Tập trung` → `Thư giãn` (chế độ `BOTH`).
    - `playSessionEndSound()`: Âm chuông ngân êm (hợp âm 3 nốt / harmonic bell) khi hoàn thành phiên (kèm biến thể ngắn nhẹ khi kết thúc sớm).
    - `startWheelSpinSound({ durationMs, totalRotationDeg, segmentCount })`: Chuỗi tiếng *tick* giảm tốc dần khớp đường cong `cubic-bezier(0.16, 1, 0.3, 1)` trong `4000ms` (mặc định), trả về handle `stop()` để huỷ tức thì.
    - `playWheelWinSound()` & `playWheelLoseSound()`: Âm fanfare vui khi trúng `Thắng lớn` / nhận thưởng Vòng 2, và âm trầm ngắn khi vào `Xung`.
  - Cung cấp `stopAllSounds()` để dừng ngay lập tức mọi âm thanh / chuỗi *tick* đang phát.
- [x] Quản lý trạng thái Tắt/Mở âm thanh toàn cục (`src/components/SoundProvider.tsx`, `src/hooks/useSound.ts`, `src/app/layout.tsx`, `src/components/Navbar.tsx`):
  - Lưu trạng thái `soundEnabled` (mặc định `true`) vào `localStorage` (`focus_app_sound_enabled_v1`), an toàn với SSR/hydration và trường hợp trình duyệt chặn storage.
  - Cung cấp `SoundProvider` bọc ứng dụng trong `src/app/layout.tsx` và hook `useSound()` (`soundEnabled`, `toggleSound`, `setSoundEnabled`, các hàm phát âm tự kiểm tra cờ `soundEnabled`, tự động gọi `stopAllSounds()` khi chuyển sang tắt tiếng).
  - Thêm nút **Bật/Tắt âm thanh** (icon `Volume2` / `VolumeX` từ `lucide-react`, có `aria-pressed` & `aria-label`) ngay trên `src/components/Navbar.tsx`.
- [x] Tích hợp âm thanh vào Trang Bộ đếm ngược (`/timer` — `src/hooks/useTimerSession.ts`):
  - Phát âm bắt đầu khi nhấn **Bắt đầu** (`startSession`).
  - Phát âm chuyển giai đoạn khi chuyển `Tập trung` → `Thư giãn`.
  - Phát âm kết thúc khi hoàn thành phiên (`finalizeCompleted`) và khi kết thúc sớm (`endSessionEarly`).
  - Không phát âm khi reload trang khôi phục bản ghi interrupt cũ từ `localStorage`.
- [x] Tích hợp âm thanh vào Trang 2 Vòng quay (`/wheel` — `src/components/wheel/WheelPageClient.tsx`):
  - Phát chuỗi tiếng *tick* giảm tốc khi quay Vòng 1 (`handleSpinPrimary`) và Vòng 2 (`handleSpinSecondary`), khớp `DEFAULT_SPIN_DURATION_MS` (`4000ms`) và số lát cắt hiển thị (`expandWheelSegments`).
  - Dừng chuỗi *tick* và phát âm kết quả khi dừng: `Thắng lớn` / phần thưởng Vòng 2 → `playWheelWinSound()`, `Xung` → `playWheelLoseSound()`.
  - Dọn dẹp dừng âm khi component unmount, khi quay lại Vòng 1 trong lúc Vòng 2 đang quay, hoặc khi tắt tiếng giữa chừng.
- [x] **Test Phần 9**:
  - `src/lib/__tests__/sound.test.ts`: Unit test mock `AudioContext` kiểm tra lazy init, `resume()`, phát đủ các loại âm thanh (start, phase transition, end, wheel tick giảm tốc, win, lose), `stop()`/`stopAllSounds()`, và fallback khi không có Web Audio API.
  - `src/components/__tests__/Navbar.test.tsx`: Test nút bật/tắt âm thanh, cập nhật `aria-pressed`, lưu và khôi phục trạng thái từ `localStorage`.
  - `src/components/timer/__tests__/TimerPage.test.tsx`: Test gọi đúng âm thanh khi bắt đầu, chuyển giai đoạn, hoàn thành / kết thúc sớm và im lặng khi đã tắt âm.
  - `src/components/wheel/__tests__/WheelPage.test.tsx`: Test phát âm quay & âm kết quả cho cả 2 vòng quay, dừng âm khi unmount hoặc tắt tiếng.
  - Xác nhận `npm run typecheck`, `npm test` và `npm run build` đều pass.

> ✅ Kết quả kiểm thử Phần 9: `npm run typecheck` (passed), `npm test` (14/14 files, 73/73 passed — bao gồm 7/7 trong `sound.test.ts`, 6/6 trong `Navbar.test.tsx`, 10/10 trong `TimerPage.test.tsx`, 7/7 trong `WheelPage.test.tsx`), `npm run build` (passed — Next.js 15.5.31, `/timer` 10.1 kB / 115 kB, `/wheel` 6.54 kB / 112 kB, `/stats` 114 kB / 221 kB).

---

### [x] Phần 10: Nâng cấp âm thanh phiên đa tầng (5s / 10s) & Thanh chỉnh âm lượng trên Navbar
**Mục tiêu**: Tái tạo toàn bộ âm thanh bắt đầu/chuyển giai đoạn/kết thúc phiên trên nền kiến trúc **Web Audio API thuần** hiện có (`src/lib/sound.ts`, `src/components/SoundProvider.tsx`, `src/hooks/useSound.ts`, `src/components/Navbar.tsx`, `src/hooks/useTimerSession.ts`) — không thêm thư viện ngoài, không cần file âm thanh tĩnh — với giai điệu đa tầng rõ ràng đúng thời lượng **5 giây / 10 giây** theo từng chế độ phiên, đồng thời bổ sung **thanh kéo thả âm lượng ngang** ẩn gọn sau nút âm thanh trên `Navbar`.

- **Ma trận thời lượng & thiết kế âm sắc**:
  - `BOTH` (Cả tập trung & thư giãn): Bắt đầu Tập trung = **`5s`** (giai điệu khởi động năng lượng), Kết thúc Tập trung / Bắt đầu Thư giãn = **`10s`** (2 chặng: `0–5s` chuông chúc mừng hoàn thành Tập trung + `5–10s` chuyển hòa âm mở đầu Thư giãn), Kết thúc Thư giãn = **`5s`** (chuỗi chuông ấm áp sáng rõ), Kết thúc sớm = gọn nhẹ (`1.2s`).
  - `FOCUS_ONLY` (Chỉ tập trung): Bắt đầu Tập trung = **`5s`**, Kết thúc Tập trung = **`10s`** (2 hồi chuông chúc mừng + hợp âm kết thúc ngân vang), Kết thúc sớm = gọn nhẹ (`1.2s`).
  - `RELAX_ONLY` (Chỉ thư giãn): Bắt đầu Thư giãn = **`5s`** (pad ấm Cmaj9 + chuông gió arpeggio), Kết thúc Thư giãn = **`10s`** (chuông đánh thức tăng dần độ sáng), Kết thúc sớm = gọn nhẹ (`1.2s`).
- [x] Nâng cấp Sound Engine (`src/lib/sound.ts`):
  - Thêm `masterGain` (`GainNode` duy nhất nối ra `ctx.destination`) điều chỉnh âm lượng real-time (`setTargetAtTime`) cho cả âm phiên lẫn 2 vòng quay.
  - Lưu trữ mức âm lượng (`0..100`, mặc định `80`) qua `localStorage` (`focus_app_sound_volume_v1`) với `clampSoundVolume`, `readSoundVolumeFromStorage`, `writeSoundVolumeToStorage`, `setMasterVolume`, `getMasterVolume`.
  - Tách riêng nhóm stopper `sessionStoppers` / `effectStoppers` và thêm `stopSessionSounds()` để chống chồng âm khi phát cue phiên mới lúc cue cũ chưa chạy hết.
  - Mở rộng bộ tổng hợp âm đa tầng (`scheduleTone` hỗ trợ `lowpassHz` qua `BiquadFilterNode` kèm fallback, `scheduleBellNote`, `scheduleWarmPad`), cập nhật `playSessionStartSound(mode)`, `playPhaseTransitionSound()`, `playSessionEndSound(mode, variant)` đúng thời lượng `5s` / `10s` / `1.2s`.
- [x] Mở rộng `SoundProvider` (`src/components/SoundProvider.tsx`) & tích hợp `useSound`:
  - Bổ sung state `volume` (`0..100`), `setVolume(next)`, đồng bộ `localStorage`, tự bật âm khi kéo `> 0` và tắt tiếng khi kéo về `0`, giữ nguyên mức âm lượng cũ khi bật/tắt nhanh qua `toggleSound()`.
  - Cập nhật chữ ký `playSessionStart(mode)` và `playSessionEnd(mode, variant)` trong `UseSoundReturn`.
- [x] Cập nhật `Navbar` (`src/components/Navbar.tsx`):
  - Thanh kéo thả âm lượng ngang (`<input type="range" min={0} max={100} />`) **ẩn mặc định** sau nút Âm thanh (icon tự đổi `VolumeX` / `Volume1` / `Volume2`).
  - Khi bấm nút Âm thanh → mở/đóng popover chứa thanh kéo thả ngang, nhãn `%` và nút Bật/Tắt nhanh; tự đóng khi bấm lại nút, click ra ngoài hoặc nhấn `Escape`.
- [x] Tích hợp truyền `mode` trong `src/hooks/useTimerSession.ts`:
  - `startSession`: `soundRef.current.playSessionStart(mode)`.
  - `finalizeCompleted`: `soundRef.current.playSessionEnd(finalState.mode, "completed")`.
  - `endSessionEarly`: `soundRef.current.playSessionEnd(liveState.mode, "early")`.
- [x] **Test Phần 10**:
  - `src/lib/__tests__/sound.test.ts`: Kiểm tra chính xác thời lượng `5s` / `10s` / `1.2s` cho từng chế độ, chống chồng âm, `masterGain` real-time và đọc/ghi/clamp `localStorage`.
  - `src/components/__tests__/Navbar.test.tsx`: Kiểm tra popover ẩn mặc định, mở/đóng (toggle, click ngoài, `Escape`), kéo thả thanh trượt âm lượng, tự bật/tắt khi kéo qua `0`, nút tắt/bật nhanh và khôi phục từ `localStorage`.
  - `src/components/timer/__tests__/TimerPage.test.tsx`: Kiểm tra truyền đúng `mode` (`BOTH`, `FOCUS_ONLY`, `RELAX_ONLY`) và chặn âm khi tắt tiếng / kéo về `0` qua popover mới.
  - `src/components/wheel/__tests__/WheelPage.test.tsx`: Cập nhật luồng bấm mở popover âm thanh trước khi tắt/bật tiếng.
  - Xác nhận `npm run typecheck`, `npm test` và `npm run build` đều pass.

> ✅ Kết quả kiểm thử Phần 10: `npm run typecheck` (passed), `npm test` (14/14 files, 80/80 passed — bao gồm 13/13 trong `sound.test.ts`, 7/7 trong `Navbar.test.tsx`, 10/10 trong `TimerPage.test.tsx`, 7/7 trong `WheelPage.test.tsx`), `npm run build` (passed — Next.js 15.5.31, `/timer` 10.9 kB / 117 kB, `/wheel` 7.3 kB / 114 kB, `/stats` 114 kB / 221 kB).

---

### [x] Phần 11: Nâng cấp logic tạo & lưu trữ nhiều phiên (trộn chế độ, sao chép phiên cùng loại, kéo thả thứ tự)
**Mục tiêu**: Cho phép người dùng tạo nhiều phiên ngay trong 1 lần thiết lập (trộn tự do `FOCUS_ONLY`, `RELAX_ONLY`, `BOTH`), thiết lập thời gian độc lập từng phiên kèm nút **`OK`** xác nhận và ô tích sao chép thời gian từ phiên cùng loại đã xác nhận gần nhất ở phía trên, thay đổi thứ tự khởi chạy bằng kéo thả danh sách dọc (HTML5 Drag & Drop + nút Lên/Xuống hỗ trợ truy cập), và chỉ ghi bản ghi `FocusSession` vào DB khi từng phiên bắt đầu chạy (gắn chung `batchId`, `batchOrder`, `batchSize`).

- **Quyết định thiết kế đã chốt**:
  1. Chiến lược lưu DB khi dừng sớm / reload: chỉ gọi `POST /api/sessions` khi từng phiên trong đợt bắt đầu chạy, không tạo trước bản ghi `PENDING` cho các phiên chưa chạy.
  2. Cách xác nhận thiết lập xong cho phiên phía trên: hiển thị nút **`OK`** trên thẻ phiên đang mở thiết lập. Chỉ khi bấm **`OK`** (với thời lượng hợp lệ) thì phiên đó mới được đánh dấu `isConfigured = true` để kích hoạt ô tích sao chép cho các phiên cùng loại phía dưới.
- [x] Cập nhật Database Schema & Migration offline (`prisma/schema.prisma`, `prisma/migrations/20261227000000_add_session_batch_fields/migration.sql`):
  - Bổ sung 3 trường nullable `batchId` (`batch_id`), `batchOrder` (`batch_order`), `batchSize` (`batch_size`) và index `@@index([batchId, batchOrder])` trên model `FocusSession`.
  - Chạy `npx prisma validate && npx prisma generate`.
- [x] Mở rộng Core Logic thuần (`src/lib/timer.ts`, `src/lib/stats.ts`):
  - Thêm hằng `MAX_BATCH_SESSIONS = 20`, `DEFAULT_FOCUS_MINUTES = 25`, `DEFAULT_RELAX_MINUTES = 5`.
  - Thêm types `SessionDraftItem`, `SessionQueueConfigItem`, `QueueItemRuntimeStatus`, `PreviousSameModeMatch`.
  - Thêm các hàm thuần: `parseTimerMinutesValue`, `createDefaultSessionDraft`, `validateSingleSessionDraft`, `findPreviousConfiguredSameMode`, `syncCopiedSessions`, `applyCopyFromPrevious`, `reorderSessionDrafts`, `validateSessionDrafts`, `formatSessionDurationSummary`.
  - Mở rộng `StatsSessionRecord` thêm `batchId?`, `batchOrder?`, `batchSize?`.
- [x] Cập nhật API Routes (`src/app/api/sessions/route.ts`):
  - `POST /api/sessions`: nhận thêm `batchId?`, `batchOrder?`, `batchSize?`, kiểm tra đủ bộ 3 trường và `1 <= batchOrder <= batchSize <= MAX_BATCH_SESSIONS`.
  - `GET /api/sessions`: hỗ trợ lọc tuỳ chọn `?batchId=...` (sắp xếp `batchOrder: "asc"`).
- [x] Nâng cấp `src/hooks/useTimerSession.ts`:
  - Lưu/khôi phục danh sách nháp `draftSessions` trong `localStorage` (`focus_app_session_queue_draft_v1`), giữ tương thích ngược khi chỉ có 1 phiên mặc định (`BOTH 25p/5p`).
  - Hỗ trợ nút **`OK`** (`confirmSessionConfig`), thêm/xoá phiên (`addSession`, `removeSession`), chọn thẻ mở (`selectSessionForEdit`), chỉnh chế độ/thời lượng từng phiên, bật/tắt ô tích sao chép (`toggleCopyFromPrevious`), kéo thả đổi thứ tự (`reorderSessions`).
  - Chạy chuỗi phiên tuần tự theo thứ tự danh sách (`activeQueue`, `currentQueueIndex`, `activeBatchId`), dùng `runToken` riêng cho từng lượt chạy để chống race condition giữa `POST` và `PATCH`.
  - Khi dừng sớm hoặc `pagehide`/`beforeunload`: chỉ chốt phiên hiện tại `INCOMPLETE`, không tạo bản ghi cho các phiên chưa chạy; cập nhật `PendingInterruptRecord` kèm `batchOrder?`, `batchSize?`.
- [x] Cập nhật Giao diện:
  - Tạo mới `src/components/timer/SessionDraftCard.tsx`: thẻ dọc kéo thả (HTML5 Drag & Drop với `GripVertical`, nút Lên/Xuống, nút Xoá), radio 3 chế độ, ô tích sao chép chỉ hiện khi có phiên cùng loại đã bấm **`OK`** phía trên, preset/tự chỉ định thời gian độc lập và nút **`OK`**.
  - Cập nhật `src/components/timer/TimerSettings.tsx`: tổng số phiên & tổng thời lượng dự kiến, thanh thêm phiên nhanh trộn chế độ (`+ Cả tập trung & thư giãn`, `+ Chỉ tập trung`, `+ Chỉ thư giãn`), danh sách dọc kéo thả.
  - Cập nhật `src/components/timer/TimerDisplay.tsx` & `src/components/timer/TimerPageClient.tsx`: badge `Phiên k / N`, dải tiến độ hàng đợi khi đợt có `> 1` phiên, cập nhật `document.title`.
  - Cập nhật `src/components/stats/SessionHistoryList.tsx`: hiển thị badge `Đợt · Phiên k/N` khi `batchSize > 1`.
- [x] **Test Phần 11**:
  - `src/lib/__tests__/timer.test.ts`: test `findPreviousConfiguredSameMode` (Ví dụ 1 & Ví dụ 2), `applyCopyFromPrevious`, `syncCopiedSessions`, `reorderSessionDrafts`, `validateSessionDrafts`.
  - `src/lib/__tests__/prisma-mock-db.test.ts`: cập nhật mock/DMMF assertions và kiểm tra file migration SQL mới.
  - `src/app/api/__tests__/sessions.test.ts`: test `POST` với batch hợp lệ/lỗi 400 và `GET ?batchId=...`.
  - `src/components/timer/__tests__/TimerPage.test.tsx`: giữ pass toàn bộ test cũ + test tạo nhiều phiên trộn chế độ, nút `OK`, ô tích sao chép (Ví dụ 1 & Ví dụ 2), kéo thả dọc, chạy nối tiếp / dừng sớm / `sendBeacon` giữa đợt.
  - `src/components/stats/__tests__/StatsPage.test.tsx`: test badge `Đợt · Phiên k/N`.
  - Cập nhật mock `FocusSession` trong `src/app/api/__tests__/stats.test.ts` kèm 3 trường `batchId`, `batchOrder`, `batchSize`.
  - Xác nhận `npx prisma validate`, `npx prisma generate`, `npm run typecheck`, `npm test`, `npm run build` đều pass, cập nhật kết quả vào `PLAN.md`, rồi commit & push lên `focus-web main`.

> ✅ Kết quả kiểm thử Phần 11: `npx prisma validate` (passed), `npx prisma generate` (passed — Prisma Client v6.19.3), `npm run typecheck` (passed), `npm test` (14/14 files, 92/92 passed — bao gồm 13/13 trong `timer.test.ts`, 5/5 trong `prisma-mock-db.test.ts`, 4/4 trong `sessions.test.ts`, 16/16 trong `TimerPage.test.tsx`, 4/4 trong `StatsPage.test.tsx`), `npm run build` (passed — Next.js 15.5.31, `/timer` 16.1 kB / 122 kB, `/wheel` 7.29 kB / 114 kB, `/stats` 116 kB / 222 kB).


---

## Phần 12: Hệ thống Phân quyền (Admin/User), Xác thực Email, Chống Spam API, Quên mật khẩu & Trang Quản trị

### Yêu cầu đã chốt
1. **Phân quyền 2 role**: `ADMIN` và `USER`.
2. **Đăng nhập / Đăng ký (`USER`)**:
   - Đăng ký bằng email, dùng email viết thường làm tên đăng nhập (`username`).
   - Chỉ chấp nhận **Gmail, Outlook, Yahoo và các biến thể khu vực chính thức** (`gmail.com`, `googlemail.com`, `outlook.com`, `outlook.com.vn`, `outlook.vn`, `outlook.co.uk`, `yahoo.com`, `yahoo.com.vn`, `yahoo.vn`, `yahoo.co.uk`, `yahoo.co.jp`, `ymail.com`, ...).
   - Bắt buộc xác thực email qua liên kết gửi tới email đã đăng ký (`/verify-email?token=...`, hạn 30 phút, gửi xác thực bằng `POST` chống bot quét email làm hỏng token).
   - Chống bypass/spam API tạo nhiều tài khoản:
     - **Cloudflare Turnstile** (miễn phí, xác minh phía server qua `siteverify`).
     - **Rate-limit lưu trong PostgreSQL** (`auth_rate_limits`) cho IP và email (đăng ký, gửi lại mail, quên mật khẩu, đăng nhập).
     - **Canonical email & chặn `+` alias**: chặn plus-addressing (`+`), chuẩn hóa Gmail (bỏ dấu `.` và quy `googlemail.com` → `gmail.com`) kèm unique constraint DB.
     - **Honeypot ẩn** (`website`) + kiểm tra `Origin`.
3. **2 trang Đăng nhập / Đăng ký** (+ trang xác thực email): `/login`, `/register`, `/verify-email`.
4. **2 trang Quên mật khẩu / Đặt lại mật khẩu**: `/forgot-password`, `/reset-password?token=...` (token ngẫu nhiên lưu SHA-256 hash, dùng 1 lần, hạn 30 phút, tăng `tokenVersion` để vô hiệu hóa các JWT cũ).
5. **Tài khoản Admin**: dùng chung giao diện đăng nhập `/login`, seed tên đăng nhập `ADMIN_USERNAME` (`imnothung`) và mật khẩu từ biến môi trường `ADMIN_PASSWORD` (không hardcode mật khẩu thật hay API key vào Git).
6. **Phân quyền & Giao diện Admin (`/admin`)**:
   - Admin **không có** trang `/timer`, `/wheel`, `/stats` cá nhân (tự động điều hướng sang `/admin`).
   - Xem danh sách user: tên tài khoản user, tổng số phiên, phiên đã hoàn thành, phiên chưa hoàn thành, tỷ lệ hoàn thành %, và **3 mục số phút**: Tổng cả Tập trung + Thư giãn, Chỉ tập trung, Chỉ thư giãn.
   - **Biểu đồ phần trăm** thống kê số user có tỷ lệ hoàn thành **≥ 80%**, **< 80%**, và **Chưa có phiên**.
   - **Bảng xếp hạng Top 10 user** có tổng thời gian cao nhất (chuyển đổi được theo cả 3 mục: Tổng Tập trung + Thư giãn, Chỉ tập trung, Chỉ thư giãn).
7. **Client User (Guest) & User đã đăng nhập**:
   - Guest (chưa đăng nhập) vẫn sử dụng được `/timer` và `/wheel` phía trình duyệt nhưng **không lưu** `FocusSession` hay `WheelOption` vào database (lựa chọn vòng quay guest lưu tạm trong `localStorage`).
   - Tài khoản `USER` đã đăng nhập được lưu `FocusSession` theo `userId` để xem `/stats` cá nhân và phục vụ thống kê cho Admin ở `/admin`.
   - `WheelOption` được cô lập theo `userId` (`@@unique([userId, label])`), tự tạo 3 lựa chọn mặc định riêng cho từng user.
8. **Gửi email miễn phí luân phiên & failover**:
   - Hỗ trợ đồng thời **Resend HTTP API** (miễn phí) và **Gmail SMTP App Password** (miễn phí, qua `nodemailer`).
   - Khi cấu hình cả hai, tự động **luân phiên round-robin** (`resend` ↔ `smtp`) và **failover** sang provider còn lại nếu provider được chọn gặp lỗi.

### Cấu trúc Database mới
- Enum `UserRole`: `ADMIN`, `USER`
- Enum `AuthTokenType`: `EMAIL_VERIFY`, `PASSWORD_RESET`
- Model `User` (`users`): `id`, `username` (unique), `email` (unique, nullable), `canonicalEmail` (unique, nullable), `passwordHash` (`scrypt`), `role`, `emailVerifiedAt`, `tokenVersion`, `createdAt`, `updatedAt`.
- Model `AuthToken` (`auth_tokens`): `id`, `userId`, `type`, `tokenHash` (unique), `expiresAt`, `usedAt`, `createdAt`.
- Model `AuthRateLimit` (`auth_rate_limits`): `key` (PK), `count`, `windowStart`, `expiresAt`, `updatedAt`.
- `FocusSession`: bổ sung `userId` (nullable FK → `users`, `onDelete: Cascade`), index `[userId, startedAt]`, `[userId, status]`.
- `WheelOption`: bỏ `@unique` toàn cục trên `label`, bổ sung `userId` (nullable FK → `users`, `onDelete: Cascade`), thêm `@@unique([userId, label])` và index `[userId]`.

### Danh sách API Routes
- `POST /api/auth/register`
- `POST /api/auth/verify-email`
- `POST /api/auth/resend-verification`
- `POST /api/auth/login`
- `POST /api/auth/logout`
- `GET /api/auth/me`
- `POST /api/auth/forgot-password`
- `GET /api/auth/reset-password` & `POST /api/auth/reset-password`
- `GET /api/admin/overview` (chỉ `ADMIN`)
- Cập nhật cô lập theo `userId` (chỉ `USER`): `/api/sessions`, `/api/sessions/[id]`, `/api/sessions/[id]/interrupt`, `/api/stats`, `/api/wheel-options`, `/api/wheel-options/[id]`.

### Bảo mật KEY & `.gitignore`
- Cập nhật `.gitignore` chặn `.env`, `.env.*` (giữ `!.env.example`), `*.pem`, `*.key`, `*.p12`, `*.crt`.
- Mọi key/secret chỉ lưu trong `.env` (local) hoặc Environment Variables trên Render (`sync: false` trong `render.yaml`).

### Checklist các bước thủ công trước khi commit & push
- [ ] Tạo file `.env` từ `.env.example` và điền: `DATABASE_URL`, `APP_URL`, `AUTH_JWT_SECRET` (ngẫu nhiên ≥ 32 ký tự), `ADMIN_USERNAME="imnothung"`, `ADMIN_PASSWORD` (mật khẩu admin bạn chọn).
- [ ] Tạo tài khoản Resend miễn phí và điền `RESEND_API_KEY`, `RESEND_FROM`.
- [ ] Tạo Gmail App Password (2FA) và điền `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`.
- [ ] Tạo site key & secret key Cloudflare Turnstile (miễn phí) và điền `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY`.
- [ ] Chạy `npx prisma migrate deploy && npx prisma db seed` trên database local.
- [ ] Cấu hình đầy đủ các biến môi trường tương ứng trên Render Dashboard trước khi deploy production.
- [ ] Xác nhận đã hoàn tất các bước thủ công để tiến hành `git commit` và `git push`.

### Trạng thái triển khai & kiểm thử
- [x] Bước 1: Ghi kế hoạch vào `PLAN.md`, cập nhật `.gitignore`, `.env.example`, `render.yaml`, cài `jose`, `nodemailer`, `@types/nodemailer`
- [x] Bước 2: Cập nhật `prisma/schema.prisma`, tạo migration SQL offline (`prisma/migrations/20261227120000_add_auth_and_roles/migration.sql`), cập nhật `prisma/seed-utils.ts` & `prisma/seed.ts`
- [x] Bước 3: Thư viện lõi (`password`, `email-policy`, `jwt`, `tokens`, `auth`, `rate-limit`, `bot-protection`, `mailer`, `admin-stats`)
- [x] Bước 4: API routes Auth, Admin overview và cô lập API sessions/stats/wheel-options
- [x] Bước 5: `middleware.ts`, `AuthProvider`, `useAuth`, `Navbar` theo role và chế độ Guest
- [x] Bước 6: Giao diện `/login`, `/register`, `/verify-email`, `/forgot-password`, `/reset-password`, `/admin`
- [x] Bước 7: Cập nhật & bổ sung full test suite, chạy `prisma validate`, `prisma generate`, `typecheck`, `test`, `build`

> ✅ Kết quả kiểm thử Phần 12: `npx prisma validate` (passed), `npx prisma generate` (passed — Prisma Client v6.19.3), `npm run typecheck` (passed), `npm test` (23/23 files, 125/125 passed), `npm run build` (passed — Next.js 15.5.31, Middleware 39.6 kB, 25/25 routes compiled cleanly; có 2 cảnh báo không chặn từ module `deflate.js` không dùng tới của `jose`).
> ✅ Cập nhật triển khai Render Blueprints: `getAppBaseUrl()` và `verifyOrigin()` tự động hỗ trợ biến `RENDER_EXTERNAL_URL` (cùng header proxy `x-forwarded-proto` / `x-forwarded-host`), đã bỏ `APP_URL` và `EMAIL_FROM` khỏi `render.yaml` để không cần nhập biến thừa trên Blueprints.


### Phần 12.1: Fix Bug Turnstile Runtime, Chuẩn hóa Env & Render Blueprint
- **Nguyên nhân gốc đã xác định**:
  1. Service `focus-app` trên Render hiện chỉ có 3 biến môi trường (`DATABASE_URL`, `NODE_ENV`, `NODE_VERSION`); 13 biến mới (`sync: false`) chưa được thiết lập trên Render Dashboard nên build log in `Skipping admin account seed: ADMIN_PASSWORD environment variable is not set.` và `/api/auth/register` trả `403 Forbidden` (`"Hệ thống chưa cấu hình khóa xác minh chống bot (Turnstile)"`).
  2. `TurnstileWidget` đọc trực tiếp `process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY` ở Client Component (bị đóng cứng lúc build, không nhận giá trị runtime khi cập nhật env), và chưa hiển thị cảnh báo/nút thử lại nếu Cloudflare báo lỗi tải script hoặc sai domain.
  3. Chưa tự loại bỏ dấu ngoặc kép/đơn bao ngoài nếu copy giá trị từ `.env` dán vào Render Dashboard.
- **Kế hoạch khắc phục (Phần A — Code)**:
  - [x] Tạo `src/lib/env.ts` (Edge-safe) với `stripOuterQuotes()` và `readCleanEnv()`, áp dụng cho `bot-protection.ts`, `jwt.ts`, `tokens.ts`, `mailer.ts`, và `prisma/seed.ts`.
  - [x] Thêm `getTurnstileSiteKey()` trong `bot-protection.ts` và truyền `turnstileSiteKey` runtime từ Server Components (`/register`, `/login`, `/forgot-password` với `dynamic = "force-dynamic"`).
  - [x] Nâng cấp `TurnstileWidget.tsx`: nhận prop `siteKey?: string`, bắt `expired-callback`, `error-callback`, lỗi tải `<script>`, hiển thị thông báo rõ ràng + nút thử tải lại widget.
  - [x] Tối ưu `render.yaml`: đặt `value:` sẵn cho các biến cấu hình cố định không nhạy cảm (`ADMIN_USERNAME`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`), giữ `sync: false` cho 9 biến bí mật/riêng biệt.
  - [x] Bổ sung test cho `readCleanEnv`, `getTurnstileSiteKey`, và `TurnstileWidget`; chạy `typecheck`, `test`, `build`, cập nhật kết quả và commit/push.

> ✅ Kết quả kiểm thử Phần 12.1: `npm run typecheck` (passed), `npm test` (25/25 files, 133/133 passed), `npm run build` (passed — 0 warnings, Next.js 15.5.31, Middleware 39.7 kB).
- **Phần B — Cấu hình thủ công trên Cloudflare & Render**:
  - [ ] Thêm hostname `focus-app-113r.onrender.com` vào Cloudflare Turnstile widget.
  - [ ] Thêm các biến bí mật vào Render Dashboard (`focus-app` → Environment) và bấm **Manual Deploy → Clear build cache & deploy**.


### Phần 12.2: Fix Treo Gửi Email (SMTP Timeout / Render Free) & Tạo Trang Thông Báo Kiểm Tra Email (`/check-email`)
- **Nguyên nhân gốc đã xác định**:
  1. Render Free chặn toàn bộ kết nối outbound tới cổng SMTP (`25`, `465`, `587`), trong khi `sendViaSmtp()` trong `src/lib/mailer.ts` không cấu hình timeout (`nodemailer` mặc định treo tới `120s`–`600s`). Do `POST /api/auth/register` tạo `User` trong DB trước rồi `await sendVerificationEmail(...)`, request bị treo cứng khiến nút Đăng ký quay tròn mãi dù tài khoản đã xuất hiện trên trang Admin (`Chưa xác thực email`).
  2. `fetch` gọi Resend API trong `mailer.ts` và `fetch` ở client (`RegisterForm.tsx`) đều chưa có timeout.
  3. Khi gửi mail thất bại (`502`) sau khi tạo user, API chưa trả kèm `code` / `email` nên UI không hiển thị nút gửi lại mail xác thực.
  4. Màn hình *"Kiểm tra hộp thư của bạn"* hiện chỉ là state nội bộ trong `/register`, chưa có route `/check-email` độc lập (dễ mất trạng thái khi reload).
- **Quyết định đã chốt**: Triển khai cả Phần A (Hướng 2: dùng **Resend HTTP API** trên Render, giữ SMTP có timeout cho môi trường hỗ trợ SMTP) và Phần B (tạo trang `/check-email` riêng).
- **Kế hoạch triển khai**:
  - [x] **Phần A — Mailer Timeout, Hỗ trợ Render Free & Chuẩn hoá API Register**:
    - [x] `src/lib/mailer.ts`: thêm các hằng timeout (`RESEND_TIMEOUT_MS = 10_000`, `SMTP_CONNECTION_TIMEOUT_MS = 8_000`, `SMTP_GREETING_TIMEOUT_MS = 8_000`, `SMTP_SOCKET_TIMEOUT_MS = 10_000`), dùng `AbortController` cho `fetch` Resend, thêm cờ `SMTP_ENABLED` và tự bỏ qua SMTP khi `RENDER=true` và đã có `RESEND_API_KEY`, log lỗi rõ theo từng provider.
    - [x] `src/app/api/auth/register/route.ts`: trả status `502` kèm `code: "EMAIL_SEND_FAILED"` và `email` khi gửi mail lỗi sau khi tạo user.
    - [x] `render.yaml` & `.env.example`: bổ sung `SMTP_ENABLED` (`value: "false"` trên `render.yaml`, `"true"` kèm ghi chú trên `.env.example`), giữ nguyên toàn bộ các key hiện có.
  - [x] **Phần B — Tạo trang `/check-email`, cập nhật `RegisterForm` & `middleware.ts`**:
    - [x] Tạo `src/components/auth/CheckEmailClient.tsx` hỗ trợ 4 trạng thái (`sent`, `failed`, `pending`, truy cập trực tiếp không có `email`), tích hợp `TurnstileWidget`, đếm ngược 60s, `AbortController` timeout 20s cho `/api/auth/resend-verification`.
    - [x] Tạo `src/app/check-email/page.tsx` (`dynamic = "force-dynamic"`, truyền `turnstileSiteKey` runtime).
    - [x] Cập nhật `src/components/auth/RegisterForm.tsx`: thêm timeout 20s cho `/api/auth/register`, điều hướng sang `/check-email?email=...&status=sent|failed`, hiển thị link sang `/check-email?...&status=pending` khi `EMAIL_NOT_VERIFIED`, loại bỏ UI kiểm tra mail nội bộ trùng lặp.
    - [x] Cập nhật `src/middleware.ts`: thêm `"/check-email"` vào `AUTH_ENTRY_PATHS` và `config.matcher`.
  - [x] **Kiểm thử & Hoàn tất**:
    - [x] Bổ sung tests trong `src/lib/__tests__/mailer.test.ts`, `src/app/api/__tests__/auth.test.ts`, `src/components/auth/__tests__/AuthPages.test.tsx`.
    - [x] Chạy `npm run typecheck`, `npm test`, `npm run build`, ghi nhận kết quả vào `PLAN.md`, rồi commit và push lên `focus-web main`.

> ✅ Kết quả kiểm thử Phần 12.2: `npm run typecheck` (passed), `npm test` (25/25 files, 142/142 passed — bao gồm 5/5 trong `mailer.test.ts`, 6/6 trong `auth.test.ts`, 10/10 trong `AuthPages.test.tsx`, 3/3 trong `deployment-config.test.ts`), `npm run build` (passed — Next.js 15.5.31, route `/check-email` 5.01 kB / 112 kB, Middleware 39.5 kB).
- **Lưu ý thủ công trên Render Dashboard**:
  - Đảm bảo đã cấu hình `RESEND_API_KEY` và `RESEND_FROM` (sử dụng domain đã xác minh trên Resend nếu cần gửi tới mọi email), cùng `SMTP_ENABLED=false` (hoặc xoá `SMTP_USER` / `SMTP_PASS`).


### Phần 12.3: Loại bỏ hoàn toàn Resend, Chuyển sang Gmail REST API (OAuth2 HTTPS 443) & Fix Bugs Gửi Email (`502 Bad Gateway`)
- **Bối cảnh & Nguyên nhân gốc đã xác định**:
  1. Môi trường gặp lỗi: **Render production** (`POST /api/auth/resend-verification` trả `502 Bad Gateway`).
  2. Mã `502` được các API route (`resend-verification`, `register`, `forgot-password`) chủ động trả về khi `sendVerificationEmail()` / `sendPasswordResetEmail()` ném exception.
  3. Render Free chặn cổng SMTP (`25/465/587`) nên SMTP bị tắt mặc định (`SMTP_ENABLED="false"`). Khi chỉ còn Resend trên production (dù test chung 1 địa chỉ email), bất kỳ sai lệch cấu hình nào của Resend trên Render đều không có provider HTTPS dự phòng và trả thẳng `502`. Đồng thời `onboarding@resend.dev` bị Resend giới hạn sandbox khi gửi tới người dùng khác nếu không có tên miền riêng.
  4. Lỗi logic đi kèm: `resend-verification` và `forgot-password` huỷ toàn bộ token cũ và trừ oan `emailCooldown`/`emailHourly` **trước** khi gửi email; khi gửi lỗi `502`, người dùng mất link cũ còn hạn và bị dính `429` oan khi thử lại.
  5. `LoginForm` (nút gửi lại email xác thực) và `ForgotPasswordForm` chưa có `AbortController` timeout 20s; các form có Turnstile chưa kiểm tra sớm `turnstileToken` rỗng phía client.
- **Quyết định đã chốt**:
  1. Loại bỏ hoàn toàn dịch vụ Resend khỏi dự án (giữ nguyên các định danh nghiệp vụ gửi lại mail như `/api/auth/resend-verification`, `isResending`, `resendCooldown`).
  2. Tích hợp provider **Gmail REST API (OAuth2 qua HTTPS cổng 443)** thuần `fetch` (zero-dependency, chạy được trên Render Free, gửi tới mọi Gmail/Outlook/Yahoo không cần mua tên miền riêng, đạt chuẩn SPF/DKIM/DMARC).
  3. Gộp toàn bộ các bản sửa lỗi logic đi kèm (rollback token mới & rate-limit email khi `502`, phân loại lỗi `MailDeliveryError`, đồng bộ timeout 20s & kiểm tra Turnstile phía client).
- **Kế hoạch triển khai**:
  - [x] **Bước 1 — Mailer (`src/lib/mailer.ts`)**: Xoá toàn bộ mã nguồn Resend (`RESEND_TIMEOUT_MS`, `sendViaResend`, `RESEND_API_KEY`, `RESEND_FROM`, `api.resend.com`, `onboarding@resend.dev`); bổ sung `MailDeliveryError` & `getMailErrorCode`; tích hợp `gmail-api` (OAuth2 access token cache + auto-refresh 1 lần khi `401`, RFC 2822 MIME `multipart/alternative` UTF-8 + RFC 2047 subject/from + base64url, timeout `10_000ms`, chống header injection); giữ `smtp` cho local/VPS hỗ trợ SMTP kèm round-robin & failover.
  - [x] **Bước 2 — Token & Rate-limit Rollback (`src/lib/rate-limit.ts`, `resend-verification`, `forgot-password`, `register`)**: Thêm `releaseRateLimit(key)`; chỉ vô hiệu hoá token cũ sau khi gửi email thành công; khi gửi thất bại `502` thì xoá token mới vừa tạo, hoàn lại `emailCooldown`/`emailHourly` (giữ `ipLimit`), và trả kèm `code: "EMAIL_SEND_FAILED"` + `mailErrorCode`.
  - [x] **Bước 3 — Client Timeout & Turnstile (`LoginForm`, `ForgotPasswordForm`, `CheckEmailClient`, `RegisterForm`)**: Bổ sung `AbortController` timeout 20s cho `LoginForm` (resend) & `ForgotPasswordForm`, và kiểm tra sớm `turnstileSiteKey && !turnstileToken` trước khi gửi ở cả 4 component.
  - [x] **Bước 4 — Cấu hình Deploy (`render.yaml`, `.env.example`)**: Xoá `RESEND_API_KEY`, `RESEND_FROM`; bổ sung `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, `GMAIL_REFRESH_TOKEN`, `GMAIL_FROM` (`sync: false` trong `render.yaml`, giữ `SMTP_ENABLED="false"`).
  - [x] **Bước 5 — Tests & Xác minh**: Cập nhật/bổ sung tests trong `src/lib/__tests__/mailer.test.ts`, `src/app/api/__tests__/auth.test.ts`, `src/components/auth/__tests__/AuthPages.test.tsx`, `src/lib/__tests__/deployment-config.test.ts`; quét sạch tham chiếu dịch vụ Resend; chạy `npx prisma validate`, `npm run typecheck`, `npm test`, `npm run build`.

> ✅ Kết quả kiểm thử Phần 12.3: Quét mã nguồn không còn tham chiếu tới dịch vụ Resend (`RESEND_API_KEY`, `RESEND_FROM`, `api.resend.com`, `onboarding@resend.dev`, `sendViaResend`, provider `"resend"`); `npx prisma validate` (passed), `npm run typecheck` (passed), `npm test` (25/25 files, 149/149 passed — bao gồm 8/8 trong `mailer.test.ts`, 8/8 trong `auth.test.ts`, 12/12 trong `AuthPages.test.tsx`, 3/3 trong `deployment-config.test.ts`), `npm run build` (passed — 0 warnings, Next.js 15.5.31, Middleware 39.5 kB, 22/22 routes compiled cleanly).

- **Checklist thao tác thủ công sau khi hoàn tất code**:
  - [x] Tạo/chọn Project trên Google Cloud Console và bật **Gmail API**.
  - [x] Cấu hình **OAuth consent screen** (External, scope `https://www.googleapis.com/auth/gmail.send`) và **Publish App sang In production** (tránh refresh token hết hạn sau 7 ngày).
  - [x] Tạo **OAuth client ID (Web application)** với Authorized redirect URI `https://developers.google.com/oauthplayground` → lấy `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`.
  - [x] Lấy `GMAIL_REFRESH_TOKEN` qua **Google OAuth 2.0 Playground** (dùng OAuth credentials riêng vừa tạo).
  - [x] Cập nhật Render Dashboard & `.env` local: xoá `RESEND_API_KEY`, `RESEND_FROM`; thêm `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, `GMAIL_REFRESH_TOKEN`, `GMAIL_FROM`; giữ `SMTP_ENABLED="false"` trên Render; deploy lại service.
