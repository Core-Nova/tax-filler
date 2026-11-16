import { Link } from 'react-router-dom';
import { useMe } from '../features/session/hooks/useSession';
import { canSeeUsage, sectionsFor } from '../features/session/model/access';
import { OverviewStats } from '../features/usage/components/OverviewStats';

export function OverviewPage() {
  const me = useMe();
  const sections = sectionsFor(me.roles).filter((section) => section.id !== 'overview');
  return (
    <>
      <h1>Overview</h1>
      <p className="muted">What your role can do. Nothing here shows tax data.</p>
      {canSeeUsage(me.roles) ? <OverviewStats /> : null}
      {sections.map((section) => (
        <div className="card" key={section.id}>
          <h2>
            <Link to={section.path}>{section.label}</Link>
          </h2>
          <p className="muted">
            {section.summary}
            {section.comingIn ? ` Coming in phase ${section.comingIn}.` : ''}
          </p>
        </div>
      ))}
    </>
  );
}
