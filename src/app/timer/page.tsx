import { TimerPageClient } from "@/components/timer/TimerPageClient";

export default function TimerPage() {
  return (
    <section className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
          Bộ đếm ngược Tập trung &amp; Thư giãn
        </h1>
        <p className="text-sm text-slate-600 sm:text-base">
          Cấu hình thời lượng, tạm dừng hoặc tua nhanh/lùi linh hoạt. Tiến độ luôn
          được tự động ghi nhận nếu bạn tải lại trang.
        </p>
      </div>

      <TimerPageClient />
    </section>
  );
}
