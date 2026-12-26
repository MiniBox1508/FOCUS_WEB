import { redirect } from "next/navigation";
import { TimerPageClient } from "@/components/timer/TimerPageClient";
import { getCurrentUser } from "@/lib/auth";

export default async function TimerPage() {
  const user = await getCurrentUser();
  if (user?.role === "ADMIN") {
    redirect("/admin");
  }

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
