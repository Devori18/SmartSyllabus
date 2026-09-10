"use client";

import { useCallback, useEffect, useState } from "react";

interface Group {
  id: string;
  name: string;
  joinCode: string;
}

interface GroupTask {
  id: string;
  title: string;
  completed: boolean;
  dueAt: string | null;
}

interface GroupEvent {
  id: string;
  title: string;
  startAt: string;
  endAt: string;
  description: string | null;
}

interface TimeInterval {
  start: number;
  end: number;
}

interface GroupApiResponse<T> {
  data?: T;
  error?: string;
}

export default function GroupPage() {
  const [groups, setGroups] = useState<Group[]>([]);
  const [selectedGroupId, setSelectedGroupId] = useState("");
  const [tasks, setTasks] = useState<GroupTask[]>([]);
  const [events, setEvents] = useState<GroupEvent[]>([]);
  const [availableDays, setAvailableDays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [overlapByDay, setOverlapByDay] = useState<Record<number, TimeInterval[]>>({});
  const [groupName, setGroupName] = useState("");
  const [joinCode, setJoinCode] = useState("");
  const [taskTitle, setTaskTitle] = useState("");
  const [eventTitle, setEventTitle] = useState("");
  const [eventStart, setEventStart] = useState("");
  const [eventEnd, setEventEnd] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const request = useCallback(async function request<T>(url: string, options?: RequestInit): Promise<T> {
    const response = await fetch(url, options);
    const data = (await response.json()) as GroupApiResponse<T>;
    if (!response.ok) throw new Error(data.error || "Request failed");
    return data.data as T;
  }, []);

  const loadGroups = useCallback(async () => {
    try {
      const memberships = await request<{ group: Group }[]>("/api/groups/create");
      const nextGroups = memberships.map((membership) => membership.group);
      setGroups(nextGroups);
      setSelectedGroupId((current) => current || nextGroups[0]?.id || "");
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Unable to load groups");
    } finally {
      setLoading(false);
    }
  }, [request]);

  const loadGroupData = useCallback(async (groupId: string) => {
    if (!groupId) return;
    try {
      const [nextTasks, nextEvents] = await Promise.all([
        request<GroupTask[]>(`/api/groups/tasks?groupId=${groupId}`),
        request<GroupEvent[]>(`/api/groups/events?groupId=${groupId}`),
      ]);
      setTasks(nextTasks);
      setEvents(nextEvents);
      const availability = await request<{ overlapByDay: Record<number, TimeInterval[]> }>(`/api/groups/availability?groupId=${groupId}`);
      setOverlapByDay(availability.overlapByDay || {});
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Unable to load group data");
    }
  }, [request]);

  useEffect(() => {
    const timer = window.setTimeout(() => { void loadGroups(); }, 0);
    return () => window.clearTimeout(timer);
  }, [loadGroups]);
  useEffect(() => {
    const timer = window.setTimeout(() => { void loadGroupData(selectedGroupId); }, 0);
    return () => window.clearTimeout(timer);
  }, [loadGroupData, selectedGroupId]);

  async function createGroup(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const created = await request<Group>("/api/groups/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: groupName }),
      });
      setGroups((current) => [created, ...current]);
      setSelectedGroupId(created.id);
      setGroupName("");
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Unable to create group");
    } finally {
      setSaving(false);
    }
  }

  async function joinGroup(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const result = await request<{ group: Group }>("/api/groups/join", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ joinCode }),
      });
      setGroups((current) => [result.group, ...current.filter((group) => group.id !== result.group.id)]);
      setSelectedGroupId(result.group.id);
      setJoinCode("");
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Unable to join group");
    } finally {
      setSaving(false);
    }
  }

  async function createTask(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedGroupId || !taskTitle.trim()) return;
    setSaving(true);
    try {
      const task = await request<GroupTask>("/api/groups/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ groupId: selectedGroupId, title: taskTitle }),
      });
      setTasks((current) => [task, ...current]);
      setTaskTitle("");
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Unable to create task");
    } finally {
      setSaving(false);
    }
  }

  async function toggleTask(task: GroupTask) {
    try {
      const updated = await request<GroupTask>("/api/groups/tasks", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ taskId: task.id, completed: !task.completed }),
      });
      setTasks((current) => current.map((item) => item.id === updated.id ? updated : item));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Unable to update task");
    }
  }

  async function createEvent(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedGroupId || !eventTitle.trim() || !eventStart || !eventEnd) return;
    setSaving(true);
    try {
      const created = await request<GroupEvent>("/api/groups/events", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ groupId: selectedGroupId, title: eventTitle, startAt: new Date(eventStart).toISOString(), endAt: new Date(eventEnd).toISOString() }),
      });
      setEvents((current) => [...current, created].sort((a, b) => a.startAt.localeCompare(b.startAt)));
      setEventTitle("");
      setEventStart("");
      setEventEnd("");
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Unable to create event");
    } finally {
      setSaving(false);
    }
  }

  async function saveAvailability(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedGroupId) return;
    setSaving(true);
    try {
      await request("/api/groups/availability", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          groupId: selectedGroupId,
          slots: availableDays.map((dayOfWeek) => ({ dayOfWeek, startMinute: 18 * 60, endMinute: 21 * 60 })),
        }),
      });
      const availability = await request<{ overlapByDay: Record<number, TimeInterval[]> }>(`/api/groups/availability?groupId=${selectedGroupId}`);
      setOverlapByDay(availability.overlapByDay || {});
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Unable to save availability");
    } finally {
      setSaving(false);
    }
  }

  const selectedGroup = groups.find((group) => group.id === selectedGroupId);

  return (
    <main className="min-h-screen bg-slate-50 p-6 sm:p-8">
      <div className="mx-auto max-w-5xl space-y-8">
        <header>
          <p className="text-sm font-semibold uppercase tracking-[0.2em] text-cyan-700">Collaborate</p>
          <h1 className="mt-2 text-3xl font-bold text-slate-900">Group study</h1>
          <p className="mt-2 text-slate-500">Coordinate shared tasks and study sessions with your classmates.</p>
        </header>

        {error && <p role="alert" className="rounded-md bg-red-50 p-3 text-sm text-red-700">{error}</p>}

        <section className="grid gap-4 md:grid-cols-2">
          <form onSubmit={createGroup} className="rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="font-semibold text-slate-900">Create a group</h2>
            <div className="mt-4 flex gap-2">
              <input required value={groupName} onChange={(event) => setGroupName(event.target.value)} placeholder="e.g. Biology 101" className="min-w-0 flex-1 rounded-md border border-slate-200 p-3" />
              <button disabled={saving} className="rounded-md bg-slate-950 px-4 font-medium text-white disabled:opacity-50">Create</button>
            </div>
          </form>
          <form onSubmit={joinGroup} className="rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="font-semibold text-slate-900">Join a group</h2>
            <div className="mt-4 flex gap-2">
              <input required value={joinCode} onChange={(event) => setJoinCode(event.target.value.toUpperCase())} placeholder="Enter join code" className="min-w-0 flex-1 rounded-md border border-slate-200 p-3 uppercase" />
              <button disabled={saving} className="rounded-md bg-cyan-700 px-4 font-medium text-white disabled:opacity-50">Join</button>
            </div>
          </form>
        </section>

        {loading ? <p className="text-slate-500">Loading groups...</p> : groups.length === 0 ? <p className="rounded-xl border border-dashed border-slate-300 p-8 text-center text-slate-500">Create or join a group to start collaborating.</p> : (
          <>
            <div className="flex flex-wrap items-center gap-3">
              <label htmlFor="group" className="text-sm font-medium text-slate-700">Active group</label>
              <select id="group" value={selectedGroupId} onChange={(event) => setSelectedGroupId(event.target.value)} className="rounded-md border border-slate-200 bg-white p-3">
                {groups.map((group) => <option key={group.id} value={group.id}>{group.name}</option>)}
              </select>
              {selectedGroup && <span className="text-sm text-slate-500">Join code: <strong className="tracking-widest text-slate-800">{selectedGroup.joinCode}</strong></span>}
            </div>

            <div className="grid gap-6 lg:grid-cols-2">
              <section className="rounded-xl border border-slate-200 bg-white p-5">
                <div className="flex items-center justify-between gap-3"><h2 className="font-semibold text-slate-900">Shared tasks</h2><span className="text-sm text-slate-400">{tasks.filter((task) => task.completed).length}/{tasks.length}</span></div>
                <form onSubmit={createTask} className="mt-4 flex gap-2"><input required value={taskTitle} onChange={(event) => setTaskTitle(event.target.value)} placeholder="Add a group task" className="min-w-0 flex-1 rounded-md border border-slate-200 p-3" /><button disabled={saving} className="rounded-md bg-slate-950 px-4 font-medium text-white">Add</button></form>
                <div className="mt-4 space-y-2">{tasks.map((task) => <button key={task.id} type="button" onClick={() => toggleTask(task)} className="flex w-full items-center gap-3 rounded-md bg-slate-50 p-3 text-left"><span className={task.completed ? "text-emerald-600" : "text-slate-300"}>{task.completed ? "✓" : "○"}</span><span className={task.completed ? "text-slate-400 line-through" : "text-slate-800"}>{task.title}</span></button>)}</div>
              </section>

              <section className="rounded-xl border border-slate-200 bg-white p-5">
                <h2 className="font-semibold text-slate-900">Study sessions</h2>
                <form onSubmit={createEvent} className="mt-4 space-y-2"><input required value={eventTitle} onChange={(event) => setEventTitle(event.target.value)} placeholder="Session title" className="w-full rounded-md border border-slate-200 p-3" /><div className="grid gap-2 sm:grid-cols-2"><input required type="datetime-local" value={eventStart} onChange={(event) => setEventStart(event.target.value)} className="rounded-md border border-slate-200 p-3" /><input required type="datetime-local" value={eventEnd} onChange={(event) => setEventEnd(event.target.value)} className="rounded-md border border-slate-200 p-3" /></div><button disabled={saving} className="rounded-md bg-cyan-700 px-4 py-3 font-medium text-white">Schedule session</button></form>
                <div className="mt-4 space-y-2">{events.map((event) => <div key={event.id} className="rounded-md bg-slate-50 p-3"><p className="font-medium text-slate-800">{event.title}</p><p className="mt-1 text-sm text-slate-500">{new Date(event.startAt).toLocaleString()} to {new Date(event.endAt).toLocaleTimeString()}</p></div>)}</div>
              </section>
            </div>

            <section className="rounded-xl border border-slate-200 bg-white p-5">
              <h2 className="font-semibold text-slate-900">Weekly availability</h2>
              <p className="mt-1 text-sm text-slate-500">Choose evenings when your group can meet. Saved slots are 6:00 PM to 9:00 PM.</p>
              <form onSubmit={saveAvailability} className="mt-4">
                <div className="flex flex-wrap gap-2">
                  {[0, 1, 2, 3, 4, 5, 6].map((day) => {
                    const checked = availableDays.includes(day);
                    return <label key={day} className={`cursor-pointer rounded-md border px-3 py-2 text-sm ${checked ? "border-cyan-600 bg-cyan-50 text-cyan-800" : "border-slate-200 text-slate-600"}`}><input type="checkbox" checked={checked} onChange={() => setAvailableDays((current) => checked ? current.filter((item) => item !== day) : [...current, day])} className="sr-only" />{["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][day]}</label>;
                  })}
                </div>
                <button disabled={saving} className="mt-4 rounded-md bg-slate-950 px-4 py-3 font-medium text-white">Save availability</button>
              </form>
              <div className="mt-5 border-t border-slate-100 pt-4">
                <p className="text-sm font-medium text-slate-700">Shared overlap</p>
                <div className="mt-2 flex flex-wrap gap-2">{Object.entries(overlapByDay).flatMap(([day, intervals]) => intervals.map((interval, index) => <span key={`${day}-${index}`} className="rounded-full bg-emerald-50 px-3 py-1 text-xs text-emerald-700">{["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][Number(day)]} {Math.floor(interval.start / 60)}:{String(interval.start % 60).padStart(2, "0")} to {Math.floor(interval.end / 60)}:{String(interval.end % 60).padStart(2, "0")}</span>))}</div>
              </div>
            </section>
          </>
        )}
      </div>
    </main>
  );
}
