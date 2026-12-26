import { Suspense } from "react";
import { VerifyEmailClient } from "@/components/auth/VerifyEmailClient";

export default function VerifyEmailPage() {
  return (
    <section className="py-6 sm:py-10">
      <Suspense
        fallback={
          <div className="mx-auto max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 shadow-sm">
            Đang tải trang xác thực...
          </div>
        }
      >
        <VerifyEmailClient />
      </Suspense>
    </section>
  );
}
