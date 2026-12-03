import type { GrainResult, UploadedImage } from '../types';
import { api, toApiError } from './api';

// ONNX only, no LLM call: about half a second on the box.
const GRAINS_TIMEOUT_MS = 60000;

export async function analyzeGrains(
  image: UploadedImage,
  onUploadProgress?: (fraction: number) => void
): Promise<GrainResult> {
  const form = new FormData();
  form.append('image_0', image.file, image.name);

  try {
    const { data } = await api.post<GrainResult>('/grains', form, {
      timeout: GRAINS_TIMEOUT_MS,
      onUploadProgress: (e) => {
        if (!onUploadProgress) return;
        const total = e.total ?? 0;
        onUploadProgress(total > 0 ? Math.min(e.loaded / total, 1) : 0);
      },
    });
    return data;
  } catch (err) {
    throw toApiError(err);
  }
}
