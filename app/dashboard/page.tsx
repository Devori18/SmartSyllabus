"use client";

import Link from "next/link";
import { useState, useEffect } from "react";

interface StudyPlan {
  id: string;
  title: string;
  examDate: string;
  createdAt: string;
  totalTasks: number;
  completedTasks: number;
  progress: number;
}

export default function DashboardPage() {
  const [plans, setPlans] = useState<StudyPlan[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/study-plans/list")
      .then((res) => res.json())
      .then((data) => {
        setPlans(data.data || []);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  function formatDate(dateStr: string) {
    return new Date(dateStr).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  }

  async function deletePlan(e: React.MouseEvent, planId: string) {
    e.preventDefault();
    e.stopPropagation();
    
    if (!confirm("Delete this study plan? This cannot be undone.")) return;

    try {
      const res = await fetch(`/api/study-plans/${planId}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setPlans((prev) => prev.filter((p) => p.id !== planId));
      } else {
        alert("Failed to delete plan");
      }
    } catch {
      alert("Error deleting plan");
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 p-8">
      <div className="max-w-4xl mx-auto space-y-10">
        <div>
          <h1 className="text-3xl font-bold text-slate-800 mb-2">Welcome to SmartSyllabus</h1>
          <p className="text-slate-500">Manage your timetable and study plans in one place</p>
        </div>

        {/* Quick Action Cards — KEEPING YOUR EXISTING DESIGN */}
        <div className="grid gap-6 md:grid-cols-2">
          <Link href="/dashboard/timetable" className="p-6 bg-white rounded-xl shadow border border-slate-100 hover:shadow-md transition">
            <h2 className="text-xl font-semibold mb-2">My Timetable</h2>
            <p className="text-slate-500">View your weekly class schedule</p>
          </Link>
          <Link href="/study/new" className="p-6 bg-white rounded-xl shadow border border-slate-100 hover:shadow-md transition">
            <h2 className="text-xl font-semibold mb-2">Create Study Plan</h2>
            <p className="text-slate-500">Paste your syllabus to generate a study plan</p>
          </Link>
          <Link href="/group" className="p-6 bg-white rounded-xl shadow border border-slate-100 hover:shadow-md transition">
            <h2 className="text-xl font-semibold mb-2">Group Study</h2>
            <p className="text-slate-500">Coordinate tasks and sessions with classmates</p>
          </Link>
        </div>

        {/* Study Plans List — WITH DELETE BUTTONS! */}
        <div className="space-y-4">
          <h2 className="text-xl font-semibold text-slate-800">My Study Plans</h2>

          {loading ? (
            <p className="text-slate-500">Loading your plans...</p>
          ) : plans.length === 0 ? (
            <div className="bg-white rounded-xl border border-slate-100 p-6 text-center">
              <p className="text-slate-500">No study plans yet. Create one to get started!</p>
            </div>
          ) : (
            <div className="space-y-3">
              {plans.map((plan) => (
                <div
                  key={plan.id}
                  className="bg-white rounded-xl border border-slate-100 p-5 hover:shadow-md hover:border-slate-200 transition-all"
                >
                  <div className="flex justify-between items-start">
                    <Link
                      href={`/study/${plan.id}`}
                      className="flex-1 pr-3"
                    >
                      <h3 className="text-lg font-semibold text-slate-800">{plan.title}</h3>
                      <p className="text-sm text-slate-500 mt-1">
                        Exam: {formatDate(plan.examDate)} · ✅ {plan.completedTasks} of {plan.totalTasks} tasks
                      </p>
                    </Link>
                    <div className="flex items-center gap-2">
                      <div className="text-right min-w-[60px]">
                        <div className="text-xl font-bold text-emerald-600">{plan.progress}%</div>
                      </div>
                      <button
                        onClick={(e) => deletePlan(e, plan.id)}
                        className="text-red-400 hover:text-red-600 text-xl font-bold px-2 transition-colors"
                        title="Delete this study plan"
                      >
                        ×
                      </button>
                    </div>
                  </div>
                  <Link href={`/study/${plan.id}`} className="block mt-3">
                    <div className="w-full bg-slate-100 rounded-full h-2.5">
                      <div
                        className="bg-emerald-500 h-2.5 rounded-full transition-all"
                        style={{ width: `${plan.progress}%` }}
                      />
                    </div>
                  </Link>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}