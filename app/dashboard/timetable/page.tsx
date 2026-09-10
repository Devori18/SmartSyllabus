"use client";

import { useState, useEffect } from "react";

interface TimetableEntry {
  id: string;
  dayOfWeek: number;
  subject: string;
  startMinute: number;
  endMinute: number;
  location?: string;
}

const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function formatTime(mins: number) {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${h.toString().padStart(2, "0")}:${m.toString().padStart(2, "0")}`;
}

export default function TimetablePage() {
  const [entries, setEntries] = useState<TimetableEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState({ dayOfWeek: 1, subject: "", startTime: "08:00", endTime: "09:00", location: "" });

  useEffect(() => {
    async function loadEntries() {
      try {
        const res = await fetch("/api/timetable");
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Unable to load timetable");
        setEntries(Array.isArray(data.data) ? data.data : []);
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : "Unable to load timetable");
      } finally {
        setLoading(false);
      }
    }
    loadEntries();
  }, []);

  function toMinutes(value: string) {
    const [hours, minutes] = value.split(":").map(Number);
    return hours * 60 + minutes;
  }

  async function saveEntry(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSaving(true);
    try {
      const res = await fetch(editingId ? `/api/timetable/${editingId}` : "/api/timetable", {
        method: editingId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          dayOfWeek: form.dayOfWeek,
          subject: form.subject,
          startMinute: toMinutes(form.startTime),
          endMinute: toMinutes(form.endTime),
          location: form.location,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `Unable to ${editingId ? "update" : "add"} timetable entry`);
      setEntries((current) => {
        const next = editingId
          ? current.map((entry) => entry.id === editingId ? data.data : entry)
          : [...current, data.data];
        return next.sort((a: TimetableEntry, b: TimetableEntry) => a.dayOfWeek - b.dayOfWeek || a.startMinute - b.startMinute);
      });
      setForm((current) => ({ ...current, subject: "", location: "" }));
      setEditingId(null);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Unable to save timetable entry");
    } finally {
      setSaving(false);
    }
  }

  function editEntry(entry: TimetableEntry) {
    setEditingId(entry.id);
    setForm({
      dayOfWeek: entry.dayOfWeek,
      subject: entry.subject,
      startTime: formatTime(entry.startMinute),
      endTime: formatTime(entry.endMinute),
      location: entry.location || "",
    });
    setError("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function deleteEntry(id: string) {
    setError("");
    try {
      const res = await fetch(`/api/timetable/${id}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Unable to delete timetable entry");
      setEntries((current) => current.filter((entry) => entry.id !== id));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Unable to delete timetable entry");
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 p-8">
      <div className="max-w-4xl mx-auto">
        <h1 className="text-3xl font-bold text-slate-800 mb-8">My Timetable</h1>

        <form onSubmit={saveEntry} className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="mb-4 text-lg font-semibold text-slate-800">{editingId ? "Edit class" : "Add a class"}</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <input required value={form.subject} onChange={(event) => setForm({ ...form, subject: event.target.value })} placeholder="Subject" className="rounded-md border border-slate-200 p-3" />
            <input value={form.location} onChange={(event) => setForm({ ...form, location: event.target.value })} placeholder="Location (optional)" className="rounded-md border border-slate-200 p-3" />
            <select value={form.dayOfWeek} onChange={(event) => setForm({ ...form, dayOfWeek: Number(event.target.value) })} className="rounded-md border border-slate-200 p-3">
              {DAY_NAMES.map((day, index) => <option key={day} value={index}>{day}</option>)}
            </select>
            <div className="grid grid-cols-2 gap-3">
              <input type="time" required value={form.startTime} onChange={(event) => setForm({ ...form, startTime: event.target.value })} className="rounded-md border border-slate-200 p-3" />
              <input type="time" required value={form.endTime} onChange={(event) => setForm({ ...form, endTime: event.target.value })} className="rounded-md border border-slate-200 p-3" />
            </div>
          </div>
          <button type="submit" disabled={saving} className="mt-4 rounded-md bg-slate-950 px-4 py-3 font-medium text-white disabled:opacity-50">
            {saving ? "Saving..." : editingId ? "Save changes" : "Add class"}
          </button>
          {editingId && <button type="button" onClick={() => { setEditingId(null); setForm((current) => ({ ...current, subject: "", location: "" })); }} className="ml-3 rounded-md border border-slate-200 px-4 py-3 font-medium text-slate-700">Cancel</button>}
        </form>

        {error && <p role="alert" className="mb-4 text-sm text-red-600">{error}</p>}

        {loading ? (
          <p className="text-slate-500">Loading timetable...</p>
        ) : entries.length === 0 ? (
          <div className="bg-white rounded-xl border border-slate-100 p-8 text-center">
            <p className="text-slate-500">No timetable entries yet.</p>
            <p className="text-sm text-slate-400 mt-2">Add your first class above.</p>
          </div>
        ) : (
          <div className="space-y-4">
            {[0, 1, 2, 3, 4, 5, 6].map((day) => {
              const dayEntries = entries.filter((e) => e.dayOfWeek === day);
              if (dayEntries.length === 0) return null;
              return (
                <div key={day} className="bg-white rounded-xl border border-slate-100 p-5">
                  <h2 className="text-lg font-semibold text-slate-700 mb-3">{DAY_NAMES[day]}</h2>
                  <div className="space-y-2">
                    {dayEntries
                      .sort((a, b) => a.startMinute - b.startMinute)
                      .map((entry) => (
                        <div key={entry.id} className="flex items-center justify-between gap-4 rounded-lg bg-slate-50 p-3">
                          <span className="font-medium text-slate-800">{entry.subject}</span>
                          <div className="flex items-center gap-3 text-right">
                            <span className="text-sm text-slate-500">
                              {formatTime(entry.startMinute)} — {formatTime(entry.endMinute)}
                              {entry.location && ` · ${entry.location}`}
                            </span>
                            <button type="button" onClick={() => deleteEntry(entry.id)} className="text-sm font-medium text-red-600 hover:text-red-800" aria-label={`Delete ${entry.subject}`}>
                              Delete
                            </button>
                            <button type="button" onClick={() => editEntry(entry)} className="text-sm font-medium text-cyan-700 hover:text-cyan-900" aria-label={`Edit ${entry.subject}`}>
                              Edit
                            </button>
                          </div>
                        </div>
                      ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}