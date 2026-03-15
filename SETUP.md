# NZ Road Trip App — Setup Guide

## Step 1 — Google Maps API Key

1. Go to [Google Cloud Console](https://console.cloud.google.com)
2. Click **Select a project** → **New Project** → name it `NZ Road Trip`
3. In the left menu: **APIs & Services → Library**
4. Search for and **Enable** each of these APIs:
   - **Maps JavaScript API**
   - **Geocoding API**
   - **Directions API**
   - **Distance Matrix API**
   - **Places API**
5. Go to **APIs & Services → Credentials → Create Credentials → API Key**
6. Click **Restrict key**:
   - Under **Application restrictions** → select **HTTP referrers**
   - Add your Netlify URL: `https://your-site-name.netlify.app/*`
   - Also add `http://localhost/*` for local testing
   - Under **API restrictions** → select **Restrict key** → pick all 5 APIs above
7. Copy the key — you'll need it in Step 4.

**Billing note:** Google Maps requires a billing account but gives $200/month free credit — more than enough for personal use.

---

## Step 2 — Supabase Project

1. Go to [supabase.com](https://supabase.com) → **New project**
2. Choose a name (`nz-road-trip`), set a strong DB password, choose a region close to NZ (e.g. `ap-southeast-2 Sydney`)
3. Wait for the project to spin up (~1 minute)
4. In the left menu: **SQL Editor → New query**
5. Paste the contents of `supabase-schema.sql` and click **Run**
6. In the left menu: **Settings → API**
7. Copy:
   - **Project URL** (looks like `https://xxxxxxxxxxxx.supabase.co`)
   - **anon public** key (the long JWT string under "Project API keys")

---

## Step 3 — Anthropic API Key

1. Go to [console.anthropic.com](https://console.anthropic.com)
2. **API Keys → Create Key** → name it `NZ Trip App`
3. Copy the key (starts with `sk-ant-…`)

**Note:** For this personal app, the key is used client-side. The private URL is your access control. Add a small spending limit in the Anthropic console for safety.

---

## Step 4 — Deploy to Netlify

1. Push this repo to GitHub (any repo name, can be private)
2. Go to [netlify.com](https://netlify.com) → **Add new site → Import an existing project**
3. Connect GitHub and select your repo
4. Build settings:
   - **Build command:** `bash build.sh`
   - **Publish directory:** `.`
5. Click **Show advanced** → **New variable** — add all four:

   | Variable name        | Value                          |
   |----------------------|--------------------------------|
   | `GOOGLE_MAPS_KEY`    | Your Google Maps API key       |
   | `SUPABASE_URL`       | Your Supabase project URL      |
   | `SUPABASE_ANON_KEY`  | Your Supabase anon public key  |
   | `ANTHROPIC_API_KEY`  | Your Anthropic API key         |

6. Click **Deploy site**
7. Once deployed, copy the `.netlify.app` URL

---

## Step 5 — Add to Home Screen (Google Pixel)

1. Open Chrome on the Pixel and navigate to your Netlify URL
2. Tap the **three-dot menu** (⋮) → **Add to Home screen**
3. Tap **Add** — the app icon will appear on the home screen
4. Tap it to launch in full-screen standalone mode

---

## Step 6 — (Optional) Custom Domain

In Netlify: **Domain management → Add custom domain** if you have one. Otherwise the `.netlify.app` URL works fine.

---

## Local Development

Open `index.html` directly in a browser to test UI layout (the map won't load without the API key). To test with keys locally:

```bash
# Set env vars and run the build script to generate index.html
export GOOGLE_MAPS_KEY="your-key"
export SUPABASE_URL="your-url"
export SUPABASE_ANON_KEY="your-anon-key"
export ANTHROPIC_API_KEY="your-anthropic-key"
bash build.sh

# Then serve with any static server:
python3 -m http.server 8080
# Open http://localhost:8080
```

After testing locally, restore the template (so keys aren't committed):
```bash
cp index.html.bak index.html
```
