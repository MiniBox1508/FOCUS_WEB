import { RegisterForm } from "@/components/auth/RegisterForm";
import { getTurnstileSiteKey } from "@/lib/bot-protection";

export const dynamic = "force-dynamic";

export default function RegisterPage() {
  const turnstileSiteKey = getTurnstileSiteKey();

  return (
    <section className="py-6 sm:py-10">
      <RegisterForm turnstileSiteKey={turnstileSiteKey} />
    </section>
  );
}
