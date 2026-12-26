"use client";

import { useRef, useState } from "react";
import { Loader2, Mic, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { parseVoiceTransaction } from "@/actions/sarvam";

const VOICE_LANGUAGES = [
  { code: "unknown", label: "Auto-detect" },
  { code: "hi-IN", label: "हिन्दी (Hindi)" },
  { code: "mr-IN", label: "मराठी (Marathi)" },
  { code: "en-IN", label: "English (India)" },
  { code: "bn-IN", label: "বাংলা (Bengali)" },
  { code: "ta-IN", label: "தமிழ் (Tamil)" },
  { code: "te-IN", label: "తెలుగు (Telugu)" },
  { code: "gu-IN", label: "ગુજરાતી (Gujarati)" },
  { code: "kn-IN", label: "ಕನ್ನಡ (Kannada)" },
];

export function VoiceExpenseInput({ onVoiceComplete }) {
  const [recording, setRecording] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [languageCode, setLanguageCode] = useState("unknown");
  const [lastTranscript, setLastTranscript] = useState("");
  const mediaRecorderRef = useRef(null);
  const chunksRef = useRef([]);

  const stopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    }
    setRecording(false);
  };

  const startRecording = async () => {
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      toast.error("Voice recording is not supported in this browser.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      chunksRef.current = [];

      recorder.ondataavailable = (event) => {
        if (event.data?.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((track) => track.stop());
        const blob = new Blob(chunksRef.current, {
          type: recorder.mimeType || "audio/webm",
        });

        if (blob.size === 0) {
          toast.error("No audio captured. Please try again.");
          return;
        }

        setProcessing(true);
        try {
          const formData = new FormData();
          formData.append("audio", blob, "expense.webm");
          formData.append("languageCode", languageCode);

          const result = await parseVoiceTransaction(formData);
          if (!result?.success) {
            toast.error(result?.error || "Could not process voice note.");
            return;
          }

          setLastTranscript(result.transcript);
          onVoiceComplete?.(result.transaction);
          toast.success(`Filled from voice: "${result.transcript}"`);
        } catch (error) {
          toast.error(error.message || "Voice processing failed.");
        } finally {
          setProcessing(false);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
      toast.info("Speak now (e.g., 'Chai and snacks 120 rupees')");
    } catch (error) {
      toast.error("Microphone permission denied or unavailable.");
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-col sm:flex-row gap-2">
        <Select
          value={languageCode}
          onValueChange={setLanguageCode}
          disabled={recording || processing}
        >
          <SelectTrigger className="sm:w-48 h-10">
            <SelectValue placeholder="Language" />
          </SelectTrigger>
          <SelectContent>
            {VOICE_LANGUAGES.map((lang) => (
              <SelectItem key={lang.code} value={lang.code}>
                {lang.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Button
          type="button"
          variant={recording ? "destructive" : "outline"}
          className="flex-1 h-10"
          onClick={recording ? stopRecording : startRecording}
          disabled={processing}
        >
          {processing ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              <span>Transcribing with Sarvam Saaras...</span>
            </>
          ) : recording ? (
            <>
              <Square className="mr-2 h-4 w-4 fill-current" />
              <span>Stop Recording</span>
            </>
          ) : (
            <>
              <Mic className="mr-2 h-4 w-4 text-blue-600" />
              <span>Log by Voice (Sarvam Indic AI)</span>
            </>
          )}
        </Button>
      </div>

      {lastTranscript && (
        <p className="text-xs text-muted-foreground">
          Last transcript: <span className="italic">&ldquo;{lastTranscript}&rdquo;</span>
        </p>
      )}
    </div>
  );
}
