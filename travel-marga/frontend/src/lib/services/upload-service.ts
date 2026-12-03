/**
 * Cloudinary upload service adapter for Travel Marga.
 *
 * Resilience pattern:
 *   - If NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME and NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET
 *     are both present -> uploads to live Cloudinary.
 *   - Otherwise -> returns a local Object URL so the UI keeps working offline.
 */

export interface UploadResult {
  url: string;
  publicId: string;
}

/**
 * Upload a media file to Cloudinary. Falls back to a local Object URL when no
 * Cloudinary credentials are configured.
 */
export async function uploadMedia(file: File): Promise<UploadResult> {
  const cloudName = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME;
  const uploadPreset = process.env.NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET;

  if (!cloudName || !uploadPreset) {
    return {
      url: URL.createObjectURL(file),
      publicId: `mock_${Date.now()}`,
    };
  }

  const formData = new FormData();
  formData.append('file', file);
  formData.append('upload_preset', uploadPreset);

  try {
    const res = await fetch(
      `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/upload`,
      { method: 'POST', body: formData },
    );
    if (!res.ok) throw new Error(`Cloudinary upload failed: ${res.status}`);
    const data = await res.json();
    return {
      url: data.secure_url,
      publicId: data.public_id,
    };
  } catch (error) {
    console.warn('Cloudinary upload failed, using local fallback:', error);
    return {
      url: URL.createObjectURL(file),
      publicId: `mock_${Date.now()}`,
    };
  }
}
