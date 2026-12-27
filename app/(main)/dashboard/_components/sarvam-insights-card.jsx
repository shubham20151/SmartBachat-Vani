"use client";

import { useEffect, useRef, useState } from "react";
import {
  Gauge,
  Languages,
  Loader2,
  MessageSquareText,
  Mic,
  MicOff,
  Send,
  Sparkles,
  Square,
  Trash2,
  Volume2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import {
  analyzeSpendRiskWithPrism,
  askSavingsCoach,
  getSavingsInsights,
  speakInsights,
  transcribeCoachQuestion,
  translateWithMayura,
} from "@/actions/sarvam";

const INSIGHT_LANGUAGES = [
  { code: "en-IN", label: "English (India)" },
  { code: "hi-IN", label: "हिन्दी (Hindi)" },
  { code: "mr-IN", label: "मराठी (Marathi)" },
  { code: "bn-IN", label: "বাংলা (Bengali)" },
  { code: "ta-IN", label: "தமிழ் (Tamil)" },
  { code: "te-IN", label: "తెలుగు (Telugu)" },
  { code: "gu-IN", label: "ગુજરાતી (Gujarati)" },
  { code: "kn-IN", label: "ಕನ್ನಡ (Kannada)" },
  { code: "ml-IN", label: "മലയാളം (Malayalam)" },
  { code: "pa-IN", label: "ਪੰਜਾਬੀ (Punjabi)" },
  { code: "od-IN", label: "ଓଡ଼ିଆ (Odia)" },
];

const QUICK_PROMPTS = [
  "Where can I save ₹2,000 this month?",
  "Essential vs non-essential spend?",
  "Any recurring bills to review?",
  "How is my budget looking?",
];

const LEAK_LABELS = {
  non_essential: "Non-Essential Wants",
  recurring: "Recurring Bills",
  budget: "Budget Pace",
  healthy: "Balanced Spend",
};

const ACTIVE_MODELS = [
  "Document AI",
  "Saaras v4",
  "Sarvam-105B",
  "Bulbul v3",
  "Mayura v1",
  "Sarvam Prism",
];

export function SarvamInsightsCard() {
  const [languageCode, setLanguageCode] = useState("hi-IN");
  const [loading, setLoading] = useState(false);
  const [insights, setInsights] = useState("");

  // Sarvam Prism (Decisions API) state
  const [prismLoading, setPrismLoading] = useState(false);
  const [prismResult, setPrismResult] = useState(null);

  // Mayura translation state
  const [translatingId, setTranslatingId] = useState(null);

  // Interactive Q&A state
  const [question, setQuestion] = useState("");
  const [asking, setAsking] = useState(false);
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [messages, setMessages] = useState([]);

  // Shared Bulbul v3 audio playback state
  const [speakingId, setSpeakingId] = useState(null);
  const [playingId, setPlayingId] = useState(null);
  const audioRef = useRef(null);
  const mediaRecorderRef = useRef(null);
  const audioChunksRef = useRef([]);
  const chatEndRef = useRef(null);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [messages, asking]);

  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
      }
      if (mediaRecorderRef.current?.state === "recording") {
        mediaRecorderRef.current.stop();
      }
    };
  }, []);

  const stopAudio = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
    setPlayingId(null);
    setSpeakingId(null);
  };

  const playTts = async (id, text) => {
    if (playingId === id) {
      stopAudio();
      return;
    }
    if (!text) return;

    stopAudio();
    setSpeakingId(id);
    try {
      const result = await speakInsights(text, languageCode);
      if (!result?.success) {
        toast.error(result?.error || "Could not generate voice reply.");
        setSpeakingId(null);
        return;
      }

      const audioSrc = `data:${result.mimeType};base64,${result.audioBase64}`;
      const audio = new Audio(audioSrc);
      audioRef.current = audio;

      audio.onended = () => setPlayingId(null);
      audio.onerror = () => {
        setPlayingId(null);
        toast.error("Could not play audio.");
      };

      setSpeakingId(null);
      setPlayingId(id);
      await audio.play();
    } catch (error) {
      setSpeakingId(null);
      setPlayingId(null);
      toast.error(error.message || "Audio playback failed.");
    }
  };

  const handlePrismCheck = async () => {
    setPrismLoading(true);
    try {
      const result = await analyzeSpendRiskWithPrism();
      if (!result?.success) {
        toast.error(result?.error || "Could not run Sarvam Prism check.");
        return;
      }
      setPrismResult(result);
    } catch (error) {
      toast.error(error.message || "Prism health check failed.");
    } finally {
      setPrismLoading(false);
    }
  };

  const handleAnalyze = async () => {
    stopAudio();
    setLoading(true);
    try {
      const [insightsRes, prismRes] = await Promise.all([
        getSavingsInsights(languageCode),
        analyzeSpendRiskWithPrism().catch(() => null),
      ]);
      if (!insightsRes?.success) {
        toast.error(insightsRes?.error || "Could not load Sarvam insights.");
        return;
      }
      setInsights(insightsRes.insights);
      if (prismRes?.success) {
        setPrismResult(prismRes);
      }
    } catch (error) {
      toast.error(error.message || "Failed to analyze spending.");
    } finally {
      setLoading(false);
    }
  };

  const handleTranslateText = async (id, text, onTranslated) => {
    if (!text) return;
    stopAudio();
    setTranslatingId(id);
    try {
      const result = await translateWithMayura({
        text,
        targetLanguageCode: languageCode,
        sourceLanguageCode: "auto",
      });
      if (!result?.success) {
        toast.error(result?.error || "Mayura translation failed.");
        return;
      }
      onTranslated(result.translatedText);
      toast.success("Translated with Sarvam Mayura v1");
    } catch (error) {
      toast.error(error.message || "Translation failed.");
    } finally {
      setTranslatingId(null);
    }
  };

  const submitQuestion = async (rawQuestion) => {
    const clean = String(rawQuestion || "").trim();
    if (!clean || asking) return;

    stopAudio();
    const userMsg = {
      id: `u-${Date.now()}`,
      role: "user",
      content: clean,
    };
    setMessages((prev) => [...prev, userMsg]);
    setQuestion("");
    setAsking(true);

    try {
      const result = await askSavingsCoach({
        question: clean,
        languageCode,
        history: messages.map((m) => ({ role: m.role, content: m.content })),
      });

      if (!result?.success) {
        toast.error(result?.error || "Coach could not answer right now.");
        return;
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: "assistant",
          content: result.answer,
        },
      ]);
    } catch (error) {
      toast.error(error.message || "Failed to reach SmartBachat Vani Coach.");
    } finally {
      setAsking(false);
    }
  };

  const handleFormSubmit = (e) => {
    e.preventDefault();
    submitQuestion(question);
  };

  const startVoiceQuestion = async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      toast.error("Voice recording is not supported in this browser.");
      return;
    }

    try {
      stopAudio();
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : "audio/webm";
      const recorder = new MediaRecorder(stream, { mimeType });
      mediaRecorderRef.current = recorder;
      audioChunksRef.current = [];

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((track) => track.stop());
        const blob = new Blob(audioChunksRef.current, { type: mimeType });
        if (blob.size < 500) {
          toast.error("Recording was too short. Please try again.");
          return;
        }

        setTranscribing(true);
        try {
          const formData = new FormData();
          formData.append("audio", blob, "coach-question.webm");
          formData.append("languageCode", languageCode);

          const result = await transcribeCoachQuestion(formData);
          if (!result?.success) {
            toast.error(result?.error || "Could not transcribe voice note.");
            return;
          }

          await submitQuestion(result.transcript);
        } catch (error) {
          toast.error(error.message || "Voice processing failed.");
        } finally {
          setTranscribing(false);
        }
      };

      recorder.start();
      setRecording(true);
    } catch (error) {
      toast.error(
        error?.name === "NotAllowedError"
          ? "Microphone permission denied."
          : "Could not start recording."
      );
    }
  };

  const stopVoiceQuestion = () => {
    if (mediaRecorderRef.current?.state === "recording") {
      mediaRecorderRef.current.stop();
    }
    setRecording(false);
  };

  return (
    <Card className="border-blue-100 bg-gradient-to-br from-blue-50/60 via-white to-indigo-50/40">
      <CardHeader className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 pb-3">
        <div className="flex items-center gap-2">
          <Sparkles className="h-5 w-5 text-blue-600" />
          <CardTitle className="text-base font-semibold">
            SmartBachat Vani Coach (Sarvam AI Suite)
          </CardTitle>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Select
            value={languageCode}
            onValueChange={(value) => {
              stopAudio();
              setLanguageCode(value);
            }}
            disabled={
              loading ||
              speakingId !== null ||
              translatingId !== null ||
              recording ||
              transcribing
            }
          >
            <SelectTrigger className="w-40 h-9 bg-white">
              <SelectValue placeholder="Language" />
            </SelectTrigger>
            <SelectContent>
              {INSIGHT_LANGUAGES.map((lang) => (
                <SelectItem key={lang.code} value={lang.code}>
                  {lang.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Button
            size="sm"
            variant="outline"
            onClick={handlePrismCheck}
            disabled={prismLoading || loading}
            className="bg-white"
          >
            {prismLoading ? (
              <>
                <Loader2 className="mr-1.5 h-4 w-4 animate-spin text-indigo-600" />
                Scoring...
              </>
            ) : (
              <>
                <Gauge className="mr-1.5 h-4 w-4 text-indigo-600" />
                Prism Risk Check
              </>
            )}
          </Button>

          <Button
            size="sm"
            onClick={handleAnalyze}
            disabled={loading}
            className="bg-blue-600 hover:bg-blue-700 text-white"
          >
            {loading ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Analyzing...
              </>
            ) : (
              "Find Leaks & Tips"
            )}
          </Button>

          {insights && (
            <>
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  handleTranslateText("summary", insights, setInsights)
                }
                disabled={translatingId === "summary"}
                className="bg-white"
              >
                {translatingId === "summary" ? (
                  <>
                    <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                    Translating...
                  </>
                ) : (
                  <>
                    <Languages className="mr-1.5 h-4 w-4 text-emerald-600" />
                    Translate (Mayura)
                  </>
                )}
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => playTts("summary", insights)}
                disabled={speakingId === "summary"}
                className="bg-white"
              >
                {speakingId === "summary" ? (
                  <>
                    <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                    Loading Voice...
                  </>
                ) : playingId === "summary" ? (
                  <>
                    <Square className="mr-1.5 h-4 w-4 fill-current" />
                    Stop
                  </>
                ) : (
                  <>
                    <Volume2 className="mr-1.5 h-4 w-4 text-blue-600" />
                    Listen (Bulbul)
                  </>
                )}
              </Button>
            </>
          )}
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {/* Sarvam Prism Risk & Health Strip */}
        {prismResult && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="rounded-lg border border-indigo-100 bg-white/90 px-3.5 py-2.5">
              <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
                Overspend Risk (Prism)
              </p>
              <p
                className={`text-lg font-bold ${
                  (prismResult.riskProbability ?? 0) >= 65
                    ? "text-red-600"
                    : (prismResult.riskProbability ?? 0) >= 35
                      ? "text-amber-600"
                      : "text-emerald-600"
                }`}
              >
                {prismResult.riskProbability !== null
                  ? `${prismResult.riskProbability}%`
                  : "—"}
              </p>
            </div>
            <div className="rounded-lg border border-indigo-100 bg-white/90 px-3.5 py-2.5">
              <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
                Primary Focus Area
              </p>
              <p className="text-sm font-semibold text-slate-800 mt-0.5">
                {LEAK_LABELS[prismResult.primaryLeak] ||
                  prismResult.primaryLeak ||
                  "—"}
              </p>
            </div>
            <div className="rounded-lg border border-indigo-100 bg-white/90 px-3.5 py-2.5">
              <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">
                Savings Health
              </p>
              <p className="text-sm font-semibold capitalize text-indigo-700 mt-0.5">
                {prismResult.savingsHealth !== null &&
                prismResult.savingsHealth !== undefined
                  ? String(prismResult.savingsHealth)
                  : "—"}
              </p>
            </div>
          </div>
        )}

        {/* Monthly check-in summary */}
        {insights ? (
          <div className="rounded-lg border border-blue-100 bg-white/80 p-4 text-sm leading-relaxed text-slate-800 whitespace-pre-line">
            {insights}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            Run <span className="font-medium text-slate-700">Prism Risk Check</span>{" "}
            for instant overspend scoring, click{" "}
            <span className="font-medium text-slate-700">Find Leaks &amp; Tips</span>{" "}
            for a monthly summary, or ask a question below in text or Indic voice.
          </p>
        )}

        {/* Interactive Voice / Text Q&A Coach */}
        <div className="rounded-xl border border-slate-200/80 bg-white/90 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-medium text-slate-800">
              <MessageSquareText className="h-4 w-4 text-blue-600" />
              <span>Ask Vani (Text or Indic Voice)</span>
            </div>
            {messages.length > 0 && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 px-2 text-xs text-muted-foreground hover:text-slate-900"
                onClick={() => {
                  stopAudio();
                  setMessages([]);
                }}
              >
                <Trash2 className="mr-1 h-3.5 w-3.5" />
                Clear
              </Button>
            )}
          </div>

          {/* Quick prompts */}
          <div className="flex flex-wrap gap-2">
            {QUICK_PROMPTS.map((prompt) => (
              <button
                key={prompt}
                type="button"
                disabled={asking || recording || transcribing}
                onClick={() => submitQuestion(prompt)}
                className="rounded-full border border-blue-100 bg-blue-50/70 px-3 py-1 text-xs font-medium text-blue-700 transition hover:bg-blue-100 disabled:opacity-50"
              >
                {prompt}
              </button>
            ))}
          </div>

          {/* Conversation thread */}
          {messages.length > 0 && (
            <div className="max-h-64 overflow-y-auto space-y-3 pr-1 pt-1">
              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex ${
                    msg.role === "user" ? "justify-end" : "justify-start"
                  }`}
                >
                  <div
                    className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed ${
                      msg.role === "user"
                        ? "bg-blue-600 text-white"
                        : "bg-slate-100 text-slate-800 border border-slate-200/70"
                    }`}
                  >
                    <p className="whitespace-pre-line">{msg.content}</p>
                    {msg.role === "assistant" && (
                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-7 px-2.5 text-xs bg-white"
                          disabled={translatingId === msg.id}
                          onClick={() =>
                            handleTranslateText(msg.id, msg.content, (tr) => {
                              setMessages((prev) =>
                                prev.map((m) =>
                                  m.id === msg.id ? { ...m, content: tr } : m
                                )
                              );
                            })
                          }
                        >
                          {translatingId === msg.id ? (
                            <Loader2 className="mr-1.5 h-3 w-3 animate-spin" />
                          ) : (
                            <Languages className="mr-1.5 h-3 w-3 text-emerald-600" />
                          )}
                          Translate
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-7 px-2.5 text-xs bg-white"
                          disabled={speakingId === msg.id}
                          onClick={() => playTts(msg.id, msg.content)}
                        >
                          {speakingId === msg.id ? (
                            <>
                              <Loader2 className="mr-1.5 h-3 w-3 animate-spin" />
                              Loading...
                            </>
                          ) : playingId === msg.id ? (
                            <>
                              <Square className="mr-1.5 h-3 w-3 fill-current" />
                              Stop
                            </>
                          ) : (
                            <>
                              <Volume2 className="mr-1.5 h-3 w-3 text-blue-600" />
                              Listen
                            </>
                          )}
                        </Button>
                      </div>
                    )}
                  </div>
                </div>
              ))}
              {asking && (
                <div className="flex justify-start">
                  <div className="inline-flex items-center gap-2 rounded-2xl border border-slate-200/70 bg-slate-100 px-3.5 py-2 text-xs text-slate-600">
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-600" />
                    Thinking with Sarvam-105B...
                  </div>
                </div>
              )}
              <div ref={chatEndRef} />
            </div>
          )}

          {/* Input + Voice button */}
          <form onSubmit={handleFormSubmit} className="flex items-center gap-2">
            <Input
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder={
                recording
                  ? "Listening... click stop when done"
                  : transcribing
                    ? "Transcribing with Saaras v4..."
                    : "Ask about your budget, food spend, or savings..."
              }
              disabled={asking || recording || transcribing}
              className="bg-white"
            />
            <Button
              type="button"
              variant={recording ? "destructive" : "outline"}
              size="icon"
              onClick={recording ? stopVoiceQuestion : startVoiceQuestion}
              disabled={asking || transcribing}
              title={recording ? "Stop recording" : "Ask by voice (Saaras v4)"}
              className="shrink-0"
            >
              {transcribing ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : recording ? (
                <MicOff className="h-4 w-4" />
              ) : (
                <Mic className="h-4 w-4 text-blue-600" />
              )}
            </Button>
            <Button
              type="submit"
              size="icon"
              disabled={!question.trim() || asking || recording || transcribing}
              className="shrink-0 bg-blue-600 hover:bg-blue-700 text-white"
              title="Send question"
            >
              {asking ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
            </Button>
          </form>
        </div>

        {/* Active Sarvam Model Stack Strip */}
        <div className="flex flex-wrap items-center gap-1.5 pt-1">
          <span className="text-[11px] font-medium text-slate-500 mr-1">
            Active Sarvam stack:
          </span>
          {ACTIVE_MODELS.map((model) => (
            <span
              key={model}
              className="rounded-full border border-blue-100 bg-white px-2.5 py-0.5 text-[11px] font-medium text-slate-600"
            >
              {model}
            </span>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
