import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { Navigate, useNavigate, useSearchParams } from "react-router";
import { z } from "zod";
import { authClient } from "../lib/auth-client";

const loginSchema = z.object({
  email: z.string().trim().email("Enter a valid email address."),
  password: z.string().min(1, "Enter your password."),
});

type LoginValues = z.infer<typeof loginSchema>;

export function LoginPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const session = authClient.useSession();
  const invitedEmail = searchParams.get("email") ?? "";
  const wasInvited = searchParams.get("invited") === "1";
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
    setError,
  } = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: invitedEmail, password: "" },
  });

  if (session.isPending) {
    return (
      <main className="center-state" aria-busy="true">
        <p className="eyebrow">TutorDesk</p>
        <p>Checking your session…</p>
      </main>
    );
  }

  if (session.data) {
    return <Navigate to="/" replace />;
  }

  async function onSubmit(values: LoginValues) {
    const result = await authClient.signIn.email({
      email: values.email,
      password: values.password,
      rememberMe: true,
    });

    if (result.error) {
      setError("root", {
        message: result.error.message ?? "That email and password did not match.",
      });
      return;
    }

    navigate("/", { replace: true });
  }

  return (
    <>
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>
      <main id="main-content" className="auth-page">
        <section className="auth-story" aria-labelledby="auth-story-title">
          <a className="brand brand-on-dark" href="/">
            <span className="brand-mark" aria-hidden="true">
              TD
            </span>
            <span className="brand-word">
              Tutor<span>Desk</span>
            </span>
          </a>

          <div className="auth-story-copy">
            <p className="eyebrow eyebrow-light">A calmer desk for teaching</p>
            <h1 id="auth-story-title">
              Schedules, notes, and invoices without the Sunday scramble.
            </h1>
            <p>
              TutorDesk keeps the business side of tutoring in one quiet place, so the lesson gets
              your full attention.
            </p>
          </div>

          <p className="auth-fineprint">
            Invite-only workspace · Built for a solo tutoring practice
          </p>
        </section>

        <section className="auth-panel" aria-labelledby="login-title">
          <div className="auth-form-wrap">
            <p className="eyebrow">Welcome back</p>
            <h2 id="login-title">Sign in to your desk</h2>
            <p className="form-intro">Use the account created for this workspace.</p>

            {wasInvited ? (
              <p className="form-success" role="status">
                Account created. Sign in with the password you just chose.
              </p>
            ) : null}

            <form className="form-stack" onSubmit={handleSubmit(onSubmit)} noValidate>
              <div className="field">
                <label htmlFor="email">Email</label>
                <input
                  id="email"
                  type="email"
                  autoComplete="email"
                  aria-invalid={Boolean(errors.email)}
                  aria-describedby={errors.email ? "email-error" : undefined}
                  {...register("email")}
                />
                {errors.email ? (
                  <p className="field-error" id="email-error">
                    {errors.email.message}
                  </p>
                ) : null}
              </div>

              <div className="field">
                <label htmlFor="password">Password</label>
                <input
                  id="password"
                  type="password"
                  autoComplete="current-password"
                  aria-invalid={Boolean(errors.password)}
                  aria-describedby={errors.password ? "password-error" : undefined}
                  {...register("password")}
                />
                {errors.password ? (
                  <p className="field-error" id="password-error">
                    {errors.password.message}
                  </p>
                ) : null}
              </div>

              {errors.root?.message ? (
                <p className="form-error" role="alert">
                  {errors.root.message}
                </p>
              ) : null}

              <button className="button button-primary" type="submit" disabled={isSubmitting}>
                {isSubmitting ? "Signing in…" : "Sign in"}
              </button>
            </form>

            <p className="auth-help">
              Password help arrives with the invite flow. For now, ask the workspace owner to reset
              it.
            </p>
          </div>
        </section>
      </main>
    </>
  );
}
