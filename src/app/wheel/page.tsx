import { WheelPageClient } from "@/components/wheel/WheelPageClient";

export default function WheelPage() {
  return (
    <section className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
          Bộ 2 Vòng quay ngẫu nhiên
        </h1>
        <p className="text-sm text-slate-600 sm:text-base">
          Quay Vòng 1 để thử vận may (Thắng lớn / Xung). Khi vào Thắng lớn, Vòng
          quay 2 sẽ mở khoá với các phần thưởng được lưu trong cơ sở dữ liệu.
        </p>
      </div>

      <WheelPageClient />
    </section>
  );
}
