"use client";

import { useEffect, useRef, useState } from "react";
import { Download, Loader2, Mic, Square, Upload, Volume2 } from "lucide-react";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000";

function encodeWav(samples: Float32Array, sampleRate: number): Blob {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
  };
  writeStr(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, samples.length * 2, true);
  let offset = 44;
  for (let i = 0; i < samples.length; i++, offset += 2) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Blob([buffer], { type: "audio/wav" });
}

export default function VoiceStudioPage() {
  const [voices, setVoices] = useState<string[]>(["alba"]);
  const [selectedVoice, setSelectedVoice] = useState("alba");
  const [mode, setMode] = useState<"english" | "hinglish">("english");
  const [text, setText] = useState("");
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);

  const [newVoiceName, setNewVoiceName] = useState("");
  const [voiceFile, setVoiceFile] = useState<Blob | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [status, setStatus] = useState("");

  const audioCtxRef = useRef<AudioContext | null>(null);
  const chunksRef = useRef<Float32Array[]>([]);
  const streamRef = useRef<MediaStream | null>(null);

  const [temperature, setTemperature] = useState(0.5);

  const fetchVoices = async () => {
    try {
      const res = await fetch(`${API_URL}/api/voices`);
      const data = await res.json();
      const all = [...(data.custom_voices || []), ...(data.presets || ["alba"])];
      setVoices(all);
      if (all.length && !all.includes(selectedVoice)) setSelectedVoice(all[0]);
    } catch {
      setStatus("Could not reach backend API.");
    }
  };

  useEffect(() => {
    fetchVoices();
  }, []);

  const startRecording = async () => {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    streamRef.current = stream;
    const ctx = new AudioContext();
    audioCtxRef.current = ctx;
    chunksRef.current = [];
    const source = ctx.createMediaStreamSource(stream);
    const processor = ctx.createScriptProcessor(4096, 1, 1);
    processor.onaudioprocess = (e) => {
      chunksRef.current.push(new Float32Array(e.inputBuffer.getChannelData(0)));
    };
    source.connect(processor);
    processor.connect(ctx.destination);
    setIsRecording(true);
    setStatus("Recording... speak clearly for 10–20 seconds.");
  };

  const stopRecording = () => {
    const ctx = audioCtxRef.current;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    if (ctx) {
      const totalLen = chunksRef.current.reduce((acc, c) => acc + c.length, 0);
      const merged = new Float32Array(totalLen);
      let offset = 0;
      for (const c of chunksRef.current) {
        merged.set(c, offset);
        offset += c.length;
      }
      setVoiceFile(encodeWav(merged, ctx.sampleRate));
      ctx.close();
    }
    setIsRecording(false);
    setStatus("Recording ready. Enter a name and click Save Voice.");
  };

  const handleUploadVoice = async () => {
    if (!newVoiceName.trim() || !voiceFile) return;
    setIsUploading(true);
    setStatus("Saving voice profile...");
    try {
      const formData = new FormData();
      formData.append("name", newVoiceName.trim());
      formData.append("file", voiceFile, `${newVoiceName.trim()}.wav`);
      const res = await fetch(`${API_URL}/api/voices`, { method: "POST", body: formData });
      if (!res.ok) throw new Error(await res.text());
      const data = await res.json();
      await fetchVoices();
      setSelectedVoice(data.voice_name);
      setNewVoiceName("");
      setVoiceFile(null);
      setStatus(`Saved voice "${data.voice_name}"!`);
    } catch (e: unknown) {
      setStatus(`Upload failed: ${e instanceof Error ? e.message : "Unknown error"}`);
    } finally {
      setIsUploading(false);
    }
  };

  const handleGenerate = async () => {
    if (!text.trim()) return;
    setIsGenerating(true);
    setStatus(
      mode === "hinglish"
        ? "Synthesizing (first Hindi/Hinglish run downloads the model once)..."
        : "Synthesizing speech..."
    );
    try {
      const res = await fetch(`${API_URL}/api/tts`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, voice_name: selectedVoice, mode, temperature }),
      });
      if (!res.ok) throw new Error(await res.text());
      const blob = await res.blob();
      if (audioUrl) URL.revokeObjectURL(audioUrl);
      setAudioUrl(URL.createObjectURL(blob));
      setStatus("Done!");
    } catch (e: unknown) {
      setStatus(`Error: ${e instanceof Error ? e.message : "Generation failed"}`);
    } finally {
      setIsGenerating(false);
    }
  };

  const wordCount = text.trim() ? text.trim().split(/\s+/).length : 0;

  return (
    <main className="min-h-screen bg-zinc-950 text-zinc-100 p-6 md:p-10">
      <div className="max-w-5xl mx-auto space-y-6">
        <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b border-zinc-800 pb-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
              <Volume2 className="w-6 h-6 text-emerald-400" /> Personal Voice Studio
            </h1>
            <p className="text-sm text-zinc-400">Unlimited English & Hindi/Hinglish TTS with Voice Cloning</p>
          </div>
          <div className="flex bg-zinc-900 p-1 rounded-lg border border-zinc-800 w-fit">
            {(["english", "hinglish"] as const).map((m) => (
              <button
                key={m}
                onClick={() => setMode(m)}
                className={`px-3 py-1.5 text-sm rounded-md capitalize transition ${
                  mode === m ? "bg-emerald-500 text-zinc-950 font-semibold" : "text-zinc-400 hover:text-white"
                }`}
              >
                {m === "hinglish" ? "Hindi / Hinglish" : "English"}
              </button>
            ))}
          </div>
        </header>

        <div className="grid md:grid-cols-3 gap-6">
          {/* Voice Cloning Panel */}
          <section className="bg-zinc-900/70 border border-zinc-800 rounded-xl p-5 space-y-4">
            <h2 className="font-semibold text-zinc-200">1. Select or Clone Voice</h2>

            <div className="space-y-1.5">
              <label className="text-xs text-zinc-400">Active Voice</label>
              <select
                value={selectedVoice}
                onChange={(e) => setSelectedVoice(e.target.value)}
                className="w-full bg-zinc-950 border border-zinc-700 rounded-lg px-3 py-2 text-sm"
              >
                {voices.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
            </div>

            <div className="border-t border-zinc-800 pt-4 space-y-3">
              <p className="text-xs font-medium text-zinc-400 uppercase tracking-wider">Add New Voice (10–20s WAV)</p>
              <input
                type="text"
                placeholder="Voice name (e.g. my_voice)"
                value={newVoiceName}
                onChange={(e) => setNewVoiceName(e.target.value)}
                className="w-full bg-zinc-950 border border-zinc-700 rounded-lg px-3 py-2 text-sm"
              />

              <div className="flex gap-2">
                <button
                  onClick={isRecording ? stopRecording : startRecording}
                  className={`flex-1 flex items-center justify-center gap-1.5 py-2 rounded-lg text-sm font-medium ${
                    isRecording ? "bg-red-500 text-white" : "bg-zinc-800 hover:bg-zinc-700"
                  }`}
                >
                  {isRecording ? <Square className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                  {isRecording ? "Stop" : "Record"}
                </button>

                <label className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-lg text-sm font-medium bg-zinc-800 hover:bg-zinc-700 cursor-pointer">
                  <Upload className="w-4 h-4" /> WAV
                  <input
                    type="file"
                    accept="audio/wav"
                    className="hidden"
                    onChange={(e) => {
                      if (e.target.files?.[0]) {
                        setVoiceFile(e.target.files[0]);
                        setStatus(`Loaded ${e.target.files[0].name}`);
                      }
                    }}
                  />
                </label>
              </div>

              <button
                onClick={handleUploadVoice}
                disabled={!newVoiceName.trim() || !voiceFile || isUploading}
                className="w-full py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-zinc-950 font-semibold text-sm"
              >
                {isUploading ? "Saving..." : "Save Voice Profile"}
              </button>
            </div>
          </section>

          {/* Script & Output Panel */}
          <section className="md:col-span-2 bg-zinc-900/70 border border-zinc-800 rounded-xl p-5 flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold text-zinc-200">2. Enter Unlimited Text</h2>
              <span className="text-xs text-zinc-400">{wordCount} words</span>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 bg-zinc-950/70 border border-zinc-800 rounded-lg px-3.5 py-2.5">
  <span className="text-xs text-zinc-400">
    Expressiveness / Emotion: <strong className="text-emerald-400">{temperature.toFixed(1)}</strong>
  </span>
  <div className="flex items-center gap-2">
    {[
      { label: "Calm", val: 0.2 },
      { label: "Natural", val: 0.5 },
      { label: "Expressive", val: 0.8 },
      { label: "Dramatic", val: 1.0 },
    ].map((preset) => (
      <button
        key={preset.label}
        type="button"
        onClick={() => setTemperature(preset.val)}
        className={`px-2.5 py-1 text-xs rounded-md transition ${
          temperature === preset.val
            ? "bg-emerald-500 text-zinc-950 font-semibold"
            : "bg-zinc-800 text-zinc-300 hover:bg-zinc-700"
        }`}
      >
        {preset.label}
      </button>
    ))}
  </div>
</div>

            <textarea
              rows={9}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={
                mode === "hinglish"
                  ? "Hello, नमस्ते! यहाँ अपना Hindi या Hinglish text लिखें..."
                  : "Paste any amount of text here..."
              }
              className="w-full flex-1 bg-zinc-950 border border-zinc-700 rounded-lg p-3.5 text-sm leading-relaxed focus:outline-none focus:border-emerald-500"
            />

            <div className="flex items-center justify-between gap-3">
              <p className="text-xs text-zinc-400 truncate">{status}</p>
              <button
                onClick={handleGenerate}
                disabled={isGenerating || !text.trim()}
                className="px-5 py-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-zinc-950 font-semibold text-sm flex items-center gap-2 shrink-0"
              >
                {isGenerating && <Loader2 className="w-4 h-4 animate-spin" />}
                {isGenerating ? "Generating..." : "Generate Speech"}
              </button>
            </div>

            {audioUrl && (
              <div className="bg-zinc-950 border border-zinc-800 rounded-lg p-3 flex flex-col sm:flex-row items-center gap-3">
                <audio controls src={audioUrl} className="w-full h-10" />
                <a
                  href={audioUrl}
                  download={`voice-${selectedVoice}.wav`}
                  className="px-4 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-sm font-medium flex items-center gap-1.5 shrink-0"
                >
                  <Download className="w-4 h-4" /> Download
                </a>
              </div>
            )}
          </section>
        </div>
      </div>
    </main>
  );
}