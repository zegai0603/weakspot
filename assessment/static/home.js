'use strict';
const page = document.getElementById('page');
const params = new URLSearchParams(location.search);
const STATUSES = ['open', 'improving', 'fixed'];
const TRACK_KEY = 'weakspot-track';
const EVIDENCE_SHOWN = 4;

const stored = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } };
const store = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch {} };
const sentence = text => /^[a-z]+(?=[,:;'’-]|\s(?!=)|$)/.test(text) ? text.charAt(0).toUpperCase() + text.slice(1) : text; // leaves code such as give_back alone
const drillPrompt = (track, item) => `Drill me on ${track.name} #${item.rank}: ${item.name.replace(/[*`]/g, '')}. Build the next paper from that row's evidence and corrections in WEAK_SPOTS.md, with new questions.`;

function message(title, ...body) {
  page.replaceChildren(el('div', 'message', el('h1', '', title), ...body.map(part => typeof part === 'string' ? el('p', '', part) : part)));
}

// ---- Weak spots ----

const LEAD_PAPERS = 4;

// The loop in one glance: the papers it was seen in, the weak spot, and what the next drill has to test.
function trail(track, item, papers) {
  const rows = el('dl', 'trail'), seen = [...new Set(item.evidence.map(entry => entry.paper))].filter(id => papers.has(id)).reverse();
  if (seen.length) {
    const where = el('dd', '');
    seen.slice(0, LEAD_PAPERS).forEach((id, i) => where.append(i ? ', ' : '', link(paperLink(papers.get(id)), 'ref', id)));
    if (seen.length > LEAD_PAPERS) where.append(' and ', link('#' + spotId(track, item), '', `${seen.length - LEAD_PAPERS} more`));
    rows.append(el('dt', '', 'Seen in'), where);
  }
  if (item.retest) rows.append(el('dt', '', 'Next drill'), el('dd', '', rich(sentence(item.retest), papers)));
  return rows;
}

function evidenceView(item, papers) {
  const label = entry => papers.has(entry.paper) ? link(paperLink(papers.get(entry.paper)), 'ref', entry.paper) : el('span', 'ref', entry.paper);
  // Entries with nothing but a question number read better as one line than as a column of blanks.
  const bare = item.evidence.filter(entry => entry.paper && entry.notes.every(note => !note.text));
  const told = item.evidence.filter(entry => !bare.includes(entry)).reverse();
  const rows = told.map(entry => el('li', 'evidence', el('div', 'source', entry.paper ? label(entry) : '', entry.when ? el('small', '', entry.when) : ''),
    el('div', '', ...entry.notes.map(note => el('p', '', note.where ? el('b', '', note.where + (note.text ? '  ' : '')) : '', rich(note.where || !note.text ? note.text : sentence(note.text), papers))))));
  const list = el('ul', 'plain', ...rows);
  const parts = [el('h3', '', 'Evidence'), list];
  if (bare.length) {
    const line = el('p', 'bare', rows.length ? 'Also seen in ' : 'Seen in ');
    bare.forEach((entry, i) => line.append(i ? ', ' : '', label(entry), entry.notes.map(note => note.where && ' ' + note.where).join(',')));
    parts.push(line);
  }
  if (rows.length > EVIDENCE_SHOWN + 1) {
    rows.slice(EVIDENCE_SHOWN).forEach(row => { row.hidden = true; });
    const more = el('button', 'quiet', `Show ${rows.length - EVIDENCE_SHOWN} earlier notes`);
    more.type = 'button';
    more.onclick = () => { rows.forEach(row => { row.hidden = false; }); more.remove(); rows[EVIDENCE_SHOWN].querySelector('a')?.focus(); };
    parts.splice(2, 0, more);
  }
  return parts;
}

function spotRow(track, item, papers) {
  const row = el('details', 'spot ' + item.status);
  row.id = spotId(track, item);
  row.append(el('summary', '', el('span', 'bar'), el('span', 'rank', String(item.rank)), el('span', 'name', rich(item.name)), el('span', 'status', item.status)));
  const body = el('div', 'body');
  if (item.detail) body.append(el('p', 'detail', rich(sentence(item.detail), papers)));
  if (item.retest) body.append(el('h3', '', 'The next drill should cover'), el('p', '', rich(sentence(item.retest), papers)));
  body.append(copyButton('Copy drill prompt', drillPrompt(track, item)));
  if (item.evidence.length) body.append(...evidenceView(item, papers));
  row.append(body);
  return row;
}

function showTrack(data, track, papers) {
  const count = status => track.items.filter(item => item.status === status).length;
  const next = track.items.find(item => item.status !== 'fixed');
  const lead = el('section', 'lead');
  const main = el('div', '');
  if (next) {
    main.append(el('p', 'kicker', 'Practise this next'), el('h1', '', el('mark', '', rich(next.name))));
    main.append(trail(track, next, papers), copyButton('Copy drill prompt', drillPrompt(track, next), 'primary'));
  } else main.append(el('h1', '', 'All fixed!'), el('p', 'detail', 'Do another paper to find the next one.'));
  const tally = el('dl', 'tally');
  for (const status of STATUSES) tally.append(el('div', status, el('dt', '', el('span', 'bar'), status), el('dd', '', String(count(status)))));
  const side = el('div', 'side', tally);
  if (data.updated) side.append(el('p', 'hint', 'Updated ' + data.updated));
  lead.append(main, side);

  const tabs = el('div', 'tabs');
  tabs.setAttribute('role', 'group');
  tabs.setAttribute('aria-label', 'Track');
  if (data.tracks.length > 1) for (const other of data.tracks) {
    const tab = el('button', '', other.name + ' ', el('small', '', String(other.items.length)));
    tab.type = 'button';
    tab.setAttribute('aria-pressed', String(other === track));
    tab.onclick = () => {
      store(TRACK_KEY, other.name);
      history.replaceState(null, '', location.pathname);
      showTrack(data, other, papers);
      [...document.querySelectorAll('.tabs button')][data.tracks.indexOf(other)].focus();
    };
    tabs.append(tab);
  }
  page.replaceChildren(lead, el('section', '', el('div', 'list-head', el('h2', '', 'All weak spots, worst first'), tabs),
    el('p', 'hint', 'Every mistake from a marked paper goes here, ranked by how often it comes back and how much it costs. The next paper is built from the top one.'),
    el('div', 'spots', ...track.items.map(item => spotRow(track, item, papers)))));
}

async function spotsPage() {
  const [data, catalog] = await Promise.all([get('/weak-spots'), get('/catalog')]);
  const papers = new Map(catalog.map(paper => [paper.id, paper]));
  if (!data.tracks.length) {
    return message('No weak spots yet', 'This page reads WEAK_SPOTS.md in the folder above the app. Either the file is missing, or there is no ranked table in it.',
      'Do a paper and ask Claude to mark it. Your mistakes will show up here.', link('/?view=papers', 'button primary', 'Choose a paper'));
  }
  const open = () => {
    const wanted = location.hash.slice(1);
    const linked = data.tracks.find(track => track.items.some(item => spotId(track, item) === wanted));
    showTrack(data, linked || data.tracks.find(track => track.name === stored(TRACK_KEY)) || data.tracks[0], papers);
    const row = linked && document.getElementById(wanted);
    if (row) { row.open = true; row.scrollIntoView(); row.firstChild.focus({preventScroll: true}); }
  };
  addEventListener('hashchange', open);
  open();
}

// ---- Papers ----

async function papersPage() {
  const catalog = await get('/catalog'), chosen = stored(FILTER_KEY, {});
  const fields = [['company', 'Set'], ['track', 'Track'], ['kind', 'Type']];
  const results = el('div', 'library'), filters = el('div', 'filters'), summary = el('p', 'hint');
  summary.setAttribute('role', 'status');
  const draw = () => {
    const shown = catalog.filter(paper => fields.every(([field]) => !chosen[field] || paper[field] === chosen[field]));
    summary.textContent = `${shown.length} ${shown.length === 1 ? 'paper' : 'papers'}, ${shown.filter(paper => paper.submitted).length} submitted`;
    const groups = new Map();
    for (const paper of shown) {
      const [number, ...topic] = paper.label.split(' — ');
      const name = link('/?paper=' + encodeURIComponent(paper.id), 'name', topic.join(' — ') || number);
      const row = el('li', '', el('span', 'rank', topic.length ? number : ''), name, el('span', 'company', paper.company),
        paper.corrections || paper.submitted ? link('/?corrections=' + encodeURIComponent(paper.id), '', paper.attempts > 1 ? `${paper.attempts} attempts` : paper.corrections ? 'Corrections' : 'Your answers') : '');
      if (!groups.has(paper.group)) groups.set(paper.group, []);
      groups.get(paper.group).push(row);
    }
    results.replaceChildren(...[...groups].map(([name, rows]) => el('section', '', el('h2', '', name), el('ul', 'plain', ...rows))));
    if (!shown.length) results.append(el('p', '', catalog.length ? 'No papers with these filters.' : 'No papers yet. Ask Claude to write one. The format is in assessment/TEMPLATE.md.'));
  };
  for (const [field, name] of fields) {
    const select = el('select', '', new Option('All', ''), ...[...new Set(catalog.map(paper => paper[field]))].map(value => new Option(value, value)));
    select.value = chosen[field] || '';
    if (select.selectedIndex < 0) { select.value = ''; chosen[field] = ''; }
    select.onchange = () => { chosen[field] = select.value; store(FILTER_KEY, chosen); draw(); };
    filters.append(el('label', '', name, select));
  }
  page.replaceChildren(el('h1', '', 'Papers'), filters, summary, results);
  draw();
}

// ---- Attempts at one paper, with their corrections ----

const isMarked = attempt => Object.keys(attempt.corrections).length > 0;

function attemptFacts(attempt) {
  const grade = attempt.fullGrade;
  return [new Date(attempt.endedAt).toLocaleDateString('en-SG', {day: 'numeric', month: 'short', year: 'numeric'}),
    attempt.maxScore ? `${attempt.score} of ${attempt.maxScore} points from the tests` : 'No score from the tests',
    grade && `full mark ${grade.score} of ${grade.maxScore || 100}`,
    attempt.timeUsedSeconds != null && `${Math.round(attempt.timeUsedSeconds / 60)} min`].filter(Boolean).join(' · ');
}

// The block of common imports only gets in the way when reading an answer back. A few imports of your own stay.
const withoutImports = code => code.replace(/^(?:# Common Python standard library\n)?(?:(?:import|from) .*\n){5,}/, '');

function attemptQuestion(problem, attempt) {
  const section = el('section', '', el('h2', '', problem.title)), fix = attempt.corrections[problem.id], past = attempt.questions[problem.id];
  if (past?.total) section.append(el('p', 'hint', `${past.passed} of ${past.total} tests passed`));
  if (fix) section.append(correctionBox(problem.kind, fix));
  if (past) {
    const answer = el('details', 'passed', el('summary', '', 'Your answer'), el('pre', '', withoutImports(past.answer).trim() || 'You left this blank.'));
    if (past.notes.trim()) answer.append(el('h3', '', 'Your explanation'), el('pre', '', past.notes.trim()));
    section.append(answer);
  }
  return section;
}

async function correctionsPage(id) {
  const query = '?id=' + encodeURIComponent(id);
  const [paper, attempts, corrections, data] = await Promise.all([get('/paper' + query), get('/attempts' + query), get('/corrections' + query), get('/weak-spots')]);
  const {stage, topic} = paperName(paper.title);
  document.title = `${topic}: corrections · ${document.title}`;
  const side = el('aside', '', spotsFrom(data, id) || el('p', 'hint', 'This paper is not in any weak spot yet.'),
    link('/?paper=' + encodeURIComponent(id), 'button', 'Open the paper'));
  const body = el('div', 'fixes'), facts = el('p', 'hint'), tabs = el('div', 'tabs attempts');
  facts.setAttribute('role', 'status');
  tabs.setAttribute('role', 'group');
  tabs.setAttribute('aria-label', 'Attempt');
  const show = attempt => {
    facts.textContent = attempt.endedAt ? attemptFacts(attempt) : '';
    [...tabs.children].forEach((tab, i) => tab.setAttribute('aria-pressed', String(attempts[i] === attempt)));
    const shown = paper.problems.filter(problem => attempt.corrections[problem.id] || attempt.questions[problem.id]);
    body.replaceChildren(...shown.map(problem => attemptQuestion(problem, attempt)));
    if (!isMarked(attempt)) body.prepend(el('p', '', 'No corrections here yet. They will show up after Claude marks a question you got wrong.'));
  };
  if (attempts.length > 1) attempts.forEach((attempt, i) => {
    const tab = el('button', '', `Attempt ${attempts.length - i}`);
    tab.type = 'button';
    tab.onclick = () => show(attempt);
    tabs.append(tab);
  });
  // Open on the newest marked attempt. A paper can also have corrections without a submitted attempt.
  show(attempts.find(isMarked) || attempts[0] || {corrections, questions: {}});
  page.replaceChildren(el('p', 'kicker', [stage, 'corrections'].filter(Boolean).join(' ')), el('h1', '', topic), ...attempts.length > 1 ? [tabs] : [], facts, el('div', 'columns', body, side));
}

const view = params.has('corrections') ? 'corrections' : params.get('view') === 'papers' ? 'papers' : 'spots';
document.querySelector(`[data-view="${view === 'spots' ? 'spots' : 'papers'}"]`).setAttribute('aria-current', 'page');
({spots: spotsPage, papers: papersPage, corrections: () => correctionsPage(params.get('corrections'))})[view]()
  .catch(error => message('Could not load this page', error.message, 'Check if the server is still running, then reload.', link('/', 'button', 'Weak spots')));
