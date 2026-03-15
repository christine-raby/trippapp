#!/usr/bin/env bash
# build.sh — Netlify pre-deploy script.
#
# Substitutes API key placeholders in index.html with real values
# from Netlify environment variables.
#
# Set these in Netlify UI → Site settings → Environment variables:
#   GOOGLE_MAPS_KEY
#   SUPABASE_URL
#   SUPABASE_ANON_KEY
#   ANTHROPIC_API_KEY

set -e

echo "🔧 Injecting environment variables into index.html…"

cp index.html index.html.bak

sed -i "s|REPLACE_GOOGLE_MAPS_KEY|${GOOGLE_MAPS_KEY}|g"    index.html
sed -i "s|REPLACE_SUPABASE_URL|${SUPABASE_URL}|g"          index.html
sed -i "s|REPLACE_SUPABASE_ANON_KEY|${SUPABASE_ANON_KEY}|g" index.html
sed -i "s|REPLACE_ANTHROPIC_API_KEY|${ANTHROPIC_API_KEY}|g" index.html

echo "✅ Environment variables injected."
echo "   Google Maps key: ${GOOGLE_MAPS_KEY:0:10}…"
echo "   Supabase URL:    ${SUPABASE_URL:0:30}…"
