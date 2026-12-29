"use client";

import { useEffect } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { Button } from "./ui/button";

const Spline = dynamic(() => import("./spline-mascot"), {
  ssr: false,
  loading: () => (
    <div className="w-[600px] h-[400px] flex items-center justify-center">
      <div className="h-44 w-44 rounded-3xl bg-gradient-to-br from-blue-50 to-slate-100 animate-pulse border border-slate-100" />
    </div>
  ),
});

const Dash = () => {
  useEffect(() => {
    const originalConsoleError = console.error;
    console.error = function (...args) {
      if (
        typeof args[0] === "string" &&
        args[0].includes("Missing property")
      ) {
        return;
      }
      originalConsoleError.apply(console, args);
    };

    return () => {
      console.error = originalConsoleError;
    };
  }, []);

  return (
    <div className="pb-10 px-4">
      <div className="flex flex-col items-center">
        <span className="mb-4 inline-flex items-center rounded-full border border-blue-200 bg-blue-50 px-4 py-1.5 text-xs sm:text-sm font-semibold text-blue-700">
          Built for the Sarvam Year-End Hackathon • 6 Sarvam Models Live
        </span>
        <h1 className="text-4xl sm:text-6xl md:text-7xl lg:text-[96px] pb-3 font-bold text-center gradient-title leading-tight">
          SmartBachat Vani
        </h1>
        <p className="text-center text-muted-foreground mt-1 max-w-2xl mx-auto text-base sm:text-lg">
          Smart bill, budget &amp; spending-leak tracker powered by Sarvam
          Document AI, Saaras v4, Sarvam-105B, Bulbul v3, Mayura v1, and
          Sarvam Prism.
        </p>

        <div className="mt-7 flex flex-wrap justify-center items-center gap-3">
          <Link href="/dashboard">
            <Button
              size="lg"
              className="bg-blue-600 hover:bg-blue-700 text-white px-8 h-11 hover:cursor-pointer"
            >
              Get Started Free
            </Button>
          </Link>
          <a href="#features">
            <Button
              size="lg"
              variant="outline"
              className="px-8 h-11 hover:cursor-pointer"
            >
              Explore Features
            </Button>
          </a>
        </div>

        {/* Exact-size centered 3D Spline mascot container (lazy-loaded client-side) */}
        <div className="mt-2 w-full flex justify-center overflow-x-clip">
          <div className="relative w-[600px] h-[400px] shrink-0 mx-auto translate-x-[30px] overflow-hidden">
            <Spline
              scene="https://prod.spline.design/nFoKZIIgGXZU8DR0/scene.splinecode"
              className="w-[600px] h-[500px]"
            />
          </div>
        </div>
      </div>
    </div>
  );
};

export default Dash;
