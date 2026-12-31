# মেস ম্যানেজমেন্ট (Mess Management App)

মেসের মিল, বাজার, ভাড়া আর বিলের হিসাব এক জায়গায় — Bangla web app for shared-housing (mess) accounting.

**Live:** https://frolicking-caramel-340334.netlify.app/

## Features
- Unlimited members, per-member house rent + custom bills
- Daily meal accounting (1/2/3 meals per day, half/guest meals), full-month meal sheet per member
- Bazar expenses, deposits, monthly bills (preset + custom by name)
- Monthly report: meal rate, per-member due/refund, previous-month carry-forward (বাকি/বেশি)
- CSV download + WhatsApp-copy report, JSON backup/import
- Admin panel (password, edit) vs Member panel (view-only)
- Local-first: data saves on device first; optional Supabase online sync + share-code member viewing

## Run
Open `index.html` in Chrome, or host it anywhere static (Netlify/GitHub Pages).

## Online sync (optional)
Create a Supabase project, run `supabase-setup.sql` in the SQL Editor, and put your Project URL + publishable key in the app config. Never commit the secret/service_role key.
