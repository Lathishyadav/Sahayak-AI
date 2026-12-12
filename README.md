# SahayakAI

SahayakAI is a React + Vite teaching assistant. Supabase provides authentication and PostgreSQL storage, a Supabase Edge Function proxies Gemini requests, and GitHub Pages can host the frontend.

## Local development

1. Install Node.js 22 or later and run `npm install`.
2. Copy `.env.example` to `.env.local` and set `VITE_SUPABASE_URL` to your project URL (for example, `https://<project-ref>.supabase.co`, without `/rest/v1/`) and `VITE_SUPABASE_ANON_KEY` to your project's publishable/anon key.
3. Run `npm run dev`.

The Supabase URL and anon key are public client configuration. Protect data with the included row-level security policies; never put the Supabase service-role key or Gemini API key in frontend variables.

## Set up Supabase

1. Create a Supabase project.
2. Apply `supabase/migrations/20261211000000_initial_schema.sql` in the Supabase SQL Editor, or link the project with the Supabase CLI and run `npx supabase db push`.
3. Add `http://localhost:5173/**` and your GitHub Pages URL (`https://<owner>.github.io/<repo>/**`) to **Authentication → URL Configuration → Redirect URLs**. Set the Site URL to your production Pages URL after deploying.
4. Configure the Gemini key as an Edge Function secret, then deploy the function:

   ```sh
   npx supabase login
   npx supabase link --project-ref <your-project-ref>
   npx supabase secrets set GEMINI_API_KEY=<your-rotated-gemini-key>
   npx supabase functions deploy generate-content
   ```

The function verifies the signed-in Supabase user. Requests for the admin-only usage summarizer also require the user's `profiles.role` to be `Admin`.

## Migrate from Firebase

Do not delete or disable the old Firebase project until its data has been exported and checked.

- Firestore `siteContent/about` maps to the `site_content` row with `id = 'about'`. Export its document as JSON, then insert that JSON into `site_content.content` using the Supabase SQL Editor. The object can contain the existing about-page fields and `team` array.
- For example, paste the exported document JSON in place of the sample object:

  ```sql
  insert into public.site_content (id, content)
  values ('about', '{"purpose":"...","team":[]}'::jsonb)
  on conflict (id) do update set content = excluded.content;
  ```

- Firebase Auth passwords cannot be carried over by this frontend migration. Users need to register again or be invited to Supabase and set a new password. After users have registered, restore their display names and roles in `profiles`; promote administrators explicitly in the Supabase SQL Editor, for example:

  ```sql
  update public.profiles
  set role = 'Admin'
  where email = 'admin@example.com';
  ```

- Prompt drafts and generated history are stored in each browser's local storage, not Firebase. They remain on that browser and are not shared across devices.

## Deploy the frontend to GitHub Pages

1. Create a GitHub repository and push the contents of this project directory.
2. In the repository, add Actions **variables** named `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` with your Supabase project URL and anon key. These values are included in the public frontend build; do not add service-role or Gemini secrets here.
3. In **Settings → Pages**, choose **GitHub Actions** as the build and deployment source.
4. Push to the `main` branch or manually run the **Deploy to GitHub Pages** workflow.

The workflow builds the Vite app with the repository's Pages path and publishes `dist`. The Supabase database and Edge Function remain hosted by Supabase; GitHub Pages only serves the static frontend.

For local production builds, run `npm run build`; the output is written to `dist`.
