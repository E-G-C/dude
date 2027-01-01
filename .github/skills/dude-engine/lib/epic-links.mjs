// @ts-check
/**
 * What the page, the Canvas server, and `set-dependencies.mjs` share about the
 * two requests that save an Epic or the links of an item, without imports
 * because it also runs in the browser.
 */

/** The most characters in a name or a title. */
export const MAX_TITLE = 80;
/** The most characters in each of the Epic's texts. */
export const MAX_TEXT = 4_000;

/** Counts code points, so most emoji count as one. @param {string} text */
export const countCharacters = (text) => [...text].length;

/** What makes two titles the same: only their letters from A to Z and digits. @param {string} title */
export const slugOf = (title) => (
  title.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().match(/[a-z0-9]+/g) ?? []
).join('-');

/** @param {unknown} valid @param {string} [reason] @returns {asserts valid} */
function must(valid, reason = "the request isn't one that Canvas sends") {
  if (!valid) throw new Error(reason);
}

/** @param {any} value @param {string[]} required @param {string[]} [optional] */
function checkFields(value, required, optional = []) {
  const fields = Object.keys(value ?? {});
  must(required.every((field) => fields.includes(field))
    && fields.every((field) => required.includes(field) || optional.includes(field)));
}

/** @param {any} title */
function checkTitle(title) {
  must(typeof title === 'string' && title && title === title.trim() && !/[\p{Cc}\u2028\u2029]/u.test(title),
    'a name or title must be one line without spaces around it');
  must(countCharacters(title) <= MAX_TITLE, `“${title}” has more than ${MAX_TITLE} characters`);
  must(slugOf(title), `“${title}” needs a letter from A to Z or a digit`);
}

/**
 * Refuse everything but the two requests that Canvas sends, and leave it to the
 * script whether they still fit the ideas.
 * @param {any} request
 */
export function checkRequest(request) {
  const plan = request?.mode === 'plan_epic';
  if (plan) {
    checkFields(request, ['mode', 'action', 'name', 'features'], ['goal', 'testScenarios']);
    checkTitle(request.name);
    for (const field of ['goal', 'testScenarios']) {
      const text = request[field];
      if (text === undefined) continue;
      must(typeof text === 'string' && text.trim());
      must(countCharacters(text) <= MAX_TEXT, `${field} has more than ${MAX_TEXT} characters`);
    }
  } else {
    checkFields(request, ['action', 'target', 'prerequisites']);
    const kind = request.target?.kind;
    must(kind === 'idea' || kind === 'feature');
    checkFields(request.target, ['kind', 'ideaPath', ...(kind === 'feature' ? ['specPath'] : [])]);
  }
  must(request.action === (plan ? 'save' : 'set-dependencies'));

  const rows = plan ? request.features : request.prerequisites;
  must(Array.isArray(rows));
  for (const row of rows) {
    if (row?.title === undefined) {
      checkFields(row, ['ideaPath'], plan ? ['waitsFor'] : []);
      must(typeof row.ideaPath === 'string');
    } else {
      checkFields(row, plan ? ['title', 'waitsFor'] : ['title']);
      checkTitle(row.title);
    }
    const { waitsFor = [] } = row;
    must(Array.isArray(waitsFor) && waitsFor.every((slug) => typeof slug === 'string'));
  }
}
