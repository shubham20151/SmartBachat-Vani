"use client";

import { useRef, useState } from "react";
import { Camera, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { scanReceipt } from "@/actions/transaction";

export function ReceiptScanner({ onScanComplete }) {
  const fileInputRef = useRef(null);
  const [loading, setLoading] = useState(false);

  const handleReceiptScan = async (file) => {
    if (file.size > 10 * 1024 * 1024) {
      toast.error("File size should be less than 10MB");
      return;
    }

    setLoading(true);
    try {
      const formData = new FormData();
      formData.append("file", file, file.name || "receipt.jpg");

      const result = await scanReceipt(formData);
      if (!result?.success) {
        toast.error(result?.error || "Failed to scan bill with Sarvam AI.");
        return;
      }

      onScanComplete?.(result.data);
    } catch (error) {
      toast.error(error.message || "Failed to scan bill.");
    } finally {
      setLoading(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  };

  return (
    <div className="flex items-center gap-4">
      <input
        type="file"
        ref={fileInputRef}
        className="hidden"
        accept="image/*,application/pdf"
        capture="environment"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) handleReceiptScan(file);
        }}
      />
      <Button
        type="button"
        variant="outline"
        className="w-full h-10 bg-gradient-to-br from-orange-500 via-pink-500 to-purple-500 animate-gradient hover:opacity-90 transition-opacity text-white hover:text-white"
        onClick={() => fileInputRef.current?.click()}
        disabled={loading}
      >
        {loading ? (
          <>
            <Loader2 className="mr-2 animate-spin" />
            <span>Scanning with Sarvam AI...</span>
          </>
        ) : (
          <>
            <Camera className="mr-2" />
            <span>Scan Bill with Sarvam AI</span>
          </>
        )}
      </Button>
    </div>
  );
}
