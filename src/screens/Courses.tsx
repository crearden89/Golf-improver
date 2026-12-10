import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import { isRated, validStrokeIndex } from '../domain/handicapData';
import { CourseDetails } from '../components/CourseDetails';
import { LinkButton, Page, Pill } from '../components/ui';
import { IconChevronRight } from '../components/icons';

/** The courses on this phone (/courses), and one course's details (/courses/:id, or /courses/new). */
export default function Courses() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const courses = useLiveQuery(() => db.courses.orderBy('name').toArray(), []);
  if (!courses) return null;
  // Back to where they came from; to the list if this page was opened directly.
  const back = () => (location.key === 'default' ? navigate('/courses') : navigate(-1));

  if (id) {
    const course = id === 'new' ? undefined : courses.find((c) => c.id === Number(id));
    if (id !== 'new' && !course) return <Page title="Course">That course isn’t on this phone.</Page>;
    return (
      <Page title={course ? course.name : 'New course'}>
        <CourseDetails key={id} course={course} onSaved={back} onCancel={back} />
      </Page>
    );
  }

  return (
    <Page title="Courses">
      <p>Set each course up once. Its ratings and stroke index make your scores count towards the handicap.</p>
      {courses.length > 0 ? (
        <ul className="divide-y divide-ink/15 border-y-[1.5px] border-ink">
          {courses.map((c) => (
            <li key={c.id}>
              <Link to={`/courses/${c.id}`} className="flex min-h-14 items-center gap-3 py-2">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{c.name}</span>
                  <span className="block text-sm text-pencil">
                    {isRated(c)
                      ? `${c.tees ? `${c.tees} tees · ` : ''}Scratch ${c.scratchRating.toFixed(1)} · Slope ${c.slopeRating}${validStrokeIndex(c.strokeIndex) ? '' : ' · no stroke index'}`
                      : `Par ${c.pars.reduce((a, b) => a + b, 0)}`}
                  </span>
                </span>
                {!isRated(c) && <Pill tone="mark">No ratings</Pill>}
                <IconChevronRight className="shrink-0 text-xl text-pencil" />
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-pencil">No courses yet. They’re added when you log a round, or set one up here.</p>
      )}
      <LinkButton to="/courses/new" variant="secondary" className="w-full">
        Set up a new course
      </LinkButton>
    </Page>
  );
}
