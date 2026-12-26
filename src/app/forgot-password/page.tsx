import { ForgotPasswordForm } from "@/components/auth/ForgotPasswordForm";
import { getTurnstileSiteKey } from "@/lib/bot-protection";

export const dynamic = "force-dynamic";

export default function ForgotPasswordPage() {
  const turnstileSiteKey = getTurnstileSiteKey();

  return (
    <section className="py-6 sm:py-10">
      <ForgotPasswordForm turnstileSiteKey={turnstileSiteKey} />
    </section>
  );
}
