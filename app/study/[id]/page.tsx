"use client";

import { useRouter } from "next/navigation";
import { useState, useEffect } from "react";

const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

interface StudyTask {
  id: string;
  title: string;
  scheduledFor: string;
  estimatedMinutes: number;
  completed: boolean;
  completedAt: string | null;
}

interface StudyPlan {
  id: string;
  title: string;
  examDate: string;
  tasks: StudyTask[];
}

function formatDate(dateStr: string | Date) {
  return new Date(dateStr).toLocaleDateString("en-US", { month: "long", day: "numeric" });
}

// Parses a date-only string (e.g. "2026-09-15") as LOCAL time, not UTC.
// Prevents off-by-one-day bugs for users west of UTC.
function parseLocalDate(dateStr: string): Date {
  const [y, m, d] = dateStr.split("-").map(Number);
  if (!y || !m || !d) return new Date(dateStr); // fallback for full ISO timestamps
  return new Date(y, m - 1, d);
}

function groupTasksByDay(tasks: StudyTask[]) {
  const groups: Record<string, StudyTask[]> = {};
  tasks.forEach((task) => {
    const dateKey = new Date(task.scheduledFor).toDateString();
    if (!groups[dateKey]) groups[dateKey] = [];
    groups[dateKey].push(task);
  });
  return Object.entries(groups).sort(
    ([a], [b]) => new Date(a).getTime() - new Date(b).getTime()
  );
}

// Escapes special characters per RFC 5545 to prevent iCalendar injection
// (a crafted task title could otherwise inject extra VEVENT blocks).
function escapeICalText(text: string): string {
  return text
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\n/g, "\\n");
}

export default function StudyPlanPage({ params }: { params: Promise<{ id: string }> }) {
  const router = useRouter();
  const [plan, setPlan] = useState<StudyPlan | null>(null);
  const [tasks, setTasks] = useState<StudyTask[]>([]);
  const [loading, setLoading] = useState(true);
  const [togglingIds, setTogglingIds] = useState<Set<string>>(new Set());
  const [error, setError] = useState("");
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();

    async function loadPlan() {
      setLoading(true);
      try {
        const { id } = await params;
        const res = await fetch(`/api/study-plans/${id}`, { signal: controller.signal });

        if (!res.ok) {
          throw new Error(res.status === 404 ? "not_found" : "fetch_failed");
        }

        const data = await res.json();
        if (cancelled) return;

        setPlan(data.data);
        setTasks(data.data.tasks || []);
        setError("");
      } catch (err) {
        if (cancelled || (err as Error).name === "AbortError") return;
        const message = (err as Error).message;
        setError(
          message === "not_found"
            ? "Study plan not found"
            : "Something went wrong loading this plan. Please try again."
        );
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadPlan();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [params]);

  // Auto-dismiss toast after a few seconds
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  async function toggleTask(taskId: string) {
    if (togglingIds.has(taskId)) return; // prevent double-submit / re-entry

    setTogglingIds((prev) => new Set(prev).add(taskId));
    try {
      const res = await fetch(`/api/study-tasks/${taskId}/complete`, {
        method: "PATCH",
      });
      if (!res.ok) throw new Error("Failed to update");
      const { data } = await res.json();
      setTasks((prev) =>
        prev.map((t) =>
          t.id === taskId
            ? { ...t, completed: data.completed, completedAt: data.completedAt }
            : t
        )
      );
    } catch {
      setToast("Failed to update task. Please try again.");
    } finally {
      setTogglingIds((prev) => {
        const next = new Set(prev);
        next.delete(taskId);
        return next;
      });
    }
  }

  function handleTaskKeyDown(e: React.KeyboardEvent, taskId: string) {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      toggleTask(taskId);
    }
  }

  function downloadCalendar() {
    if (!plan || !tasks.length) return;

    let icsContent =
      "BEGIN:VCALENDAR\r\n" +
      "VERSION:2.0\r\n" +
      "PRODID:-//SmartSyllabus//StudyPlan//EN\r\n" +
      "CALSCALE:GREGORIAN\r\n";

    tasks.forEach((task) => {
      const start = new Date(task.scheduledFor);
      const end = new Date(start.getTime() + task.estimatedMinutes * 60000);
      const formatICalDate = (d: Date) =>
        d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

      icsContent +=
        "BEGIN:VEVENT\r\n" +
        `UID:${task.id}@smartsyllabus\r\n` +
        `DTSTAMP:${formatICalDate(new Date())}\r\n` +
        `DTSTART:${formatICalDate(start)}\r\n` +
        `DTEND:${formatICalDate(end)}\r\n` +
        `SUMMARY:${escapeICalText(task.title)}\r\n` +
        "DESCRIPTION:Study topic from SmartSyllabus\r\n" +
        "END:VEVENT\r\n";
    });

    icsContent += "END:VCALENDAR";

    const blob = new Blob([icsContent], { type: "text/calendar" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    const safeName = plan.title.replace(/\W+/g, "-").replace(/^-+|-+$/g, "") || "study-plan";
    a.download = `${safeName}.ics`;
    a.click();
    URL.revokeObjectURL(url);
  }

  if (loading) return <div className="p-8 text-center">Loading...</div>;
  if (error || !plan)
    return <div className="p-8 text-center text-red-500">{error || "Not Found"}</div>;

  const completed = tasks.filter((t) => t.completed).length;
  const progress = tasks.length > 0 ? Math.round((completed / tasks.length) * 100) : 0;
  const examDateObj = parseLocalDate(plan.examDate);
  const examDate = formatDate(examDateObj);
  const groupedTasks = groupTasksByDay(tasks);
  const today = new Date().toDateString();

  const totalMinutes = tasks.reduce((sum, t) => sum + t.estimatedMinutes, 0);
  const completedMinutes = tasks
    .filter((t) => t.completed)
    .reduce((sum, t) => sum + t.estimatedMinutes, 0);

  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const daysLeft = Math.ceil(
    (examDateObj.getTime() - startOfToday.getTime()) / (1000 * 60 * 60 * 24)
  );

  return (
    <main className="min-h-screen bg-slate-50 p-6">
      <div className="max-w-3xl mx-auto space-y-8">
        {/* Toast */}
        {toast && (
          <div
            role="alert"
            className="fixed top-4 right-4 z-50 rounded-lg bg-red-600 text-white px-4 py-3 shadow-lg text-sm"
          >
            {toast}
          </div>
        )}

        {/* Title + Export Button */}
        <div className="flex justify-between items-start">
          <div>
            <h1 className="text-3xl font-bold text-slate-800">{plan.title}</h1>
            <p className="text-slate-500 mt-1">Exam: {examDate}</p>
          </div>
          <button
            onClick={downloadCalendar}
            disabled={!tasks.length}
            className="rounded-lg bg-blue-600 px-4 py-2 text-white text-sm font-medium hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
          >
            Export Calendar
          </button>
        </div>

        {/* Progress Bar */}
        <div className="bg-white rounded-xl p-6 shadow border border-slate-100">
          <div className="flex justify-between text-sm mb-2">
            <span className="font-medium text-slate-700">Progress</span>
            <span className="text-slate-500">{progress}% Complete</span>
          </div>
          <div className="w-full bg-slate-100 rounded-full h-4">
            <div
              className="bg-emerald-500 h-4 rounded-full transition-all duration-500"
              style={{ width: `${progress}%` }}
            />
          </div>
          <p className="text-sm text-slate-500 mt-2">
            {completed} of {tasks.length} tasks completed
          </p>
        </div>

        {/* Study Stats Cards */}
        <div className="grid grid-cols-3 gap-4">
          <div className="bg-white rounded-xl p-4 border border-slate-100 text-center">
            <div className="text-2xl font-bold text-blue-600">
              {Math.round(totalMinutes / 60)}h
            </div>
            <div className="text-sm text-slate-500">Total Study Time</div>
          </div>
          <div className="bg-white rounded-xl p-4 border border-slate-100 text-center">
            <div className="text-2xl font-bold text-emerald-600">
              {Math.round(completedMinutes / 60)}h
            </div>
            <div className="text-sm text-slate-500">Time Completed</div>
          </div>
          <div className="bg-white rounded-xl p-4 border border-slate-100 text-center">
            <div className={`text-2xl font-bold ${daysLeft <= 7 ? "text-red-500" : "text-amber-500"}`}>
              {daysLeft > 0 ? daysLeft : "🚀 0"}
            </div>
            <div className="text-sm text-slate-500">Days Until Exam</div>
          </div>
        </div>

        {/* Tasks List */}
        <div className="space-y-6">
          {tasks.length === 0 ? (
            <div className="bg-white rounded-xl p-8 border border-slate-100 text-center text-slate-400">
              No tasks scheduled yet.
            </div>
          ) : (
            groupedTasks.map(([dateKey, dayTasks]) => {
              const date = new Date(dateKey);
              const dayName = DAY_NAMES[date.getDay()];
              const isToday = dateKey === today;

              return (
                <div key={dateKey}>
                  <h2 className={`font-semibold mb-3 ${isToday ? "text-indigo-600" : "text-slate-600"}`}>
                    {isToday ? "📍 TODAY — " : ""}
                    {dayName}, {formatDate(date)}
                  </h2>
                  <div className="space-y-2">
                    {dayTasks.map((task) => {
                      const isToggling = togglingIds.has(task.id);
                      return (
                        <div
                          key={task.id}
                          role="button"
                          tabIndex={0}
                          aria-pressed={task.completed}
                          aria-busy={isToggling}
                          onClick={() => !isToggling && toggleTask(task.id)}
                          onKeyDown={(e) => !isToggling && handleTaskKeyDown(e, task.id)}
                          className={`p-4 rounded-lg border cursor-pointer transition-all focus:outline-none focus:ring-2 focus:ring-indigo-400 ${
                            task.completed
                              ? "bg-emerald-50 border-emerald-100"
                              : "bg-white border-slate-100 hover:border-indigo-200 hover:bg-indigo-50/50"
                          } ${isToggling ? "opacity-50 pointer-events-none" : ""}`}
                        >
                          <div className="flex items-center gap-3">
                            <span className={`text-xl ${task.completed ? "text-emerald-500" : "text-slate-300"}`}>
                              {task.completed ? "✅" : "☐"}
                            </span>
                            <div className="flex-1">
                              <span className={task.completed ? "line-through text-slate-400" : "text-slate-800"}>
                                {task.title}
                              </span>
                              <span className="text-sm text-slate-400 ml-2">
                                — {task.estimatedMinutes} min
                              </span>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </main>
  );
}