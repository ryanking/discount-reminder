# Privacy

Discount Reminder is a Chrome extension with no server. It collects nothing about you.

- **Google data.** With your permission, the extension uses the Google Sheets API (scope `https://www.googleapis.com/auth/spreadsheets`) to read the one discounts sheet you choose in its Options, to add rows when you use its Add form, to set a row's status when you click "Mark used", and to create a new sheet when you click "Create a new sheet". It doesn't open, read or change any other file. It doesn't send your Google data anywhere except back to Google.
- **Stored in your browser.** A copy of the sheet is kept in the extension's local storage, so the badge works offline. The sheet ID and the name you enter are kept in Chrome's sync storage. Removing the extension deletes them.
- **Browsing.** The extension reads the address of the tab you're on to decide whether to show the badge. The address never leaves your browser and isn't stored.
- **No tracking.** There are no analytics, ads or third-party services, and nothing is sold or shared.

Each person who uses the extension signs in with their own Google account, through an OAuth client owned by whoever set it up. You can revoke access at any time at <https://myaccount.google.com/permissions>.

Questions: open an issue at <https://github.com/ryanking/discount-reminder/issues>.
