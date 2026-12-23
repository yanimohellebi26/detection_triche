import { EVENT_LABELS } from '../lib/report';
import { REPO_URL } from '../lib/links';

const RULES = [
  {
    type: 'no_face',
    rule: "Aucun visage dans l'image.",
    limit: 'Un contre-jour ou une main devant le visage donnent le même signal.',
  },
  {
    type: 'multiple_faces',
    rule: "Au moins deux visages dans l'image.",
    limit:
      'Une affiche ou une photo compte comme un visage. En 1280 × 720, un visage de moins de 32 pixels de large peut être manqué.',
  },
  {
    type: 'face_too_close',
    rule: "Visage plus large que la moitié de l'image.",
    limit: 'Dépend du cadrage de la caméra.',
  },
  {
    type: 'head_turned',
    rule: "Nez décalé de plus de 0,41 fois l'écart entre les yeux.",
    limit:
      'Mesuré sur des photos de laboratoire : 85 % des têtes tournées de 45° sont relevées, 14 % de celles tournées de 30°.',
  },
];

export default function Method() {
  return (
    <section className="method" aria-labelledby="method-title">
      <h2 id="method-title">Comment les passages sont relevés</h2>
      <p>
        Le détecteur de visages YuNet examine cinq images par seconde. Un signal qui dure au moins
        une seconde devient un passage. L'outil ne reconnaît personne, n'écoute pas le son et ne
        voit ni l'écran ni la table du candidat.
      </p>
      <div className="method-table">
        <table>
          <thead>
            <tr>
              <th scope="col">Signal</th>
              <th scope="col">Règle</th>
              <th scope="col">À savoir</th>
            </tr>
          </thead>
          <tbody>
            {RULES.map(({ type, rule, limit }) => (
              <tr key={type}>
                <th scope="row">
                  <i className={`swatch hatch hatch-${type}`} aria-hidden="true" />
                  {EVENT_LABELS[type]}
                </th>
                <td>{rule}</td>
                <td>{limit}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p>
        Aucune évaluation n'a été faite sur de vraies vidéos d'examen. Les mesures et les limites
        sont dans le <a href={`${REPO_URL}#résultats-mesurés`}>README</a>, avec le{' '}
        <a href={REPO_URL}>code source</a> (licence MIT).
      </p>
    </section>
  );
}
