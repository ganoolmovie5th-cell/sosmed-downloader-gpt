# Google Tag Manager / GA4

Container: `GTM-KS3JH23D`.
Published GA4 destination observed on 30 November 2026: `G-1R972X7S4F`.

The existing public container already includes a Google tag and GA4 destination. The website loads this container once. `public/analytics.js` initializes the data layer before the asynchronous container script; there is no additional direct GA4 config or second gtag.js loader. Initialization lives in a same-origin file to preserve the Content Security Policy without unsafe-inline. CSP allows the Google Tag Manager script host; the existing HTTPS connection policy allows Google Analytics collection.

The published container enables enhanced measurement (page views, scrolls, outbound links, forms and supported video/download interactions). No custom downloader events or user input are added to the data layer by this change. Custom blob downloads are not guaranteed to be counted by enhanced file-download measurement. The container's published user-provided-data settings were not changed; review automatic collection/exclusion settings in the Google tag before adding contact forms or personal data to the page.

Existing workspace seen in the user's Chrome:
https://tagmanager.google.com/?authuser=1#/container/accounts/6402394359/containers/285151501/workspaces/4
The UI content was unavailable to automation, so no account/workspace edit or new publish is claimed. The already-published public container was inspected directly.

Verification: one container request; GA4 collect request contains `tid=G-1R972X7S4F` and `en=page_view`; verify arrival in GA4 Realtime/DebugView when account UI access is available. Browser test fixtures block analytics to avoid sending synthetic activity.

References:
- https://developers.google.com/tag-platform/tag-manager/datalayer
- https://support.google.com/tagmanager/answer/9442095
- https://developers.google.com/tag-platform/security/guides/csp
