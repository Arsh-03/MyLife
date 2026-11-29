import storyDefault from './content/story.default.json';
import lettersDefault from './content/letters.default.json';

/*
  The editable content of the site lives in public/content/story.json and
  public/content/letters.json. It is loaded once, before the world is built
  (see main.jsx), and edited from developer mode (Ctrl + Shift + D).
  The copies in src/content/ are only a fallback if the files can't be fetched.
*/
export const content = { story: storyDefault, letters: lettersDefault };

export async function loadContent() {
  const get = async (url) => {
    try {
      const r = await fetch(url, { cache: 'no-store' });
      return r.ok ? await r.json() : null;
    } catch {
      return null;
    }
  };
  const [story, letters] = await Promise.all([get('/content/story.json'), get('/content/letters.json')]);
  if (story) content.story = story;
  if (letters) content.letters = letters;
}
