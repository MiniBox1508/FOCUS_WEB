import { redirect } from "next/navigation";
import { StatsPageClient } from "@/components/stats/StatsPageClient";
import { getCurrentUser } from "@/lib/auth";

export default async function StatsPage() {
  const user = await getCurrentUser();
  if (user?.role === "ADMIN") {
    redirect("/admin");
  }

  return (
    <section className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
          Thống kê phiên tập trung
        </h1>
        <p className="text-sm text-slate-600 sm:text-base">
          Theo dõi tổng thời gian, tỷ lệ hoàn thành và lịch sử chi tiết từng
          phiên theo Ngày, Tuần, Tháng, Năm.
        </p>
      </div>

      <StatsPageClient />
    </section>
  );
}
