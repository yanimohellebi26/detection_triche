const API_URL = import.meta.env.VITE_API_URL ?? 'http://127.0.0.1:8000';

export async function analyzeVideo(file) {
  const formData = new FormData();
  formData.append('file', file);

  const res = await fetch(`${API_URL}/api/video/analyze`, {
    method: 'POST',
    body: formData,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.detail ?? `Erreur ${res.status}`);
  }
  return data;
}
