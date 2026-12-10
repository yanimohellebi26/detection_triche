import VideoUpload from '../components/VideoUpload';

export default function Home() {
  return (
    <main className="page">
      <h1>Détection de triche — aide à la surveillance</h1>
      <p className="lead">
        Envoyez la vidéo d'un examen : le serveur repère les passages à revoir (absence, plusieurs
        visages, visage très proche, tête tournée). La vidéo est supprimée après l'analyse.
      </p>
      <VideoUpload />
    </main>
  );
}
