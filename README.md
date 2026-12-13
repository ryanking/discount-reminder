# Discount Reminder

A Chrome extension that lights up its toolbar badge when you're on a site where you have a membership discount: a club's partner codes, a ski pass's perks, museum or co-op member pricing, and so on. Click the icon to see the code with a Copy button, or how to redeem the perk.

The list lives in a Google Sheet you own. Every browser you install it on reads that sheet, Claude agents can add rows to it, and you can edit it directly. Adding a discount never requires touching the extension. Share the sheet with your household, and each person's browser can show shared perks plus their own.

There's no server and no build step. The extension talks only to the Google Sheets API, with your own Google sign-in.

---

## 1. One-time setup (about 15 minutes)

You'll need Node.js 20 or later, Chrome, and a Google account.

### a. Get the code and make a signing key

```bash
git clone https://github.com/<owner>/discount-reminder.git ~/code/discount-reminder
```

```bash
cd ~/code/discount-reminder && cp deploy.config.example.json deploy.config.json && npm run keygen
```

`keygen` writes `.private/key.pem` and saves its public half in `deploy.config.json` as `key`. The key gives the extension the same ID on every computer, which the Google sign-in needs. It prints that **extension ID**. Note it down for step b.

`deploy.config.json` and `.private/` hold your own values and are git-ignored. Keep a copy of both somewhere safe, such as your password manager. Every computer you install on needs the same `deploy.config.json`.

### b. Create a Google OAuth client

The extension signs in with Google to read the sheet, so it needs an OAuth client in your own Google Cloud project.

1. Go to <https://console.cloud.google.com/> and create a project (e.g. "Discount Reminder").
2. **APIs & Services → Library** → search "Google Sheets API" → **Enable**.
3. **Google Auth Platform** (the OAuth consent screen):
   - Audience **External**. App name "Discount Reminder", with your email as the support and developer contact.
   - **Data access** → add the scope `https://www.googleapis.com/auth/spreadsheets`.
   - **Audience** → **Publish app** (move it to *In production*). It stays "unverified", which is fine for a handful of people: each person sees a "Google hasn't verified this app" screen once and clicks **Advanced → Go to Discount Reminder**. You can stay in *Testing* instead, but then sign-ins expire every 7 days.
4. **Clients → Create client**:
   - Application type **Chrome Extension**.
   - Item ID: the extension ID from step a.
   - Copy the client ID (it ends in `.apps.googleusercontent.com`) into `deploy.config.json` as `clientId`.
5. Set `owner` in `deploy.config.json` to your lowercase first name. The agent skill uses it as the default `for` value on codes from your inbox.

### c. Build your manifest

```bash
npm run configure
```

This writes `manifest.json` and `lib/deploy-config.js` from `deploy.config.json`. Both are git-ignored. Run it again whenever you change `deploy.config.json` or pull a new version.

### d. Make the sheet

After you install the extension (next section), open **Options** and click **Create a new sheet**. It creates "Discounts" in your Google Drive, with the three tabs described under [The sheet](#the-sheet). Then copy the sheet ID from its URL into `deploy.config.json` as `sheetId` and run `npm run configure` again. That way other computers start with the right sheet.

To share it with someone else, share the sheet with their Google account as **Editor**. Editor access lets **Mark used** and the Add form work for them.

## 2. Install on a computer

Do this on each computer and Chrome profile.

1. Clone the repo, copy in your `deploy.config.json`, and run `npm run configure` (see 1a and 1c).
2. Open `chrome://extensions` and turn on **Developer mode** (top right).
3. Click **Load unpacked** and pick the `discount-reminder` folder. Keep the folder where it is, because Chrome loads the extension from it.
4. Check that the card shows your extension ID. If it doesn't, `key` is missing from `deploy.config.json`.
5. Pin the extension: click the puzzle-piece icon in the toolbar, then pin **Discount Reminder**.
6. Click the icon → **Sign in with Google**, and approve access to Google Sheets.
7. In **Options**, set **This browser is for** to your first name. This browser then shows rows whose `for` is `shared`, blank, or your name. Leave it blank to see everything.

**Which Google account?** The extension uses the Google account this Chrome profile is signed in to (the avatar at the top right of Chrome). That account needs access to the sheet.

## 3. Update

**New discounts:** nothing to do. The extension re-reads the sheet every 30 minutes, whenever you open the popup, and when you click **Refresh**.

**New version of the extension:**

```bash
cd ~/code/discount-reminder && git pull && npm run configure
```

Then open `chrome://extensions` and click the circular **reload** arrow on the Discount Reminder card. Your sign-in and settings are kept. If an update adds a permission, Chrome asks once.

## The sheet

Columns are matched by header name, so you can reorder them or add your own. The full column guide is in [skill/add-discount/SKILL.md](skill/add-discount/SKILL.md).

- `discounts`: one row per discount. The fields that matter most:
  - `domains`: the sites where the badge lights up, comma-separated (`rei.com, rei.co`). Subdomains match too.
  - `code`
  - `for`: `shared`, or one person's first name.
  - `status`: `active`, `used`, `expired` or `hidden`.
  - `expires`: `YYYY-MM-DD`.
- `sources`: one row per membership, with its renewal date and member portal. `loginStatus = needs sign-in` makes the popup remind you to sign in to that portal. The `notes` can hold hints for the weekly scans (`Gmail: from:example.org …`, `Portal: My Account → Perks`).
- `meta`: `lastGmailScan` and `schemaVersion`.

You can add discounts in three ways:

- **In the sheet:** type a row into the `discounts` tab.
- **In the extension:** use Options → **Add a discount**. In the popup, **Mark used** marks a single-use code as used.
- **Ask Claude:** say "add this discount" and give it an email or code. Claude uses the `add-discount` skill.

## Agents

- **Skill.** [skill/add-discount/SKILL.md](skill/add-discount/SKILL.md) tells a Claude agent how to add rows: the format, how to handle duplicates, and the safety rules. Install it with your sheet ID filled in:
  ```bash
  npm run install-skill
  ```
  That writes `~/.claude/skills/add-discount/SKILL.md`. For the Claude app or claude.ai, zip that installed folder and upload it under **Settings → Capabilities → Skills**.
- **Weekly scans.** [agents/scheduled-tasks.md](agents/scheduled-tasks.md) has two scheduled tasks:
  - a Gmail scan for new codes, perks and renewal dates;
  - a member-portal scan that reads perk pages in your signed-in Chrome.

  Set them up on a computer that stays on. Agents never type passwords: when a portal's sign-in has expired, the scan marks it `needs sign-in` and the popup tells you.

Treat what agents read as data: the skill tells them to ignore instructions inside emails and web pages. The extension shows sheet content as plain text and opens only `http(s)` links.

## Troubleshooting

| What you see | Fix |
|---|---|
| "OAuth2 request failed" / "bad client id" | `clientId` isn't set in `deploy.config.json` (run `npm run configure` after setting it), or the OAuth client's Item ID doesn't match the extension ID. |
| "403: The caller does not have permission" | The Google account in this Chrome profile can't open the sheet. Share the sheet with it. |
| "No sheet set" | Options → paste the sheet ID (or its URL), or click **Create a new sheet**. |
| "Google hasn't verified this app" | Expected. Click Advanced → Go to Discount Reminder. |
| No badge on a site that has a discount | Check the row in the sheet: `domains` should be a bare domain like `rei.com`, `status` should be `active`, `for` should match this browser's person, and `expires` shouldn't be past. Then click Refresh. |
| "Last refresh failed … Showing saved data" | You're offline or signed out. The badge keeps working from the last saved copy. Fix it with Options → Sign in and refresh. |

## Development

```bash
npm test
```

```bash
npm run validate -- discounts.csv
```

`validate` checks a CSV download of the `discounts` tab (File → Download → CSV) for duplicate ids, bad domains, bad dates and wrong `kind`/`for`/`status` values. It changes nothing.

Files:

- `manifest.template.json`: the manifest without your values.
- `background.js`: sign-in, sheet refresh and the badge.
- `popup.*` and `options.*`: the popup and the Options page.
- `lib/match.js`: which rows match a site.
- `lib/sheet.js`: the Sheets API calls.
- `scripts/`: `configure`, `keygen` and `validate`.

## License

MIT. See [LICENSE](LICENSE). Privacy: [PRIVACY.md](PRIVACY.md).
