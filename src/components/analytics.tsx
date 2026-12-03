import Script from "next/script";

/**
 * Optional Plausible snippet. Set NEXT_PUBLIC_PLAUSIBLE_DOMAIN to your site
 * domain (no protocol) to enable; leave empty for local and until you have an
 * account.
 */
export function Analytics() {
  const domain = process.env.NEXT_PUBLIC_PLAUSIBLE_DOMAIN;
  if (!domain) return null;

  return (
    <Script
      defer
      data-domain={domain}
      src="https://plausible.io/js/script.js"
      strategy="afterInteractive"
    />
  );
}

/** Fire a named Plausible event from the client when analytics is configured. */
export function trackEvent(name: string, props?: Record<string, string | number | boolean>) {
  if (typeof window === "undefined") return;
  const plausible = (
    window as unknown as {
      plausible?: (event: string, options?: { props?: Record<string, string | number | boolean> }) => void;
    }
  ).plausible;
  plausible?.(name, props ? { props } : undefined);
}
