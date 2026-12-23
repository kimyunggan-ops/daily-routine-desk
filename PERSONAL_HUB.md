# Personal Hub pilot
Existing main branch remains unchanged until testing. The Personal Hub uses the same Supabase session on the same origin; no service role key. The separate personal_hub_entries table has authenticated owner-only RLS.
- Nutrition: individual entries, JSON import, known/estimated/unknown values, daily totals and 7-day overview. No historical food data fabricated.
- Vocabulary: TSV import, duplicate prevention, review scheduling, search. Naver helper extracts ONLY explicitly selected visible text/table cells; no network, login or background crawling. Actual Naver DOM not verified; preview and correct before importing. Load unpacked naver-helper in chrome://extensions, Developer mode.
- Health: Android source in health-bridge (foreground read/export prototype). Health Connect permission and Samsung Health sharing required. Copy JSON into Personal Hub; automatic upload/background sync NOT implemented. No health data written to repo.
- AI: no API key or automated analysis enabled; JSON backup can be manually shared with ChatGPT. Backup contains private health information; keep local.
- Before merge: test actual login, cross-device refresh, missing values, duplicate TSV, permissions denial, Android build and real device. New entries are cloud-only, no offline writes. Existing daily routine backup does not cover Personal Hub; separate backup provided.
