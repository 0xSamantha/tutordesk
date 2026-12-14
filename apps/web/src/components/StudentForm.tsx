import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { z } from "zod";
import type { Student } from "../lib/types";

const studentFormSchema = z.object({
  firstName: z.string().trim().min(1, "Enter a first name.").max(80),
  lastInitial: z
    .string()
    .trim()
    .regex(/^[A-Za-z]{1,2}$/, "Use one or two letters."),
  gradeBand: z.string().trim().max(30),
  subjects: z.string().trim().max(600),
  rateDollars: z
    .string()
    .trim()
    .regex(/^\d+(?:\.\d{1,2})?$/, "Use dollars, for example 60 or 60.50."),
  privateNotes: z.string().trim().max(5000),
});

type StudentFormValues = z.infer<typeof studentFormSchema>;

export type StudentPayload = {
  firstName: string;
  lastInitial: string;
  gradeBand: string | null;
  subjects: string[];
  defaultRateCents: number;
  privateNotes: string | null;
};

function parseSubjects(value: string): string[] {
  return [
    ...new Set(
      value
        .split(",")
        .map((subject) => subject.trim())
        .filter(Boolean),
    ),
  ];
}

export function StudentForm({
  student,
  submitLabel,
  onSubmit,
  rootError,
}: {
  student?: Student;
  submitLabel: string;
  onSubmit: (payload: StudentPayload) => Promise<void>;
  rootError?: string | null;
}) {
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
    setError,
  } = useForm<StudentFormValues>({
    resolver: zodResolver(studentFormSchema),
    defaultValues: {
      firstName: student?.firstName ?? "",
      lastInitial: student?.lastInitial ?? "",
      gradeBand: student?.gradeBand ?? "",
      subjects: student?.subjects.join(", ") ?? "",
      rateDollars: student ? (student.defaultRateCents / 100).toFixed(2) : "60.00",
      privateNotes: student?.privateNotes ?? "",
    },
  });

  async function submit(values: StudentFormValues) {
    const rateCents = Math.round(Number(values.rateDollars) * 100);

    try {
      await onSubmit({
        firstName: values.firstName.trim(),
        lastInitial: values.lastInitial.trim().toUpperCase(),
        gradeBand: values.gradeBand.trim() || null,
        subjects: parseSubjects(values.subjects),
        defaultRateCents: rateCents,
        privateNotes: values.privateNotes.trim() || null,
      });
    } catch (error) {
      setError("root", {
        message: error instanceof Error ? error.message : "The student could not be saved.",
      });
    }
  }

  return (
    <form className="form-stack" onSubmit={handleSubmit(submit)} noValidate>
      <div className="inline-fields">
        <div className="field">
          <label htmlFor="firstName">First name</label>
          <input
            id="firstName"
            autoComplete="off"
            aria-invalid={Boolean(errors.firstName)}
            aria-describedby={errors.firstName ? "first-name-error" : undefined}
            {...register("firstName")}
          />
          {errors.firstName ? (
            <p className="field-error" id="first-name-error">
              {errors.firstName.message}
            </p>
          ) : null}
        </div>

        <div className="field field-small">
          <label htmlFor="lastInitial">Last initial</label>
          <input
            id="lastInitial"
            autoComplete="off"
            maxLength={2}
            aria-invalid={Boolean(errors.lastInitial)}
            aria-describedby={errors.lastInitial ? "last-initial-error" : undefined}
            {...register("lastInitial")}
          />
          {errors.lastInitial ? (
            <p className="field-error" id="last-initial-error">
              {errors.lastInitial.message}
            </p>
          ) : null}
        </div>
      </div>

      <div className="inline-fields">
        <div className="field">
          <label htmlFor="gradeBand">Grade band</label>
          <input
            id="gradeBand"
            placeholder="6-8"
            autoComplete="off"
            aria-invalid={Boolean(errors.gradeBand)}
            aria-describedby={errors.gradeBand ? "grade-band-error" : undefined}
            {...register("gradeBand")}
          />
          {errors.gradeBand ? (
            <p className="field-error" id="grade-band-error">
              {errors.gradeBand.message}
            </p>
          ) : null}
        </div>

        <div className="field field-small">
          <label htmlFor="rateDollars">Hourly rate (USD)</label>
          <input
            id="rateDollars"
            inputMode="decimal"
            autoComplete="off"
            aria-invalid={Boolean(errors.rateDollars)}
            aria-describedby={errors.rateDollars ? "rate-error" : undefined}
            {...register("rateDollars")}
          />
          {errors.rateDollars ? (
            <p className="field-error" id="rate-error">
              {errors.rateDollars.message}
            </p>
          ) : null}
        </div>
      </div>

      <div className="field">
        <label htmlFor="subjects">Subjects</label>
        <input
          id="subjects"
          placeholder="Algebra 1, Study skills"
          autoComplete="off"
          aria-invalid={Boolean(errors.subjects)}
          aria-describedby={errors.subjects ? "subjects-error" : undefined}
          {...register("subjects")}
        />
        <p className="field-hint">Separate subjects with commas.</p>
        {errors.subjects ? (
          <p className="field-error" id="subjects-error">
            {errors.subjects.message}
          </p>
        ) : null}
      </div>

      <div className="field">
        <label htmlFor="privateNotes">Private notes</label>
        <textarea
          id="privateNotes"
          rows={4}
          aria-invalid={Boolean(errors.privateNotes)}
          aria-describedby={errors.privateNotes ? "private-notes-error" : undefined}
          {...register("privateNotes")}
        />
        <p className="field-hint">Never shown to parents.</p>
        {errors.privateNotes ? (
          <p className="field-error" id="private-notes-error">
            {errors.privateNotes.message}
          </p>
        ) : null}
      </div>

      {rootError || errors.root?.message ? (
        <p className="form-error" role="alert">
          {rootError ?? errors.root?.message}
        </p>
      ) : null}

      <div className="form-actions">
        <button className="button button-primary" type="submit" disabled={isSubmitting}>
          {isSubmitting ? "Saving…" : submitLabel}
        </button>
      </div>
    </form>
  );
}
