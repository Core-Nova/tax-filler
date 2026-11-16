import { NavLink, Outlet } from 'react-router-dom';
import { UserMenu } from '../features/session/components/UserMenu';
import { useMe } from '../features/session/hooks/useSession';
import { sectionsFor } from '../features/session/model/access';

/** Header with the signed-in user, left navigation limited to what the role may use, and the page. */
export function AppShell() {
  const me = useMe();
  return (
    <div className="shell">
      <header className="shell-header">
        <span className="brand">Tax filler · Admin</span>
        <UserMenu />
      </header>
      <nav className="shell-nav" aria-label="Sections">
        <ul>
          {sectionsFor(me.roles).map((section) => (
            <li key={section.id}>
              <NavLink to={section.path} end={section.path === '/'}>
                {section.label}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
      <main className="shell-main">
        <Outlet />
      </main>
    </div>
  );
}
