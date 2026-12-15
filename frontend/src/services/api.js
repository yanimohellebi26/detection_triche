// Adresse de l'API : VITE_API_URL si elle est définie ; sinon le backend local en
// développement. Un build de production sans VITE_API_URL (la démo en ligne) n'a pas
// de serveur d'analyse : seul l'exemple rejoué est disponible.
export const API_URL =
  import.meta.env.VITE_API_URL || (import.meta.env.DEV ? 'http://127.0.0.1:8000' : '');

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
