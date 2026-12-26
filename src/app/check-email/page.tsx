import { Suspense } from "react";
import { CheckEmailClient } from "@/components/auth/CheckEmailClient";
import { getTurnstileSiteKey } from "@/lib/bot-protection";

export const dynamic = "force-dynamic";

export default function CheckEmailPage() {
  const turnstileSiteKey = getTurnstileSiteKey();

  return (
    <section className="py-6 sm:py-10">
      <Suspense
        fallback={
          <div className="mx-auto max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 shadow-sm">
            Đang tải trang thông báo xác thực...
          </div>
        }
      >
        <CheckEmailClient turnstileSiteKey={turnstileSiteKey} />
      </Suspense>
    </section>
  );
}
