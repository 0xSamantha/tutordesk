import { Link, useNavigate } from "react-router";
import { AppShell } from "../components/AppShell";
import { StudentForm, type StudentPayload } from "../components/StudentForm";
import { apiFetch } from "../lib/api";
import type { Student } from "../lib/types";

export function StudentNewPage() {
  const navigate = useNavigate();

  async function createStudent(payload: StudentPayload) {
    const response = await apiFetch<{ student: Student }>("/api/v1/students", {
      method: "POST",
      body: JSON.stringify(payload),
    });

    navigate(`/students/${response.student.id}`, { replace: true });
  }

  return (
    <AppShell>
      <section className="page-heading">
        <div>
          <Link className="back-link" to="/students">
            ← Back to students
          </Link>
          <p className="eyebrow">New record</p>
          <h1>Add a student</h1>
          <p className="page-subtitle">
            Start with the essentials. You can add guardians after the record exists.
          </p>
        </div>
      </section>

      <section className="panel panel-narrow">
        <div className="panel-body">
          <StudentForm submitLabel="Create student" onSubmit={createStudent} />
        </div>
      </section>
    </AppShell>
  );
}
