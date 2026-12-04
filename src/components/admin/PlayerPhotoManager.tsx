import React, { useRef, useState } from "react";
import { supabase } from "../../hooks/useSupabase";
import { Camera, Trash2, RefreshCw } from "lucide-react";

interface Props {
  playerId: string;
  playerName: string;
  currentPhotoUrl: string | null;
  initials: string;
  onPhotoChange?: (url: string | null) => void;
}

// Photo upload consent — required before publishing any player photo
const PHOTO_CONSENT_KEY = "dpl_photo_consent_accepted";

const stripImageMetadata = async (file: File): Promise<Blob> => {
  // Re-encode via canvas to strip EXIF/metadata and compress to WebP when practical
  return new Promise((resolve) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);
    img.onload = () => {
      const canvas = document.createElement("canvas");
      // Cap at 512px - photo card size, saves bandwidth
      const maxDim = 512;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext("2d");
      if (!ctx) { resolve(file); return; }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      canvas.toBlob(
        (blob) => {
          URL.revokeObjectURL(objectUrl);
          resolve(blob || file);
        },
        "image/webp",
        0.85
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(file);
    };
    img.src = objectUrl;
  });
};

export const PlayerPhotoManager: React.FC<Props> = ({ playerId, playerName, currentPhotoUrl, initials, onPhotoChange }) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const validateFile = (file: File): string | null => {
    const allowed = ["image/jpeg", "image/png", "image/webp"];
    if (!allowed.includes(file.type)) return "Only JPG, PNG or WebP images allowed.";
    if (file.size > 5 * 1024 * 1024) return "Image must be under 5 MB.";
    return null;
  };

  const uploadPhoto = async (file: File) => {
    setError(null);
    const validationError = validateFile(file);
    if (validationError) { setError(validationError); return; }

    // Consent check (publishing permission)
    if (!localStorage.getItem(PHOTO_CONSENT_KEY)) {
      const consent = window.confirm(
        `Publishing consent: Do you have permission from ${playerName} (or guardian, for minors) to publish this photo publicly on the DPL website?`
      );
      if (!consent) { setError("Photo upload cancelled — publishing consent not given."); return; }
      localStorage.setItem(PHOTO_CONSENT_KEY, "1");
    }

    setBusy(true);
    try {
      const processed = await stripImageMetadata(file);
      const ext = "webp";
      const path = `players/${playerId}.${ext}`;

      // Upload to Supabase Storage (bucket: player-photos, public)
      const { error: upErr } = await supabase.storage
        .from("player-photos")
        .upload(path, processed, { contentType: "image/webp", upsert: true });
      if (upErr) throw upErr;

      const { data } = supabase.storage.from("player-photos").getPublicUrl(path);
      const publicUrl = data.publicUrl;

      const { error: dbErr } = await supabase.from("players").update({ photo_url: publicUrl }).eq("id", playerId);
      if (dbErr) throw dbErr;

      onPhotoChange?.(publicUrl);
    } catch (e) {
      setError("Upload failed: " + (e as Error).message);
    } finally {
      setBusy(false);
      setPreviewUrl(null);
    }
  };

  const removePhoto = async () => {
    if (!currentPhotoUrl) return;
    if (!window.confirm(`Remove photo for ${playerName}? The player will show an initials avatar.`)) return;
    setBusy(true);
    try {
      const path = `players/${playerId}.webp`;
      await supabase.storage.from("player-photos").remove([path]).catch(() => {});
      await supabase.from("players").update({ photo_url: null }).eq("id", playerId);
      onPhotoChange?.(null);
    } catch (e) {
      setError("Remove failed: " + (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col items-center gap-2">
      <div className="relative">
        {previewUrl || currentPhotoUrl ? (
          <img src={previewUrl || currentPhotoUrl || ""} alt={playerName} className="h-24 w-24 rounded-full object-cover border-2 border-white/20" />
        ) : (
          <div className="h-24 w-24 rounded-full bg-white/10 border-2 border-white/10 flex items-center justify-center text-white/60 text-xl font-bold">
            {initials || playerName.substring(0, 2).toUpperCase()}
          </div>
        )}
        {busy && (
          <div className="absolute inset-0 rounded-full bg-black/60 flex items-center justify-center">
            <RefreshCw className="h-5 w-5 text-white animate-spin" />
          </div>
        )}
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) {
            setPreviewUrl(URL.createObjectURL(f));
            uploadPhoto(f);
          }
          e.target.value = "";
        }}
      />

      <div className="flex gap-2">
        <button
          onClick={() => fileInputRef.current?.click()}
          disabled={busy}
          className="px-3 py-1.5 rounded-lg bg-ember/20 text-ember border border-ember/30 text-xs font-semibold flex items-center gap-1 hover:bg-ember/30 transition-colors disabled:opacity-50"
        >
          <Camera className="h-3.5 w-3.5" />
          {currentPhotoUrl ? "Replace" : "Upload"}
        </button>
        {currentPhotoUrl && (
          <button
            onClick={removePhoto}
            disabled={busy}
            className="px-3 py-1.5 rounded-lg bg-red-500/10 text-red-300 border border-red-500/30 text-xs font-semibold flex items-center gap-1 hover:bg-red-500/20 transition-colors disabled:opacity-50"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Remove
          </button>
        )}
      </div>

      {error && <p className="text-red-400 text-xs text-center max-w-40">{error}</p>}
    </div>
  );
};
