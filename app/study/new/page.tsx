"use client";

import { useState, useRef } from "react";
import { useRouter } from "next/navigation";

const MAX_PDF_SIZE_MB = 15;
const MAX_TEXT_CHARS = 20000;
const ANALYZE_TIMEOUT_MS = 45000;

interface ParsedTopic {
  name: string;
  durationMinutes: number;
}

interface ParsedSyllabus {
  title: string;
  examDate: string;
  topics: ParsedTopic[];
  rawContent?: string;
}

interface ParseApiResponse {
  data?: ParsedSyllabus;
  error?: string;
}

interface CreateApiResponse {
  data?: { id: string };
  error?: string;
}

export default function NewStudyPlanPage() {
  const router = useRouter();
  const [content, setContent] = useState("");
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [parsed, setParsed] = useState<ParsedSyllabus | null>(null);
  const [loading, setLoading] = useState(false);
  const [uploadText, setUploadText] = useState("📄 Upload Syllabus PDF");
  const fileInputRef = useRef<HTMLInputElement>(null);

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.type !== "application/pdf") {
      e.target.value = "";
      return alert("Please upload a PDF file!");
    }

    if (file.size > MAX_PDF_SIZE_MB * 1024 * 1024) {
      e.target.value = "";
      return alert(`PDF must be under ${MAX_PDF_SIZE_MB}MB.`);
    }

    setPdfFile(file);
    setUploadText(`✅ ${file.name}`);
    setContent("");
  }

  function handleUploadClick() {
    fileInputRef.current?.click();
  }

  function clearPdf() {
    setPdfFile(null);
    setUploadText("📄 Upload Syllabus PDF");
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  function handleContentChange(e: React.ChangeEvent<HTMLTextAreaElement>) {
    const value = e.target.value;
    if (value.length > MAX_TEXT_CHARS) return; // hard stop, ignore further input
    setContent(value);
    if (pdfFile) clearPdf(); // Clear PDF if text is pasted
  }

  async function safeParseJson<T>(res: Response): Promise<T> {
    try {
      return (await res.json()) as T;
    } catch {
      throw new Error(`Server returned an unexpected response (${res.status})`);
    }
  }

  async function handleAnalyze() {
    if (!pdfFile && !content.trim()) {
      return alert("Please upload a PDF or paste syllabus text!");
    }

    setLoading(true);
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), ANALYZE_TIMEOUT_MS);

    try {
      let res: Response;

      if (pdfFile) {
        const formData = new FormData();
        formData.append("pdf", pdfFile);
        res = await fetch("/api/ai/parse-pdf", {
          method: "POST",
          body: formData,
          signal: controller.signal,
        });
      } else {
        res = await fetch("/api/ai/parse", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ content }),
          signal: controller.signal,
        });
      }

      const data = await safeParseJson<ParseApiResponse>(res);

      if (!res.ok) throw new Error(data.error || `Server returned ${res.status}`);
      if (data.error) throw new Error(data.error);
      if (!data.data) throw new Error("Server returned an invalid syllabus");

      setParsed(data.data);
      if (data.data.rawContent) setContent(data.data.rawContent);
    } catch (err: unknown) {
      if (err instanceof Error && err.name === "AbortError") {
        alert("This is taking longer than expected. Please try again.");
      } else {
        alert(err instanceof Error ? err.message : "Failed to analyze syllabus");
      }
    } finally {
      clearTimeout(timeoutId);
      setLoading(false);
    }
  }

  async function handleCreate() {
    if (!parsed) return;
    setLoading(true);

    if (process.env.NODE_ENV === "development") {
      console.log("Sending to /api/study-plans:", parsed);
    }

    try {
      const res = await fetch("/api/study-plans", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...parsed, rawContent: content.trim() || undefined }),
      });

      const data = await safeParseJson<CreateApiResponse>(res);

      if (!res.ok) {
        if (process.env.NODE_ENV === "development") {
          console.error("Server error creating study plan:", res.status, data);
        }
        throw new Error(data.error || `Server returned ${res.status}`);
      }

      if (data.error) throw new Error(data.error);
      if (!data.data?.id) throw new Error("Server returned an invalid study plan");
      router.push(`/study/${data.data.id}`);
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : "Failed to create study plan");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen bg-slate-50 p-6">
      <div className="max-w-2xl mx-auto space-y-8">
        <h1 className="text-3xl font-bold text-slate-800">✨ Create Study Plan</h1>

        {!parsed ? (
          <>
            {/* PDF Upload Section */}
            <div className="space-y-3">
              <label className="block font-medium text-slate-700">
                {pdfFile ? "Selected PDF" : "Upload Syllabus PDF (Optional)"}
              </label>
              <div className="flex gap-3">
                <button
                  onClick={handleUploadClick}
                  disabled={loading}
                  className="flex-1 bg-slate-100 text-slate-700 py-3 rounded-lg font-medium hover:bg-slate-200 disabled:opacity-50 flex items-center justify-center"
                >
                  {uploadText}
                </button>
                {pdfFile && (
                  <button
                    onClick={clearPdf}
                    disabled={loading}
                    className="bg-red-100 text-red-600 p-3 rounded-lg hover:bg-red-200 disabled:opacity-50 transition-colors"
                  >
                    ×
                  </button>
                )}
                <input
                  type="file"
                  ref={fileInputRef}
                  accept=".pdf"
                  onChange={handleFileChange}
                  disabled={loading}
                  className="hidden"
                />
              </div>
              <p className="text-xs text-slate-400">Max {MAX_PDF_SIZE_MB}MB.</p>
            </div>

            {/* Text Paste Section */}
            <div className="space-y-3">
              <label className="block font-medium text-slate-700">
                {content.trim() ? "Pasted Syllabus Text" : "Or Paste Syllabus Text (Optional)"}
              </label>
              <textarea
                value={content}
                onChange={handleContentChange}
                placeholder="Paste your syllabus text here..."
                maxLength={MAX_TEXT_CHARS}
                className="w-full h-48 p-4 border border-slate-200 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                disabled={loading}
              />
              <p className="text-xs text-slate-400 text-right">
                {content.length} / {MAX_TEXT_CHARS}
              </p>
            </div>

            {/* Analyze Button */}
            <button
              onClick={handleAnalyze}
              disabled={loading}
              className="w-full bg-black text-white py-3 rounded-lg font-medium hover:bg-slate-800 disabled:opacity-50"
            >
              {loading ? "Analyzing..." : "🔍 Analyze Syllabus"}
            </button>
          </>
        ) : (
          <div className="space-y-6">
            <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-4">
              <h2 className="font-semibold text-emerald-800 mb-2">✅ Syllabus Analyzed!</h2>
              <p className="text-sm text-emerald-700">Title: {parsed.title}</p>
              <p className="text-sm text-emerald-700">Exam Date: {parsed.examDate}</p>
            </div>

            <div className="space-y-2">
              <h3 className="font-semibold text-slate-700">Extracted Topics</h3>
              {parsed.topics?.map((t, i) => (
                <div key={i} className="p-3 bg-white border border-slate-100 rounded-lg">
                  <span className="font-medium">{t.name}</span>
                  <span className="text-sm text-slate-500 ml-2">— {t.durationMinutes} min</span>
                </div>
              ))}
            </div>

            <div className="flex gap-4">
              <button
                onClick={() => setParsed(null)}
                disabled={loading}
                className="flex-1 bg-slate-100 text-slate-700 py-3 rounded-lg font-medium hover:bg-slate-200 disabled:opacity-50"
              >
                Edit Syllabus
              </button>
              <button
                onClick={handleCreate}
                disabled={loading}
                className="flex-1 bg-black text-white py-3 rounded-lg font-medium hover:bg-slate-800 disabled:opacity-50"
              >
                {loading ? "Creating..." : "✅ Create Study Plan"}
              </button>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}