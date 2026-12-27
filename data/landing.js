import {
  Mic,
  Receipt,
  PieChart,
  Sparkles,
  Volume2,
  Languages,
  Upload,
  Gauge,
} from "lucide-react";

// Real Product Capability Stats
export const statsData = [
  {
    value: "6",
    label: "Sarvam AI Models Live",
  },
  {
    value: "11+",
    label: "Indic Languages Supported",
  },
  {
    value: "10 MB",
    label: "PDF & Image Receipt Scan",
  },
  {
    value: "15",
    label: "Smart Expense Categories",
  },
];

// Core SmartBachat Vani Features (Showcasing all 6 Sarvam Models)
export const featuresData = [
  {
    icon: <Receipt className="h-8 w-8 text-blue-600" />,
    title: "Sarvam Document AI Scanner",
    description:
      "Upload any bill image or PDF up to 10 MB. Extracts amount, date, merchant, and normalized expense category automatically.",
  },
  {
    icon: <Mic className="h-8 w-8 text-blue-600" />,
    title: "Indic Voice Logging (Saaras v4)",
    description:
      "Speak in English, Hindi, or Hinglish using Saaras v4 codemix STT and auto-fill your entire transaction form in seconds.",
  },
  {
    icon: <Gauge className="h-8 w-8 text-blue-600" />,
    title: "Leak Risk Engine (Sarvam Prism)",
    description:
      "Single-pass System-1 Decisions API scores your overspend risk probability, savings health score, and priority leak category.",
  },
  {
    icon: <Sparkles className="h-8 w-8 text-blue-600" />,
    title: "AI Savings Coach (Sarvam-105B)",
    description:
      "Ask questions in text or voice and get practical, personalized savings advice grounded in your real monthly transactions.",
  },
  {
    icon: <Languages className="h-8 w-8 text-blue-600" />,
    title: "Instant Translation (Mayura v1)",
    description:
      "Translate insights and coach replies across 11 Indian languages with one click while keeping rupee amounts accurate.",
  },
  {
    icon: <Volume2 className="h-8 w-8 text-blue-600" />,
    title: "Spoken Insights (Bulbul v3)",
    description:
      "Listen to your monthly summary and coach replies out loud in natural Indian neural speech right on the dashboard.",
  },
];

// How It Works Data
export const howItWorksData = [
  {
    icon: <Upload className="h-8 w-8 text-blue-600" />,
    title: "1. Scan a Bill or Speak",
    description:
      "Drop a receipt PDF/photo (Document AI) or record a voice note in your language (Saaras v4) to auto-fill transactions.",
  },
  {
    icon: <PieChart className="h-8 w-8 text-blue-600" />,
    title: "2. Score Leaks with Prism",
    description:
      "Track Essential vs. Non-Essential spend with Sarvam Prism risk scoring and recurring bill monitoring.",
  },
  {
    icon: <Volume2 className="h-8 w-8 text-blue-600" />,
    title: "3. Translate, Ask & Listen",
    description:
      "Chat with Sarvam-105B, translate with Mayura v1, and hear actionable savings guidance spoken aloud by Bulbul v3.",
  },
];
