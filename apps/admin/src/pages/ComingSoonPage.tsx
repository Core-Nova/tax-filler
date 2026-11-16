import type { Section } from '../features/session/model/access';

/** Placeholder for a section that a later phase builds. */
export function ComingSoonPage({ section }: { section: Section }) {
  return (
    <>
      <h1>{section.label}</h1>
      <div className="card">
        <p>Coming in phase {section.comingIn}.</p>
        <p className="muted">{section.summary}</p>
      </div>
    </>
  );
}
