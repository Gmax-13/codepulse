import { formatNumber } from '../../utils/format';
import { CountUp } from './CountUp';
import { SummaryCard } from './SummaryCard';
import { CalendarPage, CodeWindow, Emblem, Flame, Gears, GithubAvatar, LanguageBubbles, ReviewBubbles, Rocket, Sticker, Vinyl } from './art';
import { THEMES } from './themes';
import { PERSONALITIES, ciComparison, hourLabel, humanHours, monthInitial, monthName, shortDay } from './wrappedText';

const SLIDE_MS = 7000;

const PERSONALITY_ORBITS = {
  'night-owl': ['🌙', '⭐', '☕', '✨'],
  'early-bird': ['☀️', '🐦', '☕', '🌤️'],
  'nine-to-five': ['☕', '🗂️', '⏰', '💡'],
  'weekend-warrior': ['⛰️', '🌲', '🔥', '🎒'],
  steady: ['⚡', '📦', '🔁', '✅'],
};

// ---------- Typography helpers (staggered entrance via the cp-rise animation) ----------

const stagger = (ms) => ({ animationDelay: `${ms}ms` });

function Kicker({ theme, children, delay = 0 }) {
  return (
    <p className={`cp-rise text-base font-semibold uppercase tracking-[0.18em] ${theme.muted}`} style={stagger(delay)}>
      {children}
    </p>
  );
}

/** Headline that reveals word by word. */
function Reveal({ text, className = '', delay = 120, highlight, theme }) {
  const words = text.split(' ');
  return (
    <h2 className={`mt-2 text-4xl font-extrabold leading-[1.05] tracking-tight ${className}`} aria-label={text}>
      {words.map((word, i) => (
        <span
          key={`${word}-${i}`}
          aria-hidden="true"
          className={`cp-rise mr-[0.25em] inline-block ${highlight && word.replace(/[.,!?]/g, '') === highlight ? theme.accent : ''}`}
          style={stagger(delay + i * 70)}
        >
          {word}
        </span>
      ))}
    </h2>
  );
}

/** Huge number with an animated gradient shimmer. */
function ShineNumber({ theme, value, decimals, delay = 200, unit, size = 'text-8xl' }) {
  return (
    <p className="cp-pop mt-3 flex items-baseline gap-3 leading-none" style={stagger(delay)}>
      <span className={`cp-shimmer font-black tracking-tighter ${size}`} style={{ backgroundImage: theme.shine }}>
        <CountUp value={value} decimals={decimals} />
      </span>
      {unit && <span className="text-2xl font-extrabold">{unit}</span>}
    </p>
  );
}

function Body({ theme, children, delay = 450, className = '' }) {
  return (
    <p className={`cp-rise mt-5 text-lg leading-snug ${theme.muted} ${className}`} style={stagger(delay)}>
      {children}
    </p>
  );
}

function Chip({ theme, children, delay = 0, className = '' }) {
  return (
    <span className={`cp-pop inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-sm font-bold ${theme.chip} ${className}`} style={stagger(delay)}>
      {children}
    </span>
  );
}

function Card({ theme, children, delay = 0, className = '' }) {
  return (
    <div className={`cp-rise rounded-2xl px-4 py-3 ${theme.chip} ${className}`} style={stagger(delay)}>
      {children}
    </div>
  );
}

// ---------- Slide-specific pieces ----------

function MonthBars({ theme, months, busiest }) {
  const max = Math.max(1, ...months.map((m) => m.commits));
  return (
    <div className="cp-rise mt-6" style={stagger(500)}>
      <div className="flex h-28 items-end gap-1.5" role="img" aria-label={`Commits per month; busiest was ${monthName(busiest)}`}>
        {months.map((m, i) => (
          <div
            key={m.month}
            className={`cp-grow flex-1 rounded-t-lg ${m.month === busiest ? theme.bar : theme.track}`}
            style={{ height: `${Math.max(5, (m.commits / max) * 100)}%`, ...stagger(600 + i * 60) }}
            title={`${monthName(m.month)}: ${m.commits} commits`}
          />
        ))}
      </div>
      <div className={`mt-1.5 flex gap-1.5 text-xs font-semibold ${theme.muted}`} aria-hidden="true">
        {months.map((m) => (
          <span key={m.month} className="flex-1 text-center">
            {monthInitial(m.month)}
          </span>
        ))}
      </div>
    </div>
  );
}

function Playlist({ theme, files }) {
  return (
    <ol className="mt-5 space-y-2">
      {files.map((f, i) => (
        <li key={f.path} className={`cp-rise flex items-center gap-3 rounded-xl px-3 py-2.5 ${theme.chip}`} style={stagger(500 + i * 110)}>
          <span className={`w-5 text-center text-lg font-black ${theme.accent}`}>{i + 1}</span>
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-xs text-white" aria-hidden="true">
            ▶
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate font-bold" title={f.path}>
              {f.path.split('/').pop()}
            </span>
            <span className={`block truncate text-xs ${theme.muted}`}>{f.path}</span>
          </span>
          <span className="shrink-0 text-sm font-bold tabular-nums">{f.commits}×</span>
        </li>
      ))}
    </ol>
  );
}

function People({ theme, people, subtitle }) {
  return (
    <ol className="mt-6 space-y-3">
      {people.map((p, i) => (
        <li key={p.login} className={`cp-rise flex items-center gap-3 rounded-2xl px-3 py-2.5 ${theme.chip}`} style={stagger(450 + i * 150)}>
          <GithubAvatar login={p.login} size={i === 0 ? 56 : 46} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-lg font-extrabold">@{p.login}</span>
            <span className={`block text-sm ${theme.muted}`}>{subtitle(p)}</span>
          </span>
          {i === 0 && <span className="text-2xl" aria-hidden="true">👑</span>}
        </li>
      ))}
    </ol>
  );
}

function ScopeToggle({ scope, onChange, login }) {
  const options = [
    { id: 'repo', label: 'Whole repo' },
    { id: 'me', label: login ? `Just me · @${login}` : 'Just me' },
  ];
  return (
    <div className="cp-rise mt-7 inline-flex rounded-full bg-white/12 p-1 ring-1 ring-white/20 backdrop-blur" style={stagger(450)} role="group" aria-label="Whose year to show">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          aria-pressed={scope === o.id}
          onClick={() => onChange(o.id)}
          className={`rounded-full px-4 py-2 text-sm font-bold transition ${scope === o.id ? 'bg-white text-indigo-950 shadow-lg' : 'text-white hover:bg-white/10'}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/**
 * Builds the slide list from the API data. Slides without data are left out.
 * `ctx`: { repoName, scope, setScope, login, onClose, isFetching }
 */
export function buildSlides(data, ctx) {
  const you = data.scope === 'me';
  const slides = [];
  const add = (id, label, themeName, render, duration = SLIDE_MS, { confetti = false } = {}) =>
    slides.push({ id, label, theme: THEMES[themeName], duration, confetti, render: (controls) => render(THEMES[themeName], controls) });

  // ---- Intro ----
  add(
    'intro',
    'Introduction',
    'indigo',
    (t, { next }) => (
      <div className="relative">
        <Sticker className="-right-2 -top-24 text-6xl" rotate={14} delayMs={300}>🚀</Sticker>
        <Sticker className="right-16 -top-6 text-4xl" rotate={-12} delayMs={500}>✨</Sticker>
        <Sticker className="-bottom-20 right-0 text-5xl" rotate={10} delayMs={700}>💻</Sticker>
        <Kicker theme={t}>{ctx.repoName}</Kicker>
        <h1 className="mt-4 text-[4.25rem] font-black leading-[0.9] tracking-tighter">
          <span className="cp-rise block" style={stagger(100)}>Your</span>
          <span className="cp-rise block" style={stagger(220)}>{data.year}</span>
          <span className="cp-rise cp-shimmer block" style={{ ...stagger(340), backgroundImage: t.shine }}>
            Wrapped
          </span>
        </h1>
        <Body theme={t} delay={420}>
          A year in code, Jan 1 → today, for {you ? `@${data.login}` : 'everyone in the repo'}.
        </Body>
        <ScopeToggle scope={ctx.scope} onChange={ctx.setScope} login={ctx.login} />
        <div className="cp-rise mt-7" style={stagger(600)}>
          <button
            type="button"
            onClick={next}
            disabled={ctx.isFetching}
            className="group inline-flex items-center gap-2 rounded-full bg-white px-7 py-3.5 text-base font-extrabold text-indigo-950 shadow-[0_10px_30px_-5px_rgba(255,255,255,0.45)] transition hover:scale-[1.03] disabled:opacity-60"
          >
            {ctx.isFetching ? 'Loading…' : "Let's go"}
            <span className="transition group-hover:translate-x-1" aria-hidden="true">→</span>
          </button>
          <p className={`mt-4 text-sm ${t.muted}`}>Tap or ← → to move · hold or Space to pause</p>
        </div>
      </div>
    ),
    null,
    { confetti: true }
  );

  const hasActivity = data.commits.total > 0 || data.pullRequests.opened > 0 || data.pullRequests.merged > 0;
  if (!hasActivity) {
    add(
      'quiet',
      'A quiet year',
      'white',
      (t) => (
        <div className="text-center">
          <p className="cp-pop text-8xl" aria-hidden="true">🌱</p>
          <Reveal theme={t} text={`A quiet ${data.year} so far`} className="mt-4" />
          <Body theme={t}>
            No commits or pull requests {you ? `by @${data.login} ` : ''}yet this year. Sync the repository or check back later.
          </Body>
        </div>
      ),
      null
    );
    return slides;
  }

  // ---- Commits ----
  if (data.commits.total > 0) {
    add('commits', 'Commits', 'violet', (t) => (
      <div>
        <CodeWindow className="mx-auto mb-8" />
        <Kicker theme={t} delay={300}>This year {you ? 'you' : 'the team'} made</Kicker>
        <ShineNumber theme={t} value={data.commits.total} unit="commits" delay={400} />
        <div className="mt-5 flex flex-wrap gap-2">
          <Chip theme={t} delay={700}>
            <span className="text-lime-300">+{formatNumber(data.commits.additions)}</span> lines added
          </Chip>
          <Chip theme={t} delay={820}>
            <span className="text-pink-200">−{formatNumber(data.commits.deletions)}</span> removed
          </Chip>
          <Chip theme={t} delay={940}>📅 {data.commits.activeDays} active days</Chip>
        </div>
        {data.commits.perWorkingDay >= 0.1 && (
          <Body theme={t} delay={1000}>
            That's about {data.commits.perWorkingDay} commits every working day.
          </Body>
        )}
      </div>
    ));
  }

  // ---- Busiest day & month ----
  if (data.busiestDay) {
    const day = new Date(`${data.busiestDay.date}T00:00:00Z`);
    add('busiest', 'Busiest day and month', 'amber', (t) => (
      <div>
        <div className="flex items-center gap-5">
          <CalendarPage
            month={day.toLocaleString('en-US', { month: 'short', timeZone: 'UTC' })}
            day={day.getUTCDate()}
            weekday={day.toLocaleString('en-US', { weekday: 'long', timeZone: 'UTC' })}
          />
          <div className="min-w-0">
            <Kicker theme={t} delay={200}>Biggest day</Kicker>
            <ShineNumber theme={t} value={data.busiestDay.count} unit="commits" size="text-7xl" delay={350} />
          </div>
        </div>
        <Body theme={t} delay={500}>
          On {shortDay(data.busiestDay.date)}, {you ? 'you were' : 'the team was'} unstoppable.
        </Body>
        {data.busiestMonth && (
          <>
            <MonthBars theme={t} months={data.months} busiest={data.busiestMonth.month} />
            <Body theme={t} delay={1200} className="font-semibold">
              <span className={t.accent}>{monthName(data.busiestMonth.month)}</span> was the busiest month with{' '}
              {formatNumber(data.busiestMonth.commits)} commits.
            </Body>
          </>
        )}
      </div>
    ));
  }

  // ---- Streak ----
  if (data.streak?.days >= 2) {
    add('streak', 'Longest streak', 'rose', (t) => (
      <div className="text-center">
        <div className="cp-pop mx-auto w-fit">
          <Flame size={150} />
        </div>
        <Kicker theme={t} delay={300}>Longest streak</Kicker>
        <div className="flex justify-center">
          <ShineNumber theme={t} value={data.streak.days} unit="days" delay={400} />
        </div>
        <Body theme={t} delay={650}>
          Commits every single day from <span className="font-bold text-white">{shortDay(data.streak.start)}</span> to{' '}
          <span className="font-bold text-white">{shortDay(data.streak.end)}</span>. Hot. 🔥
        </Body>
      </div>
    ));
  }

  // ---- Personality ----
  if (data.personality) {
    const p = PERSONALITIES[data.personality.type];
    add('personality', 'Coding personality', 'teal', (t) => (
      <div className="text-center">
        <Kicker theme={t}>{you ? 'Your' : 'The team’s'} coding personality</Kicker>
        <div className="mt-6">
          <Emblem icon={p.icon} orbit={PERSONALITY_ORBITS[data.personality.type]} />
        </div>
        <p className="cp-pop mt-6 text-5xl font-black tracking-tight" style={stagger(400)}>
          <span className="cp-shimmer" style={{ backgroundImage: t.shine }}>
            {p.title}
          </span>
        </p>
        <Body theme={t} delay={600}>{p.line}</Body>
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          <Chip theme={t} delay={800}>⏰ Peak: {hourLabel(data.personality.peakHour)}</Chip>
          <Chip theme={t} delay={900}>🏖️ {data.personality.weekendPct}% weekends</Chip>
          <Chip theme={t} delay={1000}>🌙 {data.personality.nightPct}% late night</Chip>
        </div>
      </div>
    ));
  }

  // ---- Languages ----
  if (data.languages.length > 0) {
    add('languages', 'Top languages', 'sky', (t) => (
      <div>
        <Kicker theme={t}>{you ? 'Your' : 'The'} top languages</Kicker>
        <Reveal theme={t} text={`Fluent in ${data.languages[0].name}`} highlight={data.languages[0].name} />
        <div className="mt-4">
          <LanguageBubbles languages={data.languages} />
        </div>
        <Body theme={t} delay={900} className="text-base">
          Share of file changes this year, by language.
        </Body>
      </div>
    ));
  }

  // ---- Files on repeat ----
  if (data.topFiles.length > 0) {
    add('files', 'Files on repeat', 'white', (t) => (
      <div>
        <div className="flex items-center gap-4">
          <Vinyl size={120} />
          <div>
            <Kicker theme={t} delay={200}>On repeat</Kicker>
            <Reveal theme={t} text="Your most-played files" className="text-3xl" delay={300} />
          </div>
        </div>
        <Playlist theme={t} files={data.topFiles} />
      </div>
    ));
  }

  // ---- Pull requests ----
  const pr = data.pullRequests;
  if (pr.merged > 0 || pr.opened > 0) {
    add('pull-requests', 'Pull requests', 'indigo', (t) => (
      <div className="relative">
        <div className="absolute -right-4 -top-16">
          <Rocket size={92} />
        </div>
        <Kicker theme={t}>{you ? 'You' : 'The team'} merged</Kicker>
        <ShineNumber theme={t} value={pr.merged} unit="PRs" />
        {pr.avgCycleHours != null && (
          <Body theme={t} delay={450}>
            Average trip from opened to merged: <span className="font-extrabold text-white">{humanHours(pr.avgCycleHours)}</span>.
          </Body>
        )}
        <div className="mt-5 space-y-3">
          {pr.fastest && (
            <Card theme={t} delay={650}>
              <p className={`text-xs font-bold uppercase tracking-widest ${t.muted}`}>⚡ Fastest merge</p>
              <p className="mt-0.5 truncate font-bold" title={pr.fastest.title}>
                #{pr.fastest.number} {pr.fastest.title}
              </p>
              <p className={`text-sm ${t.muted}`}>merged in {humanHours(pr.fastest.hours)}</p>
            </Card>
          )}
          {pr.biggest && (
            <Card theme={t} delay={820}>
              <p className={`text-xs font-bold uppercase tracking-widest ${t.muted}`}>🐘 Biggest merge</p>
              <p className="mt-0.5 truncate font-bold" title={pr.biggest.title}>
                #{pr.biggest.number} {pr.biggest.title}
              </p>
              <p className={`text-sm ${t.muted}`}>{formatNumber(pr.biggest.size)} lines changed</p>
            </Card>
          )}
        </div>
      </div>
    ));
  }

  // ---- Reviews ----
  const rv = data.reviews;
  if (rv.given > 0 || rv.received > 0) {
    add('reviews', 'Reviews', 'lime', (t) => (
      <div>
        <ReviewBubbles />
        <Kicker theme={t} delay={500}>Code review</Kicker>
        <ShineNumber theme={t} value={rv.given} unit={you ? 'reviews given' : 'reviews'} delay={600} />
        {you ? (
          <Body theme={t} delay={800}>
            …and <span className="font-extrabold text-green-950">{rv.received}</span> reviews received on your own PRs. Teamwork makes the dream work.
          </Body>
        ) : (
          rv.topReviewers.length > 0 && (
            <>
              <Body theme={t} delay={800}>Shout-out to the most generous reviewers:</Body>
              <div className="mt-3 flex flex-wrap gap-2">
                {rv.topReviewers.map((r, i) => (
                  <Chip key={r.login} theme={t} delay={950 + i * 120}>
                    <GithubAvatar login={r.login} size={24} className="ring-1" />@{r.login} · {r.count}
                  </Chip>
                ))}
              </div>
            </>
          )
        )}
      </div>
    ));
  }

  // ---- People ----
  if (data.collaborators.people.length > 0) {
    const reviewersOfYou = data.collaborators.kind === 'reviewers-of-you';
    add('people', 'Top collaborators', 'violet', (t) => (
      <div>
        <Kicker theme={t}>{reviewersOfYou ? 'You worked most with' : 'The most active people'}</Kicker>
        <Reveal theme={t} text={reviewersOfYou ? 'Your review crew' : 'The crew behind the code'} highlight={reviewersOfYou ? 'crew' : 'crew'} />
        <People
          theme={t}
          people={data.collaborators.people}
          subtitle={(p) => (reviewersOfYou ? `${p.count} reviews of your PRs` : `${formatNumber(p.count)} commits & merged PRs`)}
        />
      </div>
    ));
  }

  // ---- CI ----
  if (data.ci) {
    add('ci', 'CI', 'rose', (t) => (
      <div>
        <div className="mb-4 flex justify-center">
          <Gears size={180} />
        </div>
        <Kicker theme={t} delay={250}>The robots were busy too</Kicker>
        <ShineNumber theme={t} value={data.ci.runs} unit="CI runs" delay={350} />
        <Body theme={t} delay={550}>
          🍿 {formatNumber(data.ci.totalHours)} hours of GitHub Actions. {ciComparison(data.ci.totalHours)}
        </Body>
        {data.ci.passRate != null && (
          <div className="mt-5">
            <Chip theme={t} delay={750} className="text-base">
              ✅ <span className={t.accent}>{data.ci.passRate}%</span> of runs passed
            </Chip>
          </div>
        )}
      </div>
    ));
  }

  // ---- Shipped ----
  if (data.releases || data.issues.closed > 0) {
    add('shipped', 'Shipped', 'amber', (t) => (
      <div className="relative">
        <p className="cp-pop text-7xl" aria-hidden="true">🎉</p>
        <Kicker theme={t} delay={200}>And most importantly</Kicker>
        <Reveal theme={t} text={`${you ? 'You' : 'The team'} shipped.`} highlight="shipped" className="text-5xl" delay={300} />
        <div className="mt-6 space-y-3">
          {data.releases && (
            <Card theme={t} delay={550}>
              <p className="text-lg">
                <span className={`text-4xl font-black ${t.accent}`}>{data.releases.count}</span> releases 🚀
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-2 text-sm font-bold">
                <span className="rounded-md bg-amber-950 px-2 py-1 text-amber-50">{data.releases.first}</span>
                <span aria-hidden="true">→</span>
                <span className="rounded-md bg-amber-950 px-2 py-1 text-amber-50">{data.releases.latest}</span>
              </div>
            </Card>
          )}
          {data.issues.closed > 0 && (
            <Card theme={t} delay={700}>
              <p className="text-lg">
                <span className={`text-4xl font-black ${t.accent}`}>{data.issues.closed}</span> issues closed
                {data.issues.opened > 0 && <span className={`text-base ${t.muted}`}> · {data.issues.opened} opened</span>}
              </p>
            </Card>
          )}
        </div>
      </div>
    ), SLIDE_MS, { confetti: true });
  }

  // ---- Summary ----
  add(
    'summary',
    'Summary card',
    'white',
    (t, controls) => (
      <SummaryCard data={data} repoName={ctx.repoName} onClose={ctx.onClose} onRestart={controls.restart} />
    ),
    null,
    { confetti: true }
  );

  return slides;
}
