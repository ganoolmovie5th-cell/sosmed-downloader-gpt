# Google Tag Manager / GA4

Current container: `GTM-WBWNWVKV`, supplied by the user on 30 November 2026.
The container returns HTTP 200, but its published version 1 has no tags, triggers or GA4 destination. Loading GTM alone does not establish GA4 measurement. Obtain the Measurement ID belonging to sosmed-downloader, then configure a Google tag in this container and publish it. Do not reuse the previous GA4 ID without confirming ownership.

The website loads the new container once. `public/analytics.js` initializes the data layer before the asynchronous container script; no direct GA4 config or second gtag.js loader is present. Initialization remains in a same-origin file to preserve CSP without unsafe-inline.

The previous user-supplied container GTM-KS3JH23D has been removed from the website. Its previously observed GA4 destination is not configured in the application. The workspace previously visible in Chrome belonged to Jejak-Tol (GTM-5DMPHWB2); it was not edited and is not the sosmed-downloader container.

Next verification after tag publication: confirm a collect request with the correct Measurement ID and page_view, then check GA4 Realtime/DebugView. Browser fixtures block analytics to avoid synthetic activity.

References:
- https://developers.google.com/tag-platform/tag-manager/datalayer
- https://support.google.com/tagmanager/answer/9442095
- https://developers.google.com/tag-platform/security/guides/csp

## 1 December 2026
GTM-WBWNWVKV version 2 was published with GA4 G-1R972X7S4F on Initialization - All Pages. User-provided data collection is disabled. The user confirmed GA4 is working; no further analytics changes are part of this release.
