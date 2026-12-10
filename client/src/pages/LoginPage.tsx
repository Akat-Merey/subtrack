import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext.tsx";
import { Button, ErrorNotice, Field } from "../components/ui.tsx";
import { PunchStrip } from "../components/PassMeter.tsx";
import { useState } from "react";
import { t } from "../i18n/index.ts";
import { LanguageSwitch } from "../i18n/LanguageSwitch.tsx";

const schema = z.object({
  email: z.string().trim().email("Enter a valid email."),
  password: z.string().min(1, "Enter your password."),
});
type Form = z.infer<typeof schema>;

const DEMO = [
  { email: "owner@subtrack.kz", role: "Owner" },
  { email: "admin@subtrack.kz", role: "Administrator" },
  { email: "arman@subtrack.kz", role: "Teacher" },
];

export function LoginPage() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [error, setError] = useState<unknown>(null);
  const { register, handleSubmit, setValue, formState } = useForm<Form>({ resolver: zodResolver(schema) });

  if (user) return <Navigate to="/" replace />;

  const onSubmit = handleSubmit(async (values) => {
    setError(null);
    try {
      await login(values.email, values.password);
      const from = (location.state as { from?: string } | null)?.from;
      navigate(from && from !== "/login" ? from : "/", { replace: true });
    } catch (e) {
      setError(e);
    }
  });

  return (
    <div className="grid min-h-screen md:grid-cols-[1fr_1.1fr]">
      <section className="hidden flex-col justify-between bg-ink p-12 text-white md:flex">
        <span className="font-display text-lg font-medium">{t("SubTrack")}</span>
        <div className="flex flex-col gap-6">
          <PunchStrip total={8} used={5} size={26} gap={6} />
          <p className="m-0 max-w-sm font-display text-[26px] leading-9 font-medium">{t("Every visit counted. Every pass on time.")}</p>
          <p className="m-0 max-w-sm text-sm text-nav">{t("Passes, check-in and teacher pay for a small dance studio.")}</p>
        </div>
        <span className="text-xs text-nav">{t("Capstone MVP · Nazarbayev University")}</span>
      </section>

      <section className="flex items-center justify-center p-6">
        <form onSubmit={onSubmit} noValidate className="flex w-full max-w-[380px] flex-col gap-4">
          <div className="flex items-center justify-between gap-3">
            <h1 className="m-0 font-display text-2xl font-medium">{t("Log in")}</h1>
            <LanguageSwitch />
          </div>
          <ErrorNotice error={error} />
          <Field label={t("Email")} error={formState.errors.email?.message}>
            {(id, d) => <input id={id} aria-describedby={d} type="email" autoComplete="username" className="control" aria-invalid={!!formState.errors.email} {...register("email")} />}
          </Field>
          <Field label={t("Password")} error={formState.errors.password?.message}>
            {(id, d) => <input id={id} aria-describedby={d} type="password" autoComplete="current-password" className="control" aria-invalid={!!formState.errors.password} {...register("password")} />}
          </Field>
          <Button type="submit" variant="primary" size="lg" full disabled={formState.isSubmitting}>
            {formState.isSubmitting ? t("Logging in…") : t("Log in")}
          </Button>

          <div className="mt-4 flex flex-col gap-2 rounded border border-rule bg-paper p-4 text-[13px]">
            <strong>{t("Demo accounts")}</strong>
            <span className="text-muted">{t("Password for all: subtrack123")}</span>
            <div className="flex flex-wrap gap-2">
              {DEMO.map((d) => (
                <button
                  key={d.email}
                  type="button"
                  className="cursor-pointer rounded border border-field bg-paper px-2.5 py-1.5 text-[13px] hover:bg-hover"
                  onClick={() => {
                    setValue("email", d.email);
                    setValue("password", "subtrack123");
                  }}
                >
                  {t(d.role)}
                </button>
              ))}
            </div>
          </div>
          <Link to="/my/login" className="text-center text-sm text-muted">
            {t("A studio client? Open the client app")}
          </Link>
        </form>
      </section>
    </div>
  );
}
