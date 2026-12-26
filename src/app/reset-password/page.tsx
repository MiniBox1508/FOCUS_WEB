import { Suspense } from "react";
import { ResetPasswordForm } from "@/components/auth/ResetPasswordForm";

export default function ResetPasswordPage() {
  return (
    <section className="py-6 sm:py-10">
      <Suspense
        fallback={
          <div className="mx-auto max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 shadow-sm">
            Đang tải trang đặt lại mật khẩu...
          </div>
        }
      >
        <ResetPasswordForm />
      </Suspense>
    </section>
  );
}
