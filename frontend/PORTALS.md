# GoBox website and application

The same FE build can be hosted on both domains. `/home` belongs to the public site. Login, registration, booking and account routes belong to the app. Customer login defaults to `/dashboard` (the existing booking screen); `/unknown-storage` remains available inside the authenticated app. Staff, manager and admin retain their role-specific destinations. Protected deep links retain the existing login return flow.

Local: run `npm run dev -- --port 5175`. Open http://localhost:5175/home; login and booking CTAs open http://app.localhost:5175/login. The application root redirects to `/dashboard`, requiring login. Vite proxies `/api` and `/hubs` to the origin in `VITE_API_URL` (default http://localhost:51283). No hosts-file edit is needed in browsers that resolve *.localhost to loopback.

## Archived deployment reference

Since 2026-12-18 GoBox runs locally only. Neither backend/Dockerfile (Render) nor frontend/vercel.json is used for deployment.

Previous production setup: configure `VITE_SITE_ORIGIN=https://gobox.com` and `VITE_APP_ORIGIN=https://app.gobox.com` before building (these GoBox hosts are also auto-detected). Deploy the build to both hosts, configure DNS/TLS, and rewrite non-file requests to `/index.html` on both hosts. Set `VITE_API_URL` to the backend and allow the app and public origins in backend CORS. Configure payment return URLs for the app host. Add the production app origin to Google OAuth authorized JavaScript origins. Google OAuth on app.localhost may require a supported development hostname; email/password login remains available locally.

Sessions remain in storage on the app origin. Tokens are not copied between domains or put in URLs. Existing localhost sessions require a fresh app login. DNS, hosting, backend CORS, payment provider and Google Console configuration are deployment tasks; this change only modifies FE.

The public header always shows “Đặt kho ngay →” (Book now), using the same `appUrl("/login")` booking destination as the Home CTAs. Home does not display account details or initiate a session-status redirect. The app login guard redirects an authenticated user to their dashboard; guests see the login form. Credentials remain on the app origin.
