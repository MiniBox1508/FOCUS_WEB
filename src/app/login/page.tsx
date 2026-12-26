import { Suspense } from "react";
import { LoginForm } from "@/components/auth/LoginForm";
import { getTurnstileSiteKey } from "@/lib/bot-protection";

export const dynamic = "force-dynamic";

export default function LoginPage() {
  const turnstileSiteKey = getTurnstileSiteKey();

  return (
    <section className="py-6 sm:py-10">
      <Suspense
        fallback={
          <div className="mx-auto max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 shadow-sm">
            Đang tải trang đăng nhập...
          </div>
        }
      >
        <LoginForm turnstileSiteKey={turnstileSiteKey} />
      </Suspense>
    </section>
  );
}
