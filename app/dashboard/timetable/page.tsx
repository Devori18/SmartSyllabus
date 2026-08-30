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

  useEffect(() => {
    fetch("/api/timetable")
      .then((res) => res.json())
      .then((data) => {
        setEntries(Array.isArray(data.data) ? data.data : []);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  return (
    <div className="min-h-screen bg-slate-50 p-8">
      <div className="max-w-4xl mx-auto">
        <h1 className="text-3xl font-bold text-slate-800 mb-8">My Timetable</h1>

        {loading ? (
          <p className="text-slate-500">Loading timetable...</p>
        ) : entries.length === 0 ? (
          <div className="bg-white rounded-xl border border-slate-100 p-8 text-center">
            <p className="text-slate-500">No timetable entries yet.</p>
            <p className="text-sm text-slate-400 mt-2">Create your class schedule here later.</p>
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
                        <div key={entry.id} className="flex justify-between items-center p-3 bg-slate-50 rounded-lg">
                          <span className="font-medium text-slate-800">{entry.subject}</span>
                          <span className="text-sm text-slate-500">
                            {formatTime(entry.startMinute)} — {formatTime(entry.endMinute)}
                            {entry.location && ` · ${entry.location}`}
                          </span>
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