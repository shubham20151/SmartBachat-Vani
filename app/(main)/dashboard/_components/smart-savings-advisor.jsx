"use client";

import { useEffect, useRef, useState } from "react";
import {
  BadgePercent,
  ExternalLink,
  Globe,
  Languages,
  Loader2,
  Mic,
  MicOff,
  PiggyBank,
  ShoppingBag,
  Sparkles,
  Square,
  Users,
  Volume2,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { AiResponseText } from "@/components/ai-response-text";
import {
  getSmartSavingsAdvice,
  transcribeDealQuery,
} from "@/actions/savings-advisor";
import { speakInsights, translateWithMayura } from "@/actions/sarvam";

const QUICK_IDEAS = [
  { label: "1 Burger Best Deal", item: "mere ko 1 burger lena hai", amount: "", people: "2", sub: false },
  { label: "Pizza Party Combo", item: "Pizza combo order", amount: "800", people: "3", sub: false },
  { label: "Netflix Family", item: "Netflix Family Plan", amount: "649", people: "3", sub: true },
  { label: "Monthly Groceries", item: "DMart groceries bulk order", amount: "2400", people: "3", sub: false },
];

const LANGUAGES = [
  { code: "hi-IN", label: "हिन्दी (Hindi)" },
  { code: "en-IN", label: "English (India)" },
  { code: "mr-IN", label: "मराठी (Marathi)" },
  { code: "bn-IN", label: "বাংলা (Bengali)" },
  { code: "ta-IN", label: "தமிழ் (Tamil)" },
  { code: "te-IN", label: "తెలుగు (Telugu)" },
  { code: "gu-IN", label: "ગુજરાતી (Gujarati)" },
  { code: "kn-IN", label: "ಕನ್ನಡ (Kannada)" },
];

export function SmartSavingsAdvisor() {
  const [item, setItem] = useState("");
  const [amountRupees, setAmountRupees] = useState("");
  const [participantsCount, setParticipantsCount] = useState("2");
  const [isSubscription, setIsSubscription] = useState(false);
  const [languageCode, setLanguageCode] = useState("hi-IN");

  const [loading, setLoading] = useState(false);
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);

  const [result, setResult] = useState(null);
  const [adviceText, setAdviceText] = useState("");
  const [translating, setTranslating] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [playing, setPlaying] = useState(false);

  const audioRef = useRef(null);
  const mediaRecorderRef = useRef(null);
  const audioChunksRef = useRef([]);

  useEffect(() => {
    return () => {
      if (audioRef.current) audioRef.current.pause();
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
    setPlaying(false);
    setSpeaking(false);
  };

  const runAdvisor = async (overrides = null) => {
    const rawItem = overrides?.item ?? item;
    const rawAmount = overrides?.amount ?? amountRupees;
    const parsedAmt = Number(rawAmount);

    const payload = {
      item: rawItem,
      amountRupees:
        rawAmount !== "" && Number.isFinite(parsedAmt) && parsedAmt > 0
          ? parsedAmt
          : null,
      participantsCount: Number(overrides?.people ?? participantsCount) || 2,
      isSubscription: overrides?.sub ?? isSubscription,
      languageCode,
    };

    if (!payload.item.trim()) {
      toast.error("Speak or type what you want to buy (e.g. 1 burger lena hai).");
      return;
    }

    stopAudio();
    setLoading(true);
    try {
      const res = await getSmartSavingsAdvice(payload);
      if (!res?.success) {
        toast.error(res?.error || "Could not research deals right now.");
        return;
      }
      setResult(res.advisory);
      setAdviceText(res.aiAdvice);
    } catch (error) {
      toast.error(error.message || "Failed to research deals.");
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    runAdvisor();
  };

  const handleQuickIdea = (idea) => {
    setItem(idea.item);
    setAmountRupees(idea.amount);
    setParticipantsCount(idea.people);
    setIsSubscription(idea.sub);
    runAdvisor(idea);
  };

  const startVoiceSearch = async () => {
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
        if (event.data.size > 0) audioChunksRef.current.push(event.data);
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
          formData.append("audio", blob, "deal-query.webm");
          formData.append("languageCode", languageCode);

          const res = await transcribeDealQuery(formData);
          if (!res?.success) {
            toast.error(res?.error || "Could not transcribe voice request.");
            return;
          }

          setItem(res.transcript);
          await runAdvisor({ item: res.transcript });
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

  const stopVoiceSearch = () => {
    if (mediaRecorderRef.current?.state === "recording") {
      mediaRecorderRef.current.stop();
    }
    setRecording(false);
  };

  const handleTranslate = async () => {
    if (!adviceText) return;
    stopAudio();
    setTranslating(true);
    try {
      const res = await translateWithMayura({
        text: adviceText,
        targetLanguageCode: languageCode,
        sourceLanguageCode: "auto",
      });
      if (!res?.success) {
        toast.error(res?.error || "Translation failed.");
        return;
      }
      setAdviceText(res.translatedText);
      toast.success("Translated with Sarvam Mayura v1");
    } catch (error) {
      toast.error(error.message || "Translation failed.");
    } finally {
      setTranslating(false);
    }
  };

  const handleListen = async () => {
    if (playing) {
      stopAudio();
      return;
    }
    if (!adviceText) return;
    stopAudio();
    setSpeaking(true);
    try {
      const res = await speakInsights(adviceText, languageCode);
      if (!res?.success) {
        toast.error(res?.error || "Could not generate voice audio.");
        setSpeaking(false);
        return;
      }
      const audio = new Audio(`data:${res.mimeType};base64,${res.audioBase64}`);
      audioRef.current = audio;
      audio.onended = () => setPlaying(false);
      audio.onerror = () => {
        setPlaying(false);
        toast.error("Audio playback failed.");
      };
      setSpeaking(false);
      setPlaying(true);
      await audio.play();
    } catch (error) {
      setSpeaking(false);
      setPlaying(false);
      toast.error(error.message || "Audio playback failed.");
    }
  };

  return (
    <Card className="border-emerald-200/80 bg-gradient-to-br from-emerald-50/50 via-white to-blue-50/30">
      <CardHeader className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3">
        <div className="flex items-center gap-2">
          <PiggyBank className="h-5 w-5 text-emerald-600" />
          <div>
            <CardTitle className="text-base font-semibold">
              Voice Deal Researcher &amp; Split-Savings Advisor
            </CardTitle>
            <p className="text-xs text-muted-foreground mt-0.5">
              Speak &ldquo;mere ko 1 burger lena hai&rdquo; — AI researches live web offers &amp; calculates exact split savings
            </p>
          </div>
        </div>

        <Select
          value={languageCode}
          onValueChange={(value) => {
            stopAudio();
            setLanguageCode(value);
          }}
        >
          <SelectTrigger className="w-40 h-9 bg-white">
            <SelectValue placeholder="Language" />
          </SelectTrigger>
          <SelectContent>
            {LANGUAGES.map((lang) => (
              <SelectItem key={lang.code} value={lang.code}>
                {lang.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </CardHeader>

      <CardContent className="space-y-4">
        {/* Quick example chips */}
        <div className="flex flex-wrap gap-2">
          {QUICK_IDEAS.map((idea) => (
            <button
              key={idea.label}
              type="button"
              disabled={loading || recording || transcribing}
              onClick={() => handleQuickIdea(idea)}
              className="rounded-full border border-emerald-200 bg-white px-3 py-1 text-xs font-medium text-emerald-700 transition hover:bg-emerald-50 disabled:opacity-50"
            >
              {idea.label}
              {idea.amount ? ` (₹${idea.amount})` : ""}
            </button>
          ))}
        </div>

        {/* Input Form with Voice Mic Button */}
        <form onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
          <div className="sm:col-span-5 space-y-1">
            <label className="text-xs font-medium text-slate-700">
              Speak or type what you want to buy
            </label>
            <div className="flex gap-2">
              <Input
                value={item}
                onChange={(e) => setItem(e.target.value)}
                placeholder={
                  recording
                    ? "Listening... click stop when done"
                    : transcribing
                      ? "Transcribing with Saaras v4..."
                      : "e.g. mere ko 1 burger lena hai"
                }
                disabled={recording || transcribing}
                className="bg-white"
              />
              <Button
                type="button"
                variant={recording ? "destructive" : "outline"}
                size="icon"
                onClick={recording ? stopVoiceSearch : startVoiceSearch}
                disabled={loading || transcribing}
                title={recording ? "Stop recording" : "Speak what you want to buy (Saaras v4)"}
                className="shrink-0 bg-white"
              >
                {transcribing ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : recording ? (
                  <MicOff className="h-4 w-4" />
                ) : (
                  <Mic className="h-4 w-4 text-emerald-600" />
                )}
              </Button>
            </div>
          </div>

          <div className="sm:col-span-2 space-y-1">
            <label className="text-xs font-medium text-slate-700">
              Price (₹, optional)
            </label>
            <Input
              type="number"
              step="0.01"
              min="1"
              value={amountRupees}
              onChange={(e) => setAmountRupees(e.target.value)}
              placeholder="Auto"
              className="bg-white"
            />
          </div>

          <div className="sm:col-span-2 space-y-1">
            <label className="text-xs font-medium text-slate-700">
              Split People
            </label>
            <Input
              type="number"
              min="1"
              max="20"
              value={participantsCount}
              onChange={(e) => setParticipantsCount(e.target.value)}
              className="bg-white"
            />
          </div>

          <div className="sm:col-span-3">
            <Button
              type="submit"
              disabled={loading || recording || transcribing}
              className="w-full bg-emerald-600 hover:bg-emerald-700 text-white"
            >
              {loading ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Researching...
                </>
              ) : (
                <>
                  <BadgePercent className="mr-2 h-4 w-4" />
                  Find Best Deal
                </>
              )}
            </Button>
          </div>
        </form>

        <div className="flex items-center gap-2">
          <Switch
            checked={isSubscription}
            onCheckedChange={setIsSubscription}
            id="advisor-sub-toggle"
          />
          <label
            htmlFor="advisor-sub-toggle"
            className="text-xs text-slate-600 cursor-pointer"
          >
            This is a monthly subscription (show yearly savings too)
          </label>
        </div>

        {/* Results */}
        {result && (
          <div className="space-y-4 pt-2">
            {/* Sarvam-105B Live Research Recommendation */}
            {adviceText && (
              <div className="rounded-lg border border-blue-100 bg-white p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-blue-700">
                    <Sparkles className="h-3.5 w-3.5" />
                    Best Deal Recommendation (Sarvam-105B + Web Research)
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7 px-2.5 text-xs"
                      disabled={translating}
                      onClick={handleTranslate}
                    >
                      {translating ? (
                        <Loader2 className="mr-1 h-3 w-3 animate-spin" />
                      ) : (
                        <Languages className="mr-1 h-3 w-3 text-emerald-600" />
                      )}
                      Translate
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7 px-2.5 text-xs"
                      disabled={speaking}
                      onClick={handleListen}
                    >
                      {speaking ? (
                        <Loader2 className="mr-1 h-3 w-3 animate-spin" />
                      ) : playing ? (
                        <Square className="mr-1 h-3 w-3 fill-current" />
                      ) : (
                        <Volume2 className="mr-1 h-3 w-3 text-blue-600" />
                      )}
                      {playing ? "Stop" : "Listen"}
                    </Button>
                  </div>
                </div>
                <AiResponseText text={adviceText} accent="emerald" />
              </div>
            )}

            {/* Live Web Search Deal Links */}
            {Array.isArray(result.liveDeals) && result.liveDeals.length > 0 && (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                    <Globe className="h-3.5 w-3.5 text-blue-600" />
                    Live Deals Found Online ({result.liveDeals.length})
                  </div>
                  <span className="text-[11px] text-muted-foreground truncate max-w-xs">
                    Query: {result.searchQuery}
                  </span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {result.liveDeals.map((deal, idx) => (
                    <a
                      key={`${deal.url}-${idx}`}
                      href={deal.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="group rounded-lg border border-slate-200 bg-white p-3 transition hover:border-blue-300 hover:shadow-sm space-y-1"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-xs font-semibold text-blue-700 group-hover:underline line-clamp-1">
                          {deal.title}
                        </p>
                        <ExternalLink className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                      </div>
                      {deal.domain && (
                        <p className="text-[10px] font-medium uppercase tracking-wide text-emerald-700">
                          {deal.domain}
                        </p>
                      )}
                      {deal.snippet && (
                        <p className="text-xs text-slate-600 line-clamp-2 leading-snug">
                          {deal.snippet}
                        </p>
                      )}
                    </a>
                  ))}
                </div>
              </div>
            )}

            {/* Deterministic Split Benefit Strip */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="rounded-lg border border-slate-200 bg-white p-3">
                <p className="text-[11px] font-medium uppercase text-slate-500">
                  Pay Solo{result.isEstimatedAmount ? " (Est.)" : ""}
                </p>
                <p className="text-xl font-bold font-mono text-slate-800 mt-0.5">
                  {result.totalFormatted}
                </p>
              </div>
              <div className="rounded-lg border border-blue-200 bg-blue-50/50 p-3">
                <div className="flex items-center gap-1 text-[11px] font-medium uppercase text-blue-700">
                  <Users className="h-3.5 w-3.5" />
                  Your Split Share ({result.splitSavings.participantsCount})
                </div>
                <p className="text-xl font-bold font-mono text-blue-700 mt-0.5">
                  {result.yourShareFormatted}
                </p>
              </div>
              <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-3">
                <p className="text-[11px] font-medium uppercase text-emerald-700">
                  You Save by Splitting
                </p>
                <p className="text-xl font-bold font-mono text-emerald-700 mt-0.5">
                  {result.savingsFormatted}{" "}
                  <span className="text-xs font-semibold">
                    ({result.splitSavings.savingsPercent}%)
                  </span>
                </p>
                {result.splitSavings.annualSavingsPaise > 0 && (
                  <p className="text-[11px] text-emerald-700 font-medium mt-0.5">
                    ~{result.annualSavingsFormatted} saved / year
                  </p>
                )}
              </div>
            </div>

            {/* Platform Comparison Playbook */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                  <ShoppingBag className="h-3.5 w-3.5 text-emerald-600" />
                  Also Compare These Platforms — {result.categoryLabel}
                </div>
                <Badge variant="outline" className="text-[10px] text-slate-500">
                  {result.researchStatus === "live"
                    ? "Live web links + offer playbook"
                    : "Offer playbook • verify live coupon at checkout"}
                </Badge>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                {result.platforms.map((p) => (
                  <div
                    key={p.name}
                    className="rounded-lg border border-slate-200 bg-white p-3 space-y-1"
                  >
                    <p className="text-sm font-semibold text-slate-900">
                      {p.name}
                    </p>
                    <p className="text-[11px] font-medium text-emerald-700">
                      {p.bestFor}
                    </p>
                    <p className="text-xs text-slate-600 leading-snug">
                      {p.tip}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
