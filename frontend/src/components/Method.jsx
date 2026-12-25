import { useLanguage } from '../lib/language';
import { REPO_URL } from '../lib/links';
import { EVENT_TYPES } from '../lib/report';

export default function Method() {
  const { t } = useLanguage();
  const { method } = t;
  return (
    <section className="method" aria-labelledby="method-title">
      <h2 id="method-title">{method.title}</h2>
      <p>{method.intro}</p>
      <div className="method-table">
        <table>
          <thead>
            <tr>
              {method.columns.map((column) => (
                <th key={column} scope="col">
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {EVENT_TYPES.map((type) => {
              const [rule, limit] = method.rules[type];
              return (
                <tr key={type}>
                  <th scope="row">
                    <i className={`swatch hatch hatch-${type}`} aria-hidden="true" />
                    {t.events[type]}
                  </th>
                  <td>{rule}</td>
                  <td>{limit}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p>
        {method.limits} <a href={`${REPO_URL}#résultats-mesurés`}>{method.readme}</a>
        {method.and} <a href={REPO_URL}>{method.source}</a>
        {method.licence}
      </p>
    </section>
  );
}
