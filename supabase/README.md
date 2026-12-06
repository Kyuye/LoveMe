# Enable account backups

BunnyLab's GitHub Pages build keeps local records and file backup available without Supabase. Account backup requires a Supabase project. Only an explicit **계정에 백업** action uploads records. The character image and selected garment area stay in local browser storage.

1. In Supabase SQL Editor, run [backup.sql](backup.sql) once. Only the authenticated owner of a backup can read, create, or update it.
2. Enable email authentication. In **Authentication → URL Configuration**, set the Site URL and allow the redirect URL `https://kyuye.github.io/LoveMe/`. Supabase's default email service may only send to project team addresses. Configure SMTP if other addresses need to log in. Open the sign-in link in the browser that requested it.
3. In GitHub **Settings → Secrets and variables → Actions → Variables**, add repository variables `SUPABASE_URL` (HTTPS project URL) and `SUPABASE_PUBLISHABLE_KEY` (starts with `sb_publishable_`). GitHub Pages publishes both values. Never use a secret key, service role key, or database password here.
4. Run **Deploy BunnyLab to GitHub Pages** on `main`. Sign in on the site, choose **계정에 백업**, and verify **계정에서 복원** from another browser after sign-in. A restore replaces local records after confirmation. Local reset leaves the saved account backup available.
