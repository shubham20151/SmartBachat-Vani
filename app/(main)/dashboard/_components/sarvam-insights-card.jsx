"use client";

import { useRef, useState } from "react";
import { Loader2, Sparkles, Volume2, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { getSavingsInsights, speakInsights } from "@/actions/sarvam";

const INSIGHT_LANGUAGES = [
  { code: "en-IN", label: "English (India)" },
  { code: "hi-IN", label: "हिन्दी (Hindi)" },
  { code: "mr-IN", label: "मराठी (Marathi)" },
  { code: "bn-IN", label: "বাংলা (Bengali)" },
  { code: "ta-IN", label: "தமிழ் (Tamil)" },
  { code: "te-IN", label: "తెలుగు (Telugu)" },
  { code: "gu-IN", label: "ગુજરાતી (Gujarati)" },
  { code: "kn-IN", label: "ಕನ್ನಡ (Kannada)" },
];

export function SarvamInsightsCard() {
  const [languageCode, setLanguageCode] = useState("hi-IN");
  const [loading, setLoading] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [insights, setInsights] = useState("");
  const audioRef = useRef(null);

  const stopAudio = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
    setPlaying(false);
  };

  const handleAnalyze = async () => {
    stopAudio();
    setLoading(true);
    try {
      const result = await getSavingsInsights(languageCode);
      if (!result?.success) {
        toast.error(result?.error || "Could not load Sarvam insights.");
        return;
      }
      setInsights(result.insights);
    } catch (error) {
      toast.error(error.message || "Failed to analyze spending.");
    } finally {
      setLoading(false);
    }
  };

  const handleListen = async () => {
    if (playing) {
      stopAudio();
      return;
    }
    if (!insights) return;

    setSpeaking(true);
    try {
      const result = await speakInsights(insights, languageCode);
      if (!result?.success) {
        toast.error(result?.error || "Could not generate voice summary.");
        return;
      }

      const audioSrc = `data:${result.mimeType};base64,${result.audioBase64}`;
      const audio = new Audio(audioSrc);
      audioRef.current = audio;

      audio.onended = () => setPlaying(false);
      audio.onerror = () => {
        setPlaying(false);
        toast.error("Could not play audio summary.");
      };

      setPlaying(true);
      await audio.play();
    } catch (error) {
      setPlaying(false);
      toast.error(error.message || "Audio playback failed.");
    } finally {
      setSpeaking(false);
    }
  };

  return (
    <Card className="border-blue-100 bg-gradient-to-br from-blue-50/60 via-white to-indigo-50/40">
      <CardHeader className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3">
        <div className="flex items-center gap-2">
          <Sparkles className="h-5 w-5 text-blue-600" />
          <CardTitle className="text-base font-semibold">
            SmartBachat Vani Coach (Sarvam AI)
          </CardTitle>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Select
            value={languageCode}
            onValueChange={(value) => {
              stopAudio();
              setLanguageCode(value);
            }}
            disabled={loading || speaking}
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
            <Button
              size="sm"
              variant="outline"
              onClick={handleListen}
              disabled={speaking}
              className="bg-white"
            >
              {speaking ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Loading Voice...
                </>
              ) : playing ? (
                <>
                  <Square className="mr-2 h-4 w-4 fill-current" />
                  Stop
                </>
              ) : (
                <>
                  <Volume2 className="mr-2 h-4 w-4 text-blue-600" />
                  Listen (Bulbul)
                </>
              )}
            </Button>
          )}
        </div>
      </CardHeader>

      <CardContent>
        {insights ? (
          <div className="text-sm leading-relaxed text-slate-800 whitespace-pre-line">
            {insights}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            Pick your preferred Indian language and click{" "}
            <span className="font-medium text-slate-700">Find Leaks &amp; Tips</span>{" "}
            to get a spoken savings check-in powered by Sarvam-105B and Bulbul v3.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
