/** Base URL the browser calls the Go API at. */
export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8080";

/**
 * Base URL the Next.js *server* calls the Go API at. Defaults to API_URL
 * (fine for plain `npm run dev`, or anywhere both happen to share an
 * origin), but should be overridden to the internal address when the two
 * run as separate containers/pods -- e.g. `http://api:8080` in
 * docker-compose, or the ClusterIP service name in K8s -- since
 * "localhost" from inside the web container/pod means itself, not the API.
 */
export const API_INTERNAL_URL = process.env.API_INTERNAL_URL ?? API_URL;

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}
