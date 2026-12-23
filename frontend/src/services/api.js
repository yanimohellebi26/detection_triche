// Serveur d'analyse (backend/), facultatif : sans VITE_API_URL, l'interface ne propose que
// l'analyse dans le navigateur et n'envoie jamais de vidéo.
export const API_URL = import.meta.env.VITE_API_URL || '';

export const hasApi = Boolean(API_URL);

export async function analyzeVideo(file) {
  const formData = new FormData();
  formData.append('file', file);

  let res;
  try {
    res = await fetch(`${API_URL}/api/video/analyze`, {
      method: 'POST',
      body: formData,
    });
  } catch {
    throw new Error(`Serveur d'analyse injoignable (${API_URL}). Le backend est-il lancé ?`);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.detail ?? `Erreur ${res.status}`);
  }
  return data;
}

// Exemple rejoué : rapport réellement produit par le backend sur la vidéo synthétique
// (backend/demo/export_replay.py), servi en fichier statique.
export async function loadReplay() {
  const base = `${import.meta.env.BASE_URL}demo/`;
  const res = await fetch(`${base}replay.json`);
  if (!res.ok) {
    throw new Error(`Erreur ${res.status}`);
  }
  const replay = await res.json();
  return { ...replay, videoUrl: `${base}${replay.video}` };
}
