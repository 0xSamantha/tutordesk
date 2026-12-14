import type { ReactNode } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { Link, useNavigate, useParams } from "react-router";
import { z } from "zod";
import { apiFetch, ApiError } from "../lib/api";

type InviteInfo = {
  invite: {
    email: string;
    role: "parent";
    workspaceName: string;
    expiresAt: string;
  };
};

const acceptSchema = z
  .object({
    name: z.string().trim().min(1, "Enter your name."),
    password: z.string().min(10, "Use at least 10 characters."),
    confirmPassword: z.string().min(1, "Confirm your password."),
  })
  .refine((value) => value.password === value.confirmPassword, {
    path: ["confirmPassword"],
    message: "Passwords do not match.",
  });

type AcceptValues = z.infer<typeof acceptSchema>;

function InviteShell({ children }: { children: ReactNode }) {
  return (
    <>
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>
      <main id="main-content" className="auth-page">
        <section className="auth-story" aria-labelledby="invite-story-title">
          <a className="brand brand-on-dark" href="/">
            <span className="brand-mark" aria-hidden="true">
              TD
            </span>
            <span className="brand-word">
              Tutor<span>Desk</span>
            </span>
          </a>

          <div className="auth-story-copy">
            <p className="eyebrow eyebrow-light">A parent portal invitation</p>
            <h1 id="invite-story-title">See the lessons, summaries, and invoices that matter.</h1>
            <p>
              Your tutor keeps the private teaching notes. You get the shared progress updates and
              the billing details for your student.
            </p>
          </div>

          <p className="auth-fineprint">Invite-only workspace · Parent account</p>
        </section>

        <section className="auth-panel" aria-labelledby="invite-title">
          <div className="auth-form-wrap">{children}</div>
        </section>
      </main>
    </>
  );
}

export function AcceptInvitePage() {
  const { token } = useParams();
  const navigate = useNavigate();

  const invite = useQuery({
    queryKey: ["invite", token],
    queryFn: () => apiFetch<InviteInfo>(`/api/v1/invites/${token}`),
    enabled: Boolean(token),
    retry: false,
  });

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
    setError,
  } = useForm<AcceptValues>({
    resolver: zodResolver(acceptSchema),
    defaultValues: { name: "", password: "", confirmPassword: "" },
  });

  if (!token) {
    return (
      <InviteShell>
        <p className="eyebrow">Invitation</p>
        <h2 id="invite-title">This link is incomplete.</h2>
        <p className="form-intro">Ask your tutor for a new invitation.</p>
        <Link className="button button-secondary" to="/login">
          Back to sign in
        </Link>
      </InviteShell>
    );
  }

  if (invite.isLoading) {
    return (
      <main className="center-state" aria-busy="true">
        <p className="eyebrow">TutorDesk</p>
        <p>Checking your invitation…</p>
      </main>
    );
  }

  if (invite.error) {
    const code = invite.error instanceof ApiError ? invite.error.code : "INVITE_UNAVAILABLE";
    const message =
      code === "INVITE_EXPIRED"
        ? "This invitation has expired. Ask your tutor for a new one."
        : code === "INVITE_USED"
          ? "This invitation has already been used. Sign in instead."
          : "This invitation could not be found.";

    return (
      <InviteShell>
        <p className="eyebrow">Invitation</p>
        <h2 id="invite-title">We could not open this invitation.</h2>
        <p className="form-error" role="alert">
          {message}
        </p>
        <Link className="button button-secondary" to="/login">
          Back to sign in
        </Link>
      </InviteShell>
    );
  }

  async function onSubmit(values: AcceptValues) {
    try {
      await apiFetch(`/api/v1/invites/${token}/accept`, {
        method: "POST",
        body: JSON.stringify({ name: values.name, password: values.password }),
      });

      navigate(`/login?invited=1&email=${encodeURIComponent(invite.data?.invite.email ?? "")}`, {
        replace: true,
      });
    } catch (error) {
      setError("root", {
        message:
          error instanceof ApiError
            ? error.message
            : "Your account could not be created. Try again.",
      });
    }
  }

  return (
    <InviteShell>
      <p className="eyebrow">Welcome to TutorDesk</p>
      <h2 id="invite-title">Create your parent account</h2>
      <p className="form-intro">
        You were invited to <strong>{invite.data?.invite.workspaceName}</strong> as{" "}
        <strong>{invite.data?.invite.email}</strong>.
      </p>

      <form className="form-stack" onSubmit={handleSubmit(onSubmit)} noValidate>
        <div className="field">
          <label htmlFor="name">Your name</label>
          <input
            id="name"
            autoComplete="name"
            aria-invalid={Boolean(errors.name)}
            aria-describedby={errors.name ? "name-error" : undefined}
            {...register("name")}
          />
          {errors.name ? (
            <p className="field-error" id="name-error">
              {errors.name.message}
            </p>
          ) : null}
        </div>

        <div className="field">
          <label htmlFor="password">Password</label>
          <input
            id="password"
            type="password"
            autoComplete="new-password"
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

        <div className="field">
          <label htmlFor="confirmPassword">Confirm password</label>
          <input
            id="confirmPassword"
            type="password"
            autoComplete="new-password"
            aria-invalid={Boolean(errors.confirmPassword)}
            aria-describedby={errors.confirmPassword ? "confirm-password-error" : undefined}
            {...register("confirmPassword")}
          />
          {errors.confirmPassword ? (
            <p className="field-error" id="confirm-password-error">
              {errors.confirmPassword.message}
            </p>
          ) : null}
        </div>

        {errors.root?.message ? (
          <p className="form-error" role="alert">
            {errors.root.message}
          </p>
        ) : null}

        <button className="button button-primary" type="submit" disabled={isSubmitting}>
          {isSubmitting ? "Creating account…" : "Create account"}
        </button>
      </form>
    </InviteShell>
  );
}
