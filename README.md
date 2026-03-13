# Google Drive Public Permission Enforcer

An Apps Script that ensures all folders (and their contents) under specified Google Drive folder IDs are publicly accessible via "Anyone with the link: Viewer".

## What It Does

For each folder ID you provide, the script:

1. **Checks the target folder's permissions** — Creates or updates the "Anyone with the link: Viewer" permission if missing or wrong
2. **Fetches all folders from your Drive** — Loads all folders into memory using `Drive.Files.list` (1000 per page)
3. **Filters to only subfolders of your target folder IDs** — Builds a parent-chain map in memory and keeps only the folders that are nested inside your targets
4. **Removes "Limit access"** — If a subfolder has limited access enabled, it removes it so the folder inherits the parent's public permission
5. **Fixes wrong sharing roles** — If a subfolder has "Anyone with the link" set to Commenter or Editor, it downgrades to Viewer

**Files are not processed individually** — they inherit permissions from their parent folder. If a folder is public, all files inside it are public too.

## Setup (5 minutes)

### 1. Create the Apps Script project

1. Go to [script.google.com](https://script.google.com) and click **New project**
2. Delete the default `Code.gs` content
3. Copy-paste the contents of `changePermissions.js` into the editor
4. Rename the file to `changePermissions.gs` (optional, just for clarity)

### 2. Enable the Drive API

1. In the left sidebar, click **Services** (the `+` icon)
2. Search for **Drive API**, select it, and choose **v3**
3. Click **Add**

### 3. Configure your folder IDs

Update the `FOLDER_IDS` array with your Google Drive folder IDs:

```javascript
var FOLDER_IDS = [
  "your-folder-id-here",
  "another-folder-id-here",
];
```

**How to get a folder ID:** Open the folder in Google Drive — the ID is the last part of the URL:
```
https://drive.google.com/drive/folders/1wIaWcdZlc11BjYsqd0XRgq-zfnK58112
                                        ^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^
                                        This is the folder ID
```

### 4. Test with a dry run

1. Keep `DRY_RUN = true` (the default)
2. Click **Run** → select `enforcePublicPermissions`
3. Grant permissions when prompted (Drive access + Gmail for email reports)
4. Check the **Execution log** — it will show what *would* change without actually changing anything

### 5. Run for real

1. Set `DRY_RUN = false`
2. Click **Run** again
3. The script will fix any permission issues and send you an email report

## Setting Up an Hourly Trigger

To run the script automatically every hour:

1. In the Apps Script editor, click the **clock icon** (Triggers) in the left sidebar
2. Click **+ Add Trigger** (bottom right)
3. Configure:
   - **Function**: `enforcePublicPermissions`
   - **Event source**: Time-driven
   - **Type of time-based trigger**: Hour timer
   - **Hour interval**: Every hour (or your preferred interval)
4. Click **Save**

The script will now run every hour and email you only when it finds and fixes issues. If everything is already public, no email is sent.

> **Tip:** Make sure `DRY_RUN = false` before setting up the trigger, otherwise it will only log what it *would* do without actually fixing anything.

## How It Works

```
1. Check target folder IDs → fix their permissions if needed
2. Fetch ALL folders from your Drive (1000/page, ~3-4 API calls)
3. Filter in memory → keep only subfolders inside your target folder IDs
4. Fix "limited access" subfolders → remove restriction so they inherit parent permissions
5. Fix wrong "anyone" roles → downgrade commenter/editor to viewer
6. Send email report (only if changes were made or errors occurred)
```

## Performance

- **Scan phase**: ~3-5 API calls total (1000 folders per page), takes ~30s for ~3500 folders
- **Fix phase**: Parallel HTTP requests via `UrlFetchApp.fetchAll()` in batches of 30
- **Rate limiting**: Automatic retry with exponential backoff (up to 5 retries)
- **Throttling**: 500ms delay between batches to avoid quota issues

## Requirements

- The script runner must have **admin/manager access** to the Shared Drive or **edit access** to the folders
- Works with both **My Drive** and **Shared Drives**
