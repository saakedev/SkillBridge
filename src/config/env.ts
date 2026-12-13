/**
 * Runtime configuration for the V1 web app.
 *
 * Every value here is public (it ships in the browser bundle). Set it with a
 * REACT_APP_* variable at build time; see .env.example in the repo root.
 * The fallback is the original Firebase Hosting site, so existing deployments
 * keep working when nothing is set.
 */
const DEFAULT_API_URL = 'https://skillbridge-career-dev.web.app';

const trimTrailingSlash = (value: string): string => value.replace(/\/+$/, '');

/** Firebase Hosting origin that rewrites /api/*, /profilesMe etc. to Cloud Functions. */
export const API_BASE_URL = trimTrailingSlash(process.env.REACT_APP_API_URL || DEFAULT_API_URL);

/** Host name of the API, used to recognise API failures in global error handlers. */
export const API_HOST = (() => {
  try {
    return new URL(API_BASE_URL).host;
  } catch {
    return API_BASE_URL;
  }
})();

/** Builds an absolute API URL from a path such as "/profilesMe". */
export const apiUrl = (path: string): string =>
  `${API_BASE_URL}${path.startsWith('/') ? path : `/${path}`}`;
