/** Server-side checks for the public contact form. Fail closed: pretend success and store nothing. */

export const MIN_FILL_MS = 3000;

const URL_RE = /https?:\/\/[^\s<>"']+|www\.[^\s<>"']+/gi;

const SPAM_HOSTS =
  /telegra\.ph|\bt\.me\/|bit\.ly\/|tinyurl\.com|instagrow\.business|goo\.gl\/|\bt\.co\//i;

const SPAM_PITCH =
  /free website report|free instagram report|manual instagram growth|get found on google|ai search optimization|ranking on google|generate online inquiries|organically grow(?:ing)? (?:their |your )?instagram|website analyst|engaging video to explain what you do|prices start from just \$\d|try it free for \d+ days|unsubscribe here and we won'?t contact you/i;

const MONEY_SCAM = /earn\s+\$[\d,]+|\$\d[\d,]{5,}|\d{6,}\s+per month/i;

export type ContactInput = {
  name: string;
  email: string;
  subject: string;
  message: string;
  formLoaded: string;
  now?: number;
};

export function isTooFast(formLoaded: string, now = Date.now()): boolean {
  const started = Number(formLoaded);
  if (!Number.isFinite(started) || started <= 0) return true;
  const elapsed = now - started;
  if (elapsed < MIN_FILL_MS) return true;
  // More than a minute in the future is a forged or broken clock.
  if (elapsed < -60_000) return true;
  return false;
}

export function urlCount(text: string): number {
  return (text.match(URL_RE) || []).length;
}

/** Long invented words with no ordinary suffixes, typical of form-flood gibberish. */
export function isGibberish(text: string): boolean {
  const words = text.split(/[^A-Za-z]+/).filter((word) => word.length >= 12);
  if (words.length < 3) return false;
  const smash = words.filter((word) => {
    if (/(tion|ment|ness|able|ally|ous|ative|idades|mente|ción|aciones)$/i.test(word)) return false;
    const vowels = (word.match(/[aeiouáéíóúüAEIOUÁÉÍÓÚÜ]/g) || []).length;
    return word.length >= 16 || vowels / word.length < 0.25 || /[qwxfzj]{3,}/i.test(word);
  });
  return smash.length >= 3;
}

export function isSpamContent(name: string, email: string, subject: string, message: string): boolean {
  const blob = `${name}\n${email}\n${subject}\n${message}`;
  if (SPAM_HOSTS.test(blob)) return true;
  if (urlCount(blob) >= 2) return true;
  if (SPAM_PITCH.test(blob)) return true;
  if (MONEY_SCAM.test(blob)) return true;
  if (isGibberish(`${subject}\n${message}`)) return true;
  return false;
}

export function isContactSpam(input: ContactInput): boolean {
  if (isTooFast(input.formLoaded, input.now ?? Date.now())) return true;
  return isSpamContent(input.name, input.email, input.subject, input.message);
}
